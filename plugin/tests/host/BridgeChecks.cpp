// HostSmokeTest's editor-bridge checks (#426), against the built bundle.
//
// Two fresh instances, A and B, process identical blocks in lockstep for the
// whole run; only A has an editor and bridge traffic. Once B holds the same
// engine patches as A and both restarted together (the engine plays each
// instance's patch since #427), their MIDI must stay identical: opening,
// closing, stalling or flooding the editor never changes playback (the
// issue's "destroying or stalling the editor leaves playback unchanged"),
// and one instance's bridge never touches another's.
//
// Bridge messages reach A in two ways:
// - the probe (PuncherDev.cpp "Bridge probe", dev builds): an IMessage whose
//   envelope goes through the same entry the webview's posts use, with the
//   replies handed back synchronously. Handshake, malformed, oversized,
//   stale, Unicode and maximum-size cases run through it.
// - the real editor: IPlugView attached to a hidden window, WebView2 loading
//   Contents/Resources/web/index.html from the bundle, the React editor
//   saying hello. `editorCycles` open/close cycles, each waiting for the
//   handshake, then checking no webview or child window leaked.
//
// Section map: === Instances and lockstep === · === Probe === ·
// === Editor === · === Checks === · saved state (#429) · === Stress (#431) ===
#include "BridgeChecks.h"

#include "json.hpp"
#include "public.sdk/source/common/memorystream.h"
#include "public.sdk/source/vst/hosting/eventlist.h"
#include "public.sdk/source/vst/hosting/processdata.h"
#include "pluginterfaces/gui/iplugview.h"
#include "pluginterfaces/vst/ivstaudioprocessor.h"
#include "pluginterfaces/vst/ivstcomponent.h"
#include "pluginterfaces/vst/ivsteditcontroller.h"
#include "pluginterfaces/vst/ivstevents.h"
#include "pluginterfaces/vst/ivstmessage.h"
#include "pluginterfaces/vst/ivstprocesscontext.h"

#include <windows.h>
#include <tlhelp32.h>

#include <algorithm>
#include <chrono>
#include <cstdio>
#include <cstring>
#include <fstream>
#include <functional>
#include <map>
#include <sstream>
#include <string>
#include <thread>
#include <vector>

using namespace Steinberg;
using namespace Steinberg::Vst;
using Json = nlohmann::ordered_json;

namespace {

// === Instances and lockstep =================================================

struct Instance
{
  IPtr<IComponent> component;
  IPtr<IAudioProcessor> processor;
  IPtr<IConnectionPoint> connection;
  IPtr<IEditController> controller;
  HostProcessData data;
  EventList in{16};
  EventList out{1024};
  ProcessContext ctx{};
};

constexpr int kBlock = 512;
constexpr double kRate = 48000.;

/** `offThread`: the instance is made on a thread that runs no message loop
 *  and ends at once, as FL Studio seems to (IdlePump.h): iPlug2's idle timer,
 *  made in the constructor, then never fires. */
bool Create(VST3::Hosting::Module& module, HostApplication& host, Instance& inst, bool offThread = false)
{
  for (auto& info : module.getFactory().classInfos())
  {
    if (info.category() != kVstAudioEffectClass) continue;
    const auto make = [&] { inst.component = module.getFactory().createInstance<IComponent>(info.ID()); };
    if (offThread) std::thread(make).join();
    else make();
    break;
  }
  if (!inst.component || inst.component->initialize(&host) != kResultOk) return false;
  inst.processor = FUnknownPtr<IAudioProcessor>(inst.component);
  inst.connection = FUnknownPtr<IConnectionPoint>(inst.component);
  inst.controller = FUnknownPtr<IEditController>(inst.component);
  if (!inst.processor || !inst.connection || !inst.controller)
  {
    std::printf("instance interfaces: processor %d, connection point %d, edit controller %d\n",
                !!inst.processor, !!inst.connection, !!inst.controller);
    return false;
  }
  inst.component->activateBus(kEvent, kInput, 0, true);
  inst.component->activateBus(kEvent, kOutput, 0, true);
  ProcessSetup setup{kRealtime, kSample32, kBlock, kRate};
  inst.processor->setupProcessing(setup);
  inst.component->setActive(true);
  inst.processor->setProcessing(true);
  inst.data.prepare(*inst.component, kBlock, kSample32);
  inst.data.numSamples = kBlock;
  inst.data.inputEvents = &inst.in;
  inst.data.outputEvents = &inst.out;
  inst.ctx.state = ProcessContext::kPlaying | ProcessContext::kTempoValid |
                   ProcessContext::kTimeSigValid | ProcessContext::kProjectTimeMusicValid;
  inst.ctx.sampleRate = kRate;
  inst.ctx.tempo = 120.;
  inst.ctx.timeSigNumerator = 4;
  inst.ctx.timeSigDenominator = 4;
  inst.data.processContext = &inst.ctx;
  return true;
}

void Destroy(Instance& inst)
{
  if (!inst.component) return;
  inst.processor->setProcessing(false);
  inst.component->setActive(false);
  inst.data.unprepare();
  inst.controller = nullptr;
  inst.connection = nullptr;
  inst.processor = nullptr;
  inst.component->terminate();
  inst.component = nullptr;
}

std::string Block(Instance& inst)
{
  inst.out.clear();
  inst.processor->process(inst.data);
  std::string events;
  for (int32 i = 0; i < inst.out.getEventCount(); i++)
  {
    Event e{};
    inst.out.getEvent(i, e);
    char buf[96];
    if (e.type == Event::kNoteOnEvent)
      snprintf(buf, sizeof(buf), "on %d %d %d %.4f;", e.sampleOffset, e.noteOn.channel,
               e.noteOn.pitch, e.noteOn.velocity);
    else if (e.type == Event::kNoteOffEvent)
      snprintf(buf, sizeof(buf), "off %d %d %d;", e.sampleOffset, e.noteOff.channel, e.noteOff.pitch);
    else if (e.type == Event::kLegacyMIDICCOutEvent)
      snprintf(buf, sizeof(buf), "cc %d %d %d %d;", e.sampleOffset, e.midiCCOut.channel,
               e.midiCCOut.controlNumber, e.midiCCOut.value);
    else
      snprintf(buf, sizeof(buf), "type%d %d;", e.type, e.sampleOffset);
    events += buf;
  }
  inst.ctx.projectTimeSamples += kBlock;
  inst.ctx.projectTimeMusic += kBlock * inst.ctx.tempo / 60. / kRate;
  return events;
}

struct Lockstep
{
  Instance& a;
  Instance& b;
  int blocks = 0;
  int diverged = 0;
  int events = 0;
  // Since #427 the engine plays each instance's own patch: the two are
  // compared once B holds A's engine patch and both restarted together,
  // not while A plays the real editor's first patch and B nothing.
  bool comparing = false;

  // n identical blocks on both; any difference in their MIDI counts
  void Run(int n)
  {
    for (int i = 0; i < n; i++)
    {
      const std::string ea = Block(a);
      const std::string eb = Block(b);
      if (comparing && ea != eb) diverged++;
      events += comparing && !ea.empty() ? 1 : 0;
      blocks += comparing ? 1 : 0;
    }
  }
};

// === Probe ==================================================================

IPtr<IMessage> NewMessage(HostApplication& host, const char* id)
{
  TUID cid;
  IMessage::iid.toTUID(cid);
  IMessage* raw = nullptr;
  host.createInstance(cid, cid, reinterpret_cast<void**>(&raw));
  IPtr<IMessage> message = owned(raw);
  if (message) message->setMessageID(id);
  return message;
}

/** Posts one envelope through the probe; returns the parsed replies. */
std::vector<Json> PostRaw(HostApplication& host, Instance& inst, const std::string& envelope)
{
  std::vector<Json> replies;
  for (const std::string& line : ProbePost(host, *inst.connection, envelope))
    replies.push_back(Json::parse(line, nullptr, false));
  return replies;
}

std::vector<Json> Post(HostApplication& host, Instance& inst, const Json& body)
{
  Json envelope = {{"msg", "PNCH"}, {"body", body}};
  return PostRaw(host, inst, envelope.dump());
}

std::map<std::string, int64> Status(HostApplication& host, Instance& inst)
{
  return ProbeStatus(host, *inst.connection);
}

bool IsError(const std::vector<Json>& replies, const char* code)
{
  return !replies.empty() && replies[0].value("type", "") == "error" &&
         replies[0].value("code", "") == code;
}

// An editor-like client over the probe: a session and rising request IDs.
struct Client
{
  HostApplication& host;
  Instance& inst;
  std::string session;
  uint64_t requestId = 0;
  Json ready;

  bool Hello()
  {
    auto replies = Post(host, inst, {{"type", "hello"}, {"protocol", 1}});
    if (replies.size() != 1 || replies[0].value("type", "") != "ready") return false;
    ready = replies[0];
    session = ready.value("session", "");
    requestId = 0;
    return !session.empty();
  }

  std::vector<Json> Send(Json body)
  {
    body["session"] = session;
    body["requestId"] = ++requestId;
    return Post(host, inst, body);
  }
};

// === Editor =================================================================

LRESULT CALLBACK ParentProc(HWND hwnd, UINT msg, WPARAM wp, LPARAM lp)
{
  return DefWindowProcW(hwnd, msg, wp, lp);
}

HWND CreateParent()
{
  WNDCLASSW wc{};
  wc.lpfnWndProc = ParentProc;
  wc.hInstance = GetModuleHandleW(nullptr);
  wc.lpszClassName = L"PuncherHostSmokeTestParent";
  RegisterClassW(&wc);
  // never shown: the editor has to load and shake hands without being seen
  return CreateWindowExW(0, wc.lpszClassName, L"HostSmokeTest editor", WS_OVERLAPPEDWINDOW, 0, 0,
                         1024, 720, nullptr, nullptr, wc.hInstance, nullptr);
}

void Pump()
{
  MSG msg;
  while (PeekMessageW(&msg, nullptr, 0, 0, PM_REMOVE))
  {
    TranslateMessage(&msg);
    DispatchMessageW(&msg);
  }
}

bool PumpUntil(const std::function<bool()>& done, int ms)
{
  const auto end = std::chrono::steady_clock::now() + std::chrono::milliseconds(ms);
  while (std::chrono::steady_clock::now() < end)
  {
    Pump();
    if (done()) return true;
    Sleep(10);
  }
  return done();
}

int ChildWindows(HWND parent)
{
  int count = 0;
  EnumChildWindows(
    parent, [](HWND, LPARAM n) -> BOOL { ++*reinterpret_cast<int*>(n); return TRUE; },
    reinterpret_cast<LPARAM>(&count));
  return count;
}

struct EditorCycle
{
  bool handshake = false;
  bool fills = false;  // the webview's window is the parent's client size
  int webviewWidth = 0, webviewHeight = 0;
  bool closedClean = false;
  int64 revision = -1;
};

EditorCycle OpenAndClose(HostApplication& host, Instance& inst, HWND parent, int timeoutMs)
{
  EditorCycle cycle;
  const int64 hellosBefore = Status(host, inst)["hellos"];
  IPlugView* view = inst.controller->createView(ViewType::kEditor);
  if (!view) return cycle;
  if (view->isPlatformTypeSupported(kPlatformTypeHWND) == kResultTrue &&
      view->attached(parent, kPlatformTypeHWND) == kResultOk)
  {
    cycle.handshake = PumpUntil(
      [&] {
        auto s = Status(host, inst);
        return s["hellos"] > hellosBefore && s["connected"] == 1 && s["revision"] >= 1;
      },
      timeoutMs);
    // let a fresh editor's first patch, or any stray message, arrive
    PumpUntil([] { return false; }, 300);
    cycle.revision = Status(host, inst)["revision"];
    // no onSize was ever sent (FL Studio sends none on opening): the
    // webview's own window, the parent's one child, must still fill it
    if (const HWND child = GetWindow(parent, GW_CHILD))
    {
      RECT client{}, inner{};
      GetClientRect(parent, &client);
      GetWindowRect(child, &inner);
      cycle.webviewWidth = inner.right - inner.left;
      cycle.webviewHeight = inner.bottom - inner.top;
      // iPlug2's GetScaledRect adds a pixel, and rounding may add one more
      cycle.fills = cycle.webviewWidth >= client.right && cycle.webviewWidth <= client.right + 2 &&
                    cycle.webviewHeight >= client.bottom && cycle.webviewHeight <= client.bottom + 2;
    }
    view->removed();
  }
  view->release();
  PumpUntil([] { return false; }, 150);
  auto s = Status(host, inst);
  cycle.closedClean = s["webviewsOpen"] == 0 && s["connected"] == 0 && ChildWindows(parent) == 0;
  return cycle;
}

std::string ReadFile(const char* path)
{
  std::ifstream f(path, std::ios::binary);
  std::stringstream ss;
  ss << f.rdbuf();
  return ss.str();
}

}  // namespace

// === Probe (shared with TransportChecks.cpp) ================================

std::vector<std::string> ProbePost(HostApplication& host, IConnectionPoint& connection,
                                   const std::string& envelope)
{
  std::vector<std::string> replies;
  auto message = NewMessage(host, "PuncherBridgeProbe");
  if (!message) return replies;
  message->getAttributes()->setBinary("request", envelope.data(),
                                      static_cast<uint32>(envelope.size()));
  if (connection.notify(message) != kResultOk) return replies;
  const void* data = nullptr;
  uint32 size = 0;
  if (message->getAttributes()->getBinary("replies", data, size) != kResultOk) return replies;
  std::stringstream lines(std::string(static_cast<const char*>(data), size));
  std::string line;
  while (std::getline(lines, line))
    if (!line.empty()) replies.push_back(line);
  return replies;
}

std::vector<std::string> ProbeDrain(HostApplication& host, IConnectionPoint& connection)
{
  std::vector<std::string> replies;
  auto message = NewMessage(host, "PuncherBridgeDrain");
  if (!message || connection.notify(message) != kResultOk) return replies;
  const void* data = nullptr;
  uint32 size = 0;
  if (message->getAttributes()->getBinary("replies", data, size) != kResultOk) return replies;
  std::stringstream lines(std::string(static_cast<const char*>(data), size));
  std::string line;
  while (std::getline(lines, line))
    if (!line.empty()) replies.push_back(line);
  return replies;
}

bool ProbeAuditionPcm(HostApplication& host, IConnectionPoint& connection, int slot, const float* frames,
                      size_t count)
{
  auto message = NewMessage(host, "PuncherBridgeAuditionPcm");
  if (!message) return false;
  message->getAttributes()->setInt("slot", slot);
  message->getAttributes()->setBinary("pcm", frames, static_cast<uint32>(count * 2 * sizeof(float)));
  return connection.notify(message) == kResultOk;
}

std::map<std::string, int64> ProbeStatus(HostApplication& host, IConnectionPoint& connection)
{
  std::map<std::string, int64> status;
  auto message = NewMessage(host, "PuncherBridgeStatus");
  if (!message || connection.notify(message) != kResultOk) return status;
  for (const char* key : {"revision", "epoch", "hellos", "accepted", "rejected", "resyncs",
                          "connected", "hasEngine", "webviewsOpen", "webviewsOpened", "timerTicks", "pumpTicks",
                          "editorBundle", "editorIndexExists",
                          // saved state (#429)
                          "bridgeRestores", "stateRestores", "stateRestoreFailures",
                          "runtimeExports", "restoresAdopted",
                          // voice ports (#516)
                          "voicePortsAvailable", "voicePortOpen0", "voicePortOpen1", "voicePortOpen2",
                          "voicePortOpen3", "voicePortSent0", "voicePortSent1", "voicePortSent2",
                          "voicePortSent3", "voicePortDrops", "voicePortFailures", "voicePortReleased",
                          // EngineRunner (#427)
                          "sounding", "starts", "restartsUnseeded", "seeks",
                          "loopWraps", "loopJumps", "stops", "forcedNoteOffs", "engineErrors",
                          "patchesAdopted", "lateEvents", "overloadBlocks", "sequencing", "ownPlaying", "ownStarts", "ownRefused", "ownTakeovers",
                          // host MIDI (#428)
                          "inputNotes", "inputCCs", "inputIgnored", "inputDiscarded",
                          "inputNotesStopped", "inputNotesPlaying",  // #472
                          "auditionsStarted", "auditionsRefused", "auditionsEnded",
                          "allNotesOffSent", "dedupedNoteOns", "retriggers", "orphanNoteOffs",
                          "auditioning",
                          // host parameters (#430)
                          "paramChanges", "paramSplits", "paramLate", "controlEdits",
                          "hostChanges", "hostGestures", "param0", "param1", "param2", "param3",
                          "param4", "param5", "param6", "param7", "param8", "param9",
                          "scriptsInFlight", "outboxQueued", "outboxDropped",
                          // voice outputs (#464)
                          "instanceNumber", "role", "linkState", "linkedVoices",
                          // audition sound (#466)
                          "auditionClipsStarted", "auditionClipsEnded", "auditionClipsCut",
                          "auditionClipsDropped", "auditionUnderruns", "auditionSounding",
                          "auditionBuffer"})
  {
    int64 value = -1;
    message->getAttributes()->getInt(key, value);
    status[key] = value;
  }
  return status;
}

// === Checks =================================================================

void RunBridgeChecks(VST3::Hosting::Module& module, HostApplication& host, const char* fixturePath,
                     int editorCycles, const char* documentsPath)
{
  std::printf("--- editor bridge (#426) ---\n");
  Instance a, b;
  if (!Create(module, host, a) || !Create(module, host, b))
  {
    Check(false, "create two bridge test instances");
    return;
  }
  Lockstep lockstep{a, b};
  lockstep.Run(40);

  const Json fixture = Json::parse(ReadFile(fixturePath), nullptr, false);
  const bool haveFixture = fixture.is_object() && fixture.contains("cases");
  Check(haveFixture, "engine fixture read (native-events-v1.json)");
  const std::string engine = haveFixture ? fixture["cases"][0].value("message", "") : "";
  const std::string engine2 = haveFixture ? fixture["cases"][1].value("message", "") : "";

  auto status = Status(host, a);
  Check(status["editorIndexExists"] == 1, "the bundle carries Contents/Resources/web/index.html");

  // --- the real editor, first open: a fresh instance takes the editor's patch
  HWND parent = nullptr;
  Json documentPatch = {{"name", ""}, {"tempo", 120}, {"voices", {Json::object(), Json::object(), Json::object(), Json::object()}},
                        {"steps", Json::array({Json::object()})}};
  // Without the editor, a whole valid patch (#429: native checks every
  // patch as the browser opens a file, so an outline alone is refused).
  if (documentsPath)
  {
    const Json documents = Json::parse(ReadFile(documentsPath), nullptr, false);
    if (documents.is_object())
      for (const auto& c : documents["cases"])
        if (c.value("name", "") == "demo") documentPatch = c["patch"];
  }
  if (editorCycles > 0)
  {
    parent = CreateParent();
    const EditorCycle first = OpenAndClose(host, a, parent, 45000);
    Check(first.handshake, "editor 1: WebView2 loads the bundled editor and it says hello");
    Check(first.revision == 1, "editor 1: a fresh instance adopts the editor's first patch (revision 1)");
    Check(first.closedClean, "editor 1: closing leaves no webview, session or child window");
    char sized[160];
    snprintf(sized, sizeof(sized),
             "editor 1: with no resize from the host, the webview fills the window (%d x %d)",
             first.webviewWidth, first.webviewHeight);
    Check(first.fills, sized);
    // FL Studio (2026-12-13): no idle tick ever ran. An instance whose
    // constructor's thread never pumps must idle once its editor is open.
    Instance fl;
    if (Create(module, host, fl, true))
    {
      const EditorCycle cycle = OpenAndClose(host, fl, parent, 45000);
      Check(cycle.handshake && cycle.fills,
            "made off the message thread: the editor opens, says hello and fills the window");
      auto s = Status(host, fl);
      snprintf(sized, sizeof(sized),
               "made off the message thread: iPlug2's timer never ticks, and the idle pump does "
               "(timer %lld, pump %lld)",
               static_cast<long long>(s["timerTicks"]), static_cast<long long>(s["pumpTicks"]));
      Check(s["timerTicks"] == 0 && s["pumpTicks"] > 0, sized);
      Destroy(fl);
    }
    else
      Check(false, "made off the message thread: create an instance");
  }
  lockstep.Run(20);

  // --- handshake --------------------------------------------------------------
  Client client{host, a};
  Check(client.Hello(), "hello -> ready with a session");
  const Json& ready = client.ready;
  Check(ready.value("protocol", 0) == 1, "ready names protocol 1");
  Check(ready["capabilities"].is_array() && ready["capabilities"].size() >= 4,
        "ready lists capabilities");
  Check(ready["controls"].is_object() && ready["controls"]["actions"].is_object(),
        "ready carries native's controls");
  if (editorCycles > 0 && ready["patch"].is_object()) documentPatch = ready["patch"];
  const uint64_t base = ready.value("revision", 0ull);
  Check(editorCycles == 0 || base == 1, "ready carries native's revision");

  auto mismatched = Post(host, a, {{"type", "hello"}, {"protocol", 2}});
  Check(mismatched.size() == 1 && mismatched[0].value("session", "x").empty() &&
          mismatched[0]["capabilities"].empty(),
        "hello in another protocol: ready with no session and no capabilities");
  Check(IsError(client.Send({{"type", "panic"}}), "session"),
        "after a mismatched hello nothing is accepted");
  Check(client.Hello(), "hello again");
  const std::string firstSession = client.session;
  lockstep.Run(10);

  // --- Unicode patch round trip ------------------------------------------------
  Json unicode = documentPatch;
  unicode["name"] = "Ünïcødé 🎹🥁 ق 名前 é ﬁ";
  auto accepted = client.Send({{"type", "patch"}, {"baseRevision", base}, {"patch", unicode},
                               {"engine", engine}});
  Check(accepted.size() == 1 && accepted[0].value("type", "") == "ack" &&
          accepted[0].value("revision", 0ull) == base + 1,
        "a patch on the current revision is acked at the next revision");
  Check(Status(host, a)["hasEngine"] == 1, "the ack comes once the engine holds the patch");
  // B gets the same engine patch, then both stop for a block and play again
  // from the same beat: seeded restarts (#427), so from here they must match
  Client clientB{host, b};
  const bool bHello = clientB.Hello();
  auto bAck = clientB.Send({{"type", "patch"}, {"baseRevision", clientB.ready.value("revision", 0ull)},
                            {"patch", unicode}, {"engine", engine}});
  Check(bHello && bAck.size() == 1 && bAck[0].value("type", "") == "ack",
        "instance B takes the same engine patch for the lockstep");
  // On its first open the editor enables modulation CC output. The native
  // default on B is off. Afterglow uses CC 28 for gate, so give B the same
  // setting before comparing every MIDI event across editor reopens.
  if (editorCycles > 0)
  {
    auto ccAck = clientB.Send({{"type", "sendModulationCCs"}, {"send", true}});
    Check(ccAck.size() == 1 && ccAck[0].value("type", "") == "ack",
          "instance B mirrors the editor's modulation CC output");
  }
  for (Instance* inst : {&a, &b}) inst->ctx.state &= ~ProcessContext::kPlaying;
  lockstep.Run(1);
  for (Instance* inst : {&a, &b}) inst->ctx.state |= ProcessContext::kPlaying;
  lockstep.comparing = true;
  Check(client.Hello() && client.ready["patch"] == unicode,
        "a Unicode name round-trips byte for byte (reopened editor's ready)");
  Check(client.session != firstSession, "every hello starts a new session");
  lockstep.Run(10);

  // --- stale edits: error, and one resync per revision --------------------------
  const uint64_t now = base + 1;
  auto stale1 = client.Send({{"type", "patch"}, {"baseRevision", base}, {"patch", unicode},
                             {"engine", engine}});
  auto stale2 = client.Send({{"type", "patch"}, {"baseRevision", base + 5}, {"patch", unicode},
                             {"engine", engine}});
  Check(IsError(stale1, "stale") && stale1.size() == 2 && stale1[1].value("type", "") == "patch" &&
          stale1[1].value("revision", 0ull) == now,
        "a stale edit: error stale, then native's patch to resync");
  Check(IsError(stale2, "stale") && stale2.size() == 1, "a second stale edit: no second resync");
  auto old = Post(host, a, {{"type", "panic"}, {"session", firstSession}, {"requestId", 999}});
  Check(IsError(old, "session"), "a message from an earlier page's session is refused");
  Check(Status(host, a)["revision"] == static_cast<int64>(now), "stale edits change nothing");

  // --- malformed: refused, nothing changes --------------------------------------
  const int64 rejectedBefore = Status(host, a)["rejected"];
  Check(IsError(PostRaw(host, a, "{\"msg\":\"PNCH\",\"body\":"), "malformed"), "not JSON -> malformed");
  Check(IsError(Post(host, a, Json::array({1, 2})), "malformed"), "a body that is not an object");
  Check(IsError(Post(host, a, {{"type", "panic"}}), "session"), "no session -> session");
  Check(IsError(client.Send({{"type", "nonsense"}}), "malformed"), "unknown type -> malformed");
  // after Receive refuses it, the shell must not read `type` as a string
  // either: nlohmann's value() throws, through the COM callback into the host
  Check(IsError(Post(host, a, {{"type", 1}}), "malformed"), "a numeric type -> malformed, nothing thrown");
  {
    Json repeat = {{"type", "panic"}, {"session", client.session}, {"requestId", client.requestId}};
    Check(IsError(Post(host, a, repeat), "order"), "a repeated request ID -> order");
    Json text = {{"type", "panic"}, {"session", client.session}, {"requestId", "7"}};
    Check(IsError(Post(host, a, text), "malformed"), "a string request ID -> malformed");
  }
  Check(IsError(client.Send({{"type", "selectedVoice"}, {"voice", 4}}), "malformed"),
        "voice index 4 -> malformed");
  Check(IsError(client.Send({{"type", "listening"}, {"solo", nullptr}, {"muted", {0, 0}}}), "malformed"),
        "a voice muted twice -> malformed");
  Check(IsError(PostRaw(host, a,
                        "{\"msg\":\"PNCH\",\"body\":{\"type\":\"accentAmount\",\"session\":\"" +
                          client.session + "\",\"requestId\":" + std::to_string(++client.requestId) +
                          ",\"amount\":1e999}}"),
                "malformed"),
        "an infinite accent amount -> malformed");
  Check(IsError(client.Send({{"type", "actions"}, {"actions", {{"hold", 1}}}}), "malformed"),
        "a non-boolean action -> malformed");
  {
    // Native already resynced at `now` (stale1). The editor adopted that and
    // built this edit on it, so its next base is now + 1: without a second
    // resync here, every later edit is stale and none ever resyncs.
    auto refused = client.Send({{"type", "patch"}, {"baseRevision", now}, {"patch", unicode},
                                {"engine", "AAAA"}});
    Check(IsError(refused, "invalid"), "a patch the engine's validators refuse -> invalid");
    Check(refused.size() == 2 && refused[1].value("type", "") == "patch" &&
            refused[1].value("revision", 0ull) == now,
          "a refused edit on the current revision resyncs even after an earlier resync there");
  }
  Check(IsError(client.Send({{"type", "patch"}, {"baseRevision", now}, {"patch", unicode},
                             {"engine", "not base64!"}}),
                "malformed"),
        "an engine message that is not base64 -> malformed");
  Check(IsError(client.Send({{"type", "transport"}, {"command", "pause"}, {"from", nullptr}}),
                "unsupported"),
        "transport pause: unsupported (own play has none, #473)");
  Check(IsError(client.Send({{"type", "queueStep"}, {"step", 3}, {"epoch", 999999}}), "stale"),
        "a step queued in an old transport epoch -> stale");
  auto s = Status(host, a);
  Check(s["revision"] == static_cast<int64>(now) && s["rejected"] > rejectedBefore,
        "malformed messages change nothing");

  // --- iPlug2's key forwarding: a long utf8 must not reach its char[5] ----------
  // The injected script posts e.key ("ArrowLeft", "Shift"); iPlug2 strcpy's it
  // into IKeyPress::utf8[5]. Unfixed, the long one smashes the stack and this
  // process dies here.
  for (const std::string& key : {std::string("ArrowLeft"), std::string(65536, 'k')})
  {
    const Json press = {{"msg", "SKPFUI"}, {"keyCode", 37}, {"utf8", key}, {"S", false},
                        {"C", false},      {"A", false},   {"isUp", false}};
    Check(PostRaw(host, a, press.dump()).empty(), "a key name longer than 4 bytes is forwarded safely");
  }

  // --- oversized and deeply nested: refused before parsing -----------------------
  {
    std::string big = "{\"msg\":\"PNCH\",\"body\":{\"type\":\"panic\",\"pad\":\"";
    big.append(16u * 1024u * 1024u, 'x');
    big += "\"}}";
    Check(IsError(PostRaw(host, a, big), "limit"), "a message over 16 MiB -> limit");
    Check(IsError(PostRaw(host, a, std::string(1 << 20, '[')), "limit"),
          "1 MiB of nesting -> limit, no stack overflow");
  }
  lockstep.Run(10);

  // --- controls survive a reopen ------------------------------------------------
  client.Send({{"type", "listening"}, {"solo", 2}, {"muted", {1}}});
  client.Send({{"type", "actions"}, {"actions", {{"hold", true}}}});
  Check(client.Hello() && client.ready["controls"]["solo"] == 2 &&
          client.ready["controls"]["muted"] == Json::array({1}) &&
          client.ready["controls"]["actions"]["hold"] == true,
        "a reopened editor gets native's solo, mutes and actions");
  client.Send({{"type", "listening"}, {"solo", nullptr}, {"muted", Json::array()}});
  client.Send({{"type", "actions"}, {"actions", {{"hold", false}}}});

  // --- editor cycles: reopening shows native's state, no echo, no leaks ----------
  if (editorCycles > 1)
  {
    const int64 revisionBefore = Status(host, a)["revision"];
    const int64 rejected = Status(host, a)["rejected"];
    int handshakes = 1, clean = 1, echoes = 0;
    DWORD userObjects = 0, gdiObjects = 0, handles = 0;
    for (int i = 2; i <= editorCycles; i++)
    {
      const EditorCycle cycle = OpenAndClose(host, a, parent, 30000);
      handshakes += cycle.handshake ? 1 : 0;
      clean += cycle.closedClean ? 1 : 0;
      echoes += cycle.revision != revisionBefore ? 1 : 0;
      lockstep.Run(5);
      if (i == 2)
      {
        userObjects = GetGuiResources(GetCurrentProcess(), GR_USEROBJECTS);
        gdiObjects = GetGuiResources(GetCurrentProcess(), GR_GDIOBJECTS);
        GetProcessHandleCount(GetCurrentProcess(), &handles);
      }
    }
    DWORD handlesAfter = 0;
    GetProcessHandleCount(GetCurrentProcess(), &handlesAfter);
    const DWORD userAfter = GetGuiResources(GetCurrentProcess(), GR_USEROBJECTS);
    const DWORD gdiAfter = GetGuiResources(GetCurrentProcess(), GR_GDIOBJECTS);
    std::printf("editor cycles: %d handshakes, %d clean closes of %d; USER %lu->%lu, GDI %lu->%lu, "
                "handles %lu->%lu (cycle 2 -> %d)\n",
                handshakes, clean, editorCycles, userObjects, userAfter, gdiObjects, gdiAfter,
                handles, handlesAfter, editorCycles);
    char what[160];
    snprintf(what, sizeof(what), "%d editor open/close cycles each load and shake hands", editorCycles);
    Check(handshakes == editorCycles, what);
    Check(clean == editorCycles, "every close leaves no webview, session or child window");
    Check(echoes == 0 && Status(host, a)["revision"] == revisionBefore,
          "reopened editors adopt native's patch and send nothing back (no feedback loop)");
    Check(Status(host, a)["rejected"] == rejected, "the real editor sent no refused message");
    Check(userAfter <= userObjects + 20 && gdiAfter <= gdiObjects + 20,
          "USER/GDI objects do not grow with editor cycles");
    Check(handlesAfter <= handles + 100, "handles do not grow with editor cycles");
  }

  // --- the largest valid patch round-trips -------------------------------------
  // Since #429 every patch passes the full file checks and the engine's own
  // bounds (a name is at most the engine's 1 MiB string, a message at most
  // 2^20 values), so the largest one is a patch of envelope points: 300,000
  // of them, about 12 MB of JSON, under the 16 MiB message cap.
  {
    Check(client.Hello(), "hello for the maximum-size patch");
    Json huge = documentPatch;
    constexpr int kPoints = 300000;
    const int perStep = kPoints / 64;
    for (int s = 0; s < 64; s++)
    {
      Json points = Json::array();
      for (int k = 0; k < perStep; k++)
        points.push_back({{"time", 64. * k / perStep + s * 1e-9}, {"value", (k + s) % 128}});
      huge["steps"][s]["envelopes"] =
        Json::array({{{"id", 1}, {"cc", 20}, {"channel", 1}, {"points", std::move(points)}}});
    }
    const uint64_t at = client.ready.value("revision", 0ull);
    Json body = {{"type", "patch"}, {"baseRevision", at}, {"patch", huge}, {"engine", engine2},
                 {"session", client.session}, {"requestId", ++client.requestId}};
    const std::string envelope = Json({{"msg", "PNCH"}, {"body", body}}).dump();
    std::printf("maximum-size envelope: %zu bytes\n", envelope.size());
    auto ack = PostRaw(host, a, envelope);
    Check(envelope.size() > 10u * 1024u * 1024u && envelope.size() < 16u * 1024u * 1024u &&
            ack.size() == 1 && ack[0].value("type", "") == "ack",
          "a valid patch message of over 10 MB is accepted");
    Check(client.Hello() && client.ready["patch"] == huge, "and comes back whole in ready");
    // the same document into B, adopted at the same block (transport kept):
    // since #429 what plays is the engine patch derived from the document,
    // not the editor's engine message, so B needs the document itself
    auto mirrored = clientB.Send({{"type", "patch"},
                                  {"baseRevision", clientB.ready.value("revision", 0ull) + 1},
                                  {"patch", huge}, {"engine", engine2}});
    Check(mirrored.size() == 1 && mirrored[0].value("type", "") == "ack",
          "and B takes the same patch");
    lockstep.Run(20);
  }

  // --- panic is handed to the process thread --------------------------------------
  auto panic = client.Send({{"type", "panic"}});
  Check(panic.size() == 1 && panic[0].value("type", "") == "ack", "panic acked");
  // the panic releases A's held notes in its next block, so lockstep ends here
  std::printf("lockstep: %d blocks, %d with MIDI, %d diverged\n", lockstep.blocks, lockstep.events,
              lockstep.diverged);
  Check(lockstep.events > 5 && lockstep.diverged == 0,
        "instance A plays exactly as B throughout: editor opens/closes and bridge traffic never "
        "change playback");

  if (parent) DestroyWindow(parent);
  Destroy(a);
  Destroy(b);
}

// === Saved state (#429) =====================================================
// Through the bundle, as a host saves and reopens a project: getState on one
// instance, setState on fresh ones that never open an editor. The chunk
// format (plugin/StateChunk.h) is written here independently for the cases
// a build never writes itself (an older file version, a crafted patch), so
// the documented layout is checked too.

namespace {

std::vector<uint8_t> SaveState(Instance& inst)
{
  MemoryStream stream;
  if (inst.component->getState(&stream) != kResultOk) return {};
  const auto* data = reinterpret_cast<const uint8_t*>(stream.getData());
  return std::vector<uint8_t>(data, data + stream.getSize());
}

bool LoadState(Instance& inst, std::vector<uint8_t> bytes)
{
  MemoryStream stream(bytes.data(), static_cast<TSize>(bytes.size()));
  return inst.component->setState(&stream) == kResultOk;
}

uint32_t Crc(const uint8_t* p, size_t n)
{
  uint32_t crc = 0xFFFFFFFFu;
  for (size_t i = 0; i < n; i++)
  {
    crc ^= p[i];
    for (int k = 0; k < 8; k++) crc = (crc & 1) ? 0xEDB88320u ^ (crc >> 1) : crc >> 1;
  }
  return crc ^ 0xFFFFFFFFu;
}

void U32(std::vector<uint8_t>& out, uint32_t v)
{
  for (int i = 0; i < 4; i++) out.push_back(static_cast<uint8_t>(v >> (8 * i)));
}

void Section(std::vector<uint8_t>& out, const char tag[5], const std::vector<uint8_t>& body)
{
  out.insert(out.end(), tag, tag + 4);
  U32(out, static_cast<uint32_t>(body.size()));
  out.insert(out.end(), body.begin(), body.end());
}

// A chunk version 2 as StateChunk.h lays it out, with iPlug2's bypass word.
std::vector<uint8_t> WriteChunk(uint32_t patchVersion, const std::string& document)
{
  std::vector<uint8_t> payload, head, ctrl(8, 0), parm;
  U32(head, patchVersion);
  U32(head, 1);  // seed
  U32(head, 0);
  Section(payload, "HEAD", head);
  Section(payload, "DOC ", std::vector<uint8_t>(document.begin(), document.end()));
  ctrl[4] = 0xFF;  // solo -1
  const double accent = 20.;
  uint64_t bits = 0;
  std::memcpy(&bits, &accent, 8);
  for (int i = 0; i < 8; i++) ctrl.push_back(static_cast<uint8_t>(bits >> (8 * i)));
  Section(payload, "CTRL", ctrl);
  U32(parm, 0);
  Section(payload, "PARM", parm);
  std::vector<uint8_t> out = {'P', 'N', 'C', 'H'};
  U32(out, 2);
  U32(out, static_cast<uint32_t>(payload.size()));
  U32(out, Crc(payload.data(), payload.size()));
  out.insert(out.end(), payload.begin(), payload.end());
  U32(out, 0);  // bypass
  return out;
}

/** One section's bytes from a chunk getState saved (StateChunk.h layout:
 *  16-byte header, then u32 tag, u32 length, bytes); empty if absent. */
std::vector<uint8_t> ChunkSection(const std::vector<uint8_t>& chunk, const char tag[5])
{
  const auto u32 = [&](size_t at) {
    uint32_t v = 0;
    for (int i = 0; i < 4; i++) v |= static_cast<uint32_t>(chunk[at + i]) << (8 * i);
    return v;
  };
  if (chunk.size() < 16) return {};
  const size_t end = 16 + static_cast<size_t>(u32(8));
  for (size_t at = 16; at + 8 <= end && end <= chunk.size();)
  {
    const size_t length = u32(at + 4);
    if (at + 8 + length > end) break;
    if (std::memcmp(&chunk[at], tag, 4) == 0)
      return std::vector<uint8_t>(chunk.begin() + at + 8, chunk.begin() + at + 8 + length);
    at += 8 + length;
  }
  return {};
}

/** Stopped blocks with the idle timer running between them, until the
 *  instance's runner has exported its runtime once more (#429). */
bool ExportOnce(HostApplication& host, Instance& inst)
{
  inst.ctx.state &= ~ProcessContext::kPlaying;
  const int64 before = Status(host, inst)["runtimeExports"];
  for (int i = 0; i < 50; i++)
  {
    Block(inst);
    PumpUntil([] { return false; }, 30);
    if (Status(host, inst)["runtimeExports"] > before) return true;
  }
  return false;
}

Json CaseNamed(const Json& documents, const char* name)
{
  if (documents.is_object())
    for (const auto& c : documents["cases"])
      if (c.value("name", "") == name) return c;
  return Json();
}

}  // namespace

void RunStateChecks(VST3::Hosting::Module& module, HostApplication& host, const char* documentsPath,
                    const char* filesPath)
{
  std::printf("--- saved state (#429) ---\n");
  const Json documents = Json::parse(ReadFile(documentsPath), nullptr, false);
  const Json files = Json::parse(ReadFile(filesPath), nullptr, false);
  const Json euclid =
    CaseNamed(documents, "euclid hits, length and rotate with a modulated pattern length and pace");
  const Json custom = CaseNamed(documents, "preset range over unheld custom slots");
  Check(euclid.is_object() && custom.is_object() && files.is_object(),
        "state fixtures read (native-engine-patches-v1.json, native-files-v1.json)");
  Instance a, b, c, d;
  if (!Create(module, host, a) || !Create(module, host, b) || !Create(module, host, c) ||
      !Create(module, host, d))
  {
    Check(false, "create four state test instances");
    return;
  }

  // --- the saving session: a patch and a control through the editor's entry
  Client editor{host, a};
  editor.Hello();
  auto ack = editor.Send({{"type", "patch"}, {"baseRevision", 0}, {"patch", euclid["patch"]},
                          {"engine", euclid["message"]}});
  Check(ack.size() == 1 && ack[0].value("type", "") == "ack", "A takes a Euclidean-rhythm patch");
  editor.Send({{"type", "actions"}, {"actions", {{"flip", true}}}});
  Block(a);
  const std::vector<uint8_t> saved = SaveState(a);
  Check(saved.size() > 1000, "getState saves the patch");

  // --- reopen with the editor never opened, while processing
  Block(b);
  Check(LoadState(b, saved), "setState restores the chunk into a fresh instance");
  Block(b);
  auto sb = Status(host, b);
  Check(sb["hasEngine"] == 1 && sb["revision"] == 1 && sb["bridgeRestores"] == 1 &&
          sb["webviewsOpened"] == 0 && sb["connected"] == 0,
        "the engine holds the restored patch with no editor ever opened");
  Check(SaveState(b) == saved, "the restored instance saves the same chunk again");
  Client later{host, b};
  Check(later.Hello() && later.ready["patch"] == euclid["patch"] &&
          later.ready["controls"]["actions"]["flip"] == true,
        "an editor opened afterwards adopts the restored patch and controls");

  // --- duplicated instances stay apart
  Check(LoadState(c, saved), "a duplicate instance restores the same chunk");
  Client other{host, c};
  other.Hello();
  other.Send({{"type", "patch"}, {"baseRevision", 1}, {"patch", custom["patch"]},
              {"engine", custom["message"]}});
  Check(Status(host, c)["revision"] == 2 && SaveState(b) == saved,
        "an edit on the duplicate leaves the original's state alone");

  // --- the restored instance plays: B's editor never opened, yet from the
  // host's play it sends exactly what a fresh instance given the same
  // document and controls through its editor sends (#429 through #427's
  // runner: the restored engine starts from the saved seed)
  {
    Instance fresh;
    if (!Create(module, host, fresh))
    {
      Check(false, "create the fresh comparison instance");
    }
    else
    {
      Client given{host, fresh};
      given.Hello();
      given.Send({{"type", "patch"}, {"baseRevision", 0}, {"patch", euclid["patch"]},
                  {"engine", euclid["message"]}});
      given.Send({{"type", "actions"}, {"actions", {{"flip", true}}}});
      Lockstep play{b, fresh};
      for (Instance* inst : {&b, &fresh}) inst->ctx.state &= ~ProcessContext::kPlaying;
      play.Run(2);
      for (Instance* inst : {&b, &fresh})
      {
        inst->ctx.state |= ProcessContext::kPlaying;
        inst->ctx.projectTimeMusic = 0.;
        inst->ctx.projectTimeSamples = 0;
      }
      play.comparing = true;
      play.Run(400);  // ~4.3 s at 120 BPM
      std::printf("restored vs fresh: %d blocks, %d with MIDI, %d diverged\n", play.blocks,
                  play.events, play.diverged);
      Check(play.events > 10 && play.diverged == 0 &&
              Status(host, b)["webviewsOpened"] == 0,
            "restored with the editor never opened, B plays exactly what a fresh instance given "
            "the same document plays");
      fresh.ctx.state &= ~ProcessContext::kPlaying;
      Block(fresh);
      Destroy(fresh);
    }
    b.ctx.state &= ~ProcessContext::kPlaying;
    Block(b);
  }

  // --- the saved runtime through the real runner (#429's save path): the
  // idle timer asks, a stopped block lends the engine, the next idle tick
  // exports it and republishes; getState never touches the engine
  {
    Check(ExportOnce(host, a), "stopped, A's engine is lent and its runtime exported from the idle timer");
    const std::vector<uint8_t> stopped = SaveState(a);
    Check(!ChunkSection(stopped, "RUNT").empty() &&
            ChunkSection(stopped, "DOC ") == ChunkSection(saved, "DOC "),
          "getState then carries that runtime beside the same document");
    Instance g;
    if (!Create(module, host, g))
    {
      Check(false, "create the round-trip instance");
    }
    else
    {
      g.ctx.state &= ~ProcessContext::kPlaying;
      Block(g);
      Check(LoadState(g, stopped), "a fresh instance restores the chunk with the runtime");
      Block(g);  // the process thread adopts the restored engine
      Check(ExportOnce(host, g) && SaveState(g) == stopped,
            "save, restore and save again through the real runner: the same chunk");
      Destroy(g);
    }
    // saving while the host plays: an edit is saved at once; the runtime
    // stays the one exported at the last stop
    a.ctx.state |= ProcessContext::kPlaying;
    for (int i = 0; i < 60; i++)
    {
      Block(a);
      if (i % 10 == 0) PumpUntil([] { return false; }, 20);
    }
    auto edit = editor.Send({{"type", "patch"}, {"baseRevision", 1}, {"patch", custom["patch"]},
                             {"engine", custom["message"]}});
    for (int i = 0; i < 20; i++)
    {
      Block(a);
      PumpUntil([] { return false; }, 20);
    }
    const std::vector<uint8_t> playing = SaveState(a);
    const std::vector<uint8_t> doc = ChunkSection(playing, "DOC ");
    const Json file = Json::parse(doc.begin(), doc.end(), nullptr, false);
    Check(edit.size() == 1 && edit[0].value("type", "") == "ack" && file.is_object() &&
            file["patch"] == custom["patch"],
          "saved while the host plays: the document is the edit just made");
    Check(ChunkSection(playing, "RUNT") == ChunkSection(stopped, "RUNT"),
          "and the runtime is the last stopped state, not exported while playing");
    a.ctx.state &= ~ProcessContext::kPlaying;
    Block(a);
  }

  // --- an older file version, migrated on restore
  // a file from before a voice's Length became its Gate (version 6 and older)
  std::string older;
  uint32_t olderVersion = 0;
  for (const auto& f : files["cases"])
  {
    const std::string text = f.value("text", "");
    if (f.value("ok", false) && f.value("savedVersion", 99u) <= 6u &&
        text.find("\"length\":") != std::string::npos)
    {
      older = text;
      olderVersion = f.value("savedVersion", 0u);
      break;
    }
  }
  Check(olderVersion > 0 && LoadState(d, WriteChunk(olderVersion, older)),
        "a chunk holding an older browser file (Length, not Gate) restores");
  Client migrated{host, d};
  Check(migrated.Hello() && migrated.ready["patch"].is_object() &&
          migrated.ready["patch"]["voices"][0].contains("gate") &&
          !migrated.ready["patch"]["voices"][0].contains("length"),
        "the migrated patch reads as the current version (Length is the Gate)");

  // --- refused chunks keep the state that was there
  const auto before = SaveState(b);
  const int64 failures = Status(host, b)["stateRestoreFailures"];
  std::vector<uint8_t> corrupt = saved;
  corrupt[saved.size() / 2] ^= 0x40;
  Check(!LoadState(b, corrupt), "a corrupt chunk (a flipped bit) is refused");
  Check(!LoadState(b, std::vector<uint8_t>(saved.begin(), saved.begin() + saved.size() / 3)),
        "a truncated chunk is refused");
  std::vector<uint8_t> future = saved;
  future[4] = 3;
  Check(!LoadState(b, future), "a chunk from a newer Puncher is refused");
  Json bad = euclid["patch"];
  bad["tempo"] = 5000;
  // The native file corpus is generated from the editor's FILE_VERSION.
  const uint32_t currentVersion = files.value("fileVersion", 0u);
  Check(currentVersion > 0, "the file corpus names the current patch version");
  Json badFile = {{"format", "midiseq"}, {"version", currentVersion}, {"patch", bad}};
  Check(!LoadState(b, WriteChunk(currentVersion, badFile.dump())),
        "a well-formed chunk holding an invalid patch is refused");
  Json newerFile = {{"format", "midiseq"}, {"version", currentVersion + 1}, {"patch", euclid["patch"]}};
  Check(!LoadState(b, WriteChunk(currentVersion, newerFile.dump())),
        "a chunk holding a patch from a newer file version is refused");
  Check(SaveState(b) == before && Status(host, b)["revision"] == 1 &&
          Status(host, b)["stateRestoreFailures"] == failures + 5,
        "every refused chunk left the instance as it was, and was counted");

  Destroy(a);
  Destroy(b);
  Destroy(c);
  Destroy(d);
}

// === Stress (#431) ==========================================================
// A stalled editor, host bypass, and unloading and reloading the plug-in,
// each against playback nothing happens to. Here, not in a file of its own,
// because it drives the same instances, probe and real editor as the checks
// above (their helpers live in this file's anonymous namespace).
// - Stalled editor: the real editor open on A, then its WebView2 processes
//   suspended (the page stops reading: every ExecuteScript waits), while A
//   and B play in lockstep and both take a flood of host MIDI input (each
//   message an `input` for A's editor). Native must keep playing exactly as
//   B, keep its queue bounded (scripts in flight capped, the outbox drops
//   and owes a resync), and the editor must catch up once it reads again.
// - Host bypass: an instrument has no bypass parameter, so a host bypasses
//   it by not calling process (and setProcessing(false)); held notes must
//   be released when processing resumes, never stuck.
// - Unload and reload: RunReloadChecks, after main released its module.

namespace {

/** This process's descendants named msedgewebview2.exe (the editor's WebView2). */
std::vector<DWORD> WebViewProcesses()
{
  std::vector<DWORD> found;
  HANDLE snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
  if (snap == INVALID_HANDLE_VALUE) return found;
  std::vector<PROCESSENTRY32W> all;
  PROCESSENTRY32W pe{};
  pe.dwSize = sizeof(pe);
  for (BOOL ok = Process32FirstW(snap, &pe); ok; ok = Process32NextW(snap, &pe)) all.push_back(pe);
  CloseHandle(snap);
  std::vector<DWORD> parents = {GetCurrentProcessId()};
  for (size_t i = 0; i < parents.size(); i++)
    for (const auto& p : all)
      if (p.th32ParentProcessID == parents[i] && p.th32ProcessID != parents[i])
      {
        parents.push_back(p.th32ProcessID);
        if (_wcsicmp(p.szExeFile, L"msedgewebview2.exe") == 0) found.push_back(p.th32ProcessID);
      }
  return found;
}

/** Suspends or resumes every thread of `pids`; returns how many it reached. */
int SuspendProcesses(const std::vector<DWORD>& pids, bool suspend)
{
  int threads = 0;
  HANDLE snap = CreateToolhelp32Snapshot(TH32CS_SNAPTHREAD, 0);
  if (snap == INVALID_HANDLE_VALUE) return 0;
  THREADENTRY32 te{};
  te.dwSize = sizeof(te);
  for (BOOL ok = Thread32First(snap, &te); ok; ok = Thread32Next(snap, &te))
  {
    if (std::find(pids.begin(), pids.end(), te.th32OwnerProcessID) == pids.end()) continue;
    if (HANDLE t = OpenThread(THREAD_SUSPEND_RESUME, FALSE, te.th32ThreadID))
    {
      if ((suspend ? SuspendThread(t) : ResumeThread(t)) != static_cast<DWORD>(-1)) threads++;
      CloseHandle(t);
    }
  }
  CloseHandle(snap);
  return threads;
}

/** One host MIDI note (on at 0, off at 256) in `inst`'s next block. */
void QueueNote(Instance& inst, int16 pitch)
{
  Event on{};
  on.type = Event::kNoteOnEvent;
  on.sampleOffset = 0;
  on.noteOn.pitch = pitch;
  on.noteOn.velocity = 100.f / 127.f;
  on.noteOn.noteId = -1;
  Event off{};
  off.type = Event::kNoteOffEvent;
  off.sampleOffset = 256;
  off.noteOff.pitch = pitch;
  off.noteOff.noteId = -1;
  inst.in.addEvent(on);
  inst.in.addEvent(off);
}

/** Adds Block()'s note-ons and subtracts its note-offs per (channel, key). */
void Held(const std::string& events, int held[16][128])
{
  std::stringstream tokens(events);
  std::string token;
  while (std::getline(tokens, token, ';'))
  {
    int offset = 0, channel = 0, pitch = 0;
    if (std::sscanf(token.c_str(), "on %d %d %d", &offset, &channel, &pitch) == 3)
      held[channel & 15][pitch & 127]++;
    else if (std::sscanf(token.c_str(), "off %d %d %d", &offset, &channel, &pitch) == 3)
      held[channel & 15][pitch & 127]--;
  }
}

int Stuck(int held[16][128])
{
  int stuck = 0;
  for (int c = 0; c < 16; c++)
    for (int k = 0; k < 128; k++) stuck += held[c][k] < 0 ? -held[c][k] : held[c][k];
  return stuck;
}

/** The demo document and the editor's engine message for it. */
bool DemoPatch(const char* documentsPath, Json& patch, std::string& engine)
{
  if (!documentsPath) return false;
  const Json documents = Json::parse(ReadFile(documentsPath), nullptr, false);
  if (!documents.is_object()) return false;
  for (const auto& c : documents["cases"])
    if (c.value("name", "") == "demo")
    {
      patch = c["patch"];
      engine = c.value("message", "");
      return !engine.empty();
    }
  return false;
}

bool GivePatch(HostApplication& host, Instance& inst, const Json& patch, const std::string& engine)
{
  Client client{host, inst};
  if (!client.Hello()) return false;
  auto ack = client.Send({{"type", "patch"}, {"baseRevision", client.ready.value("revision", 0ull)},
                          {"patch", patch}, {"engine", engine}});
  return ack.size() == 1 && ack[0].value("type", "") == "ack";
}

}  // namespace

std::vector<uint8_t> RunStressChecks(VST3::Hosting::Module& module, HostApplication& host,
                                     const char* documentsPath, bool withEditor)
{
  std::printf("--- stress (#431) ---\n");
  Json patch;
  std::string engine;
  if (!DemoPatch(documentsPath, patch, engine))
  {
    Check(false, "stress: the demo patch and its engine message (native-engine-patches-v1.json)");
    return {};
  }
  Instance a, b;
  if (!Create(module, host, a) || !Create(module, host, b))
  {
    Check(false, "stress: create two instances");
    return {};
  }
  Check(GivePatch(host, a, patch, engine) && GivePatch(host, b, patch, engine),
        "stress: both instances take the demo patch");
  Lockstep lockstep{a, b};
  for (Instance* inst : {&a, &b}) inst->ctx.state &= ~ProcessContext::kPlaying;
  lockstep.Run(1);
  for (Instance* inst : {&a, &b}) inst->ctx.state |= ProcessContext::kPlaying;
  lockstep.comparing = true;
  const std::vector<uint8_t> saved = SaveState(a);

  // --- a stalled editor never changes playback ---------------------------------
  if (withEditor)
  {
    HWND parent = CreateParent();
    const int64 hellos = Status(host, a)["hellos"];
    IPlugView* view = a.controller->createView(ViewType::kEditor);
    bool open = view && view->isPlatformTypeSupported(kPlatformTypeHWND) == kResultTrue &&
                view->attached(parent, kPlatformTypeHWND) == kResultOk;
    open = open && PumpUntil(
                     [&] {
                       auto s = Status(host, a);
                       return s["hellos"] > hellos && s["connected"] == 1;
                     },
                     45000);
    Check(open, "stress: the real editor opens on A and says hello");
    for (int i = 0; i < 20; i++)
    {
      lockstep.Run(1);
      Pump();
    }
    const std::vector<DWORD> pids = WebViewProcesses();
    const int threads = SuspendProcesses(pids, true);
    char what[200];
    snprintf(what, sizeof(what), "stress: the editor's WebView2 processes are suspended (%zu processes, %d threads)",
             pids.size(), threads);
    Check(open && !pids.empty() && threads > 0, what);
    // OnIdle keeps running on this thread's timers and keeps sending A's
    // editor input messages it never reads (about one a tick), until the
    // outbox overflows its 256 messages (or 30 s of wall time)
    int flood = 0;
    const auto stallStart = std::chrono::steady_clock::now();
    const auto stallEnd = stallStart + std::chrono::seconds(30);
    while (std::chrono::steady_clock::now() < stallEnd &&
           (std::chrono::steady_clock::now() < stallStart + std::chrono::seconds(4) ||
            Status(host, a)["outboxDropped"] == 0))
    {
      for (int k = 0; k < 8; k++)
      {
        QueueNote(a, static_cast<int16>(48 + (flood + k) % 24));
        QueueNote(b, static_cast<int16>(48 + (flood + k) % 24));
      }
      lockstep.Run(1);
      a.in.clear();
      b.in.clear();
      flood++;
      Pump();
      Sleep(5);
    }
    auto stalled = Status(host, a);
    std::printf("stalled editor: %d blocks with 8 host notes each; scripts in flight %lld, outbox queued "
                "%lld, dropped %lld\n",
                flood, static_cast<long long>(stalled["scriptsInFlight"]),
                static_cast<long long>(stalled["outboxQueued"]), static_cast<long long>(stalled["outboxDropped"]));
    Check(stalled["scriptsInFlight"] >= 16, "stress: the stalled page stopped reading (scripts in flight at the cap)");
    Check(stalled["outboxQueued"] <= 256 && stalled["outboxDropped"] > 0,
          "stress: what waits behind it is bounded: the outbox dropped and owes one resync");
    SuspendProcesses(pids, false);
    const bool caughtUp = PumpUntil(
      [&] {
        auto s = Status(host, a);
        return s["scriptsInFlight"] < 16 && s["outboxQueued"] == 0;
      },
      20000);
    Check(caughtUp && Status(host, a)["connected"] == 1, "stress: resumed, the editor catches up and stays connected");
    for (int i = 0; i < 20; i++)
    {
      lockstep.Run(1);
      Pump();
    }
    // #454: a host resize is what the editor reopens at, and is saved (WSIZ:
    // u16 width, u16 height). 900 x 640, inside config.h's limits.
    ViewRect resized(0, 0, 900, 640);
    Check(view && view->onSize(&resized) == kResultTrue, "size: the host resizes A's editor");
    PumpUntil([] { return false; }, 300);  // an idle tick republishes the state
    const std::vector<uint8_t> sized = SaveState(a);
    Check(ChunkSection(sized, "WSIZ") == std::vector<uint8_t>{0x84, 0x03, 0x80, 0x02},
          "size: getState saves the editor's new size (WSIZ 900 x 640)");
    if (view)
    {
      view->removed();
      view->release();
    }
    PumpUntil([] { return false; }, 300);
    auto closed = Status(host, a);
    Check(closed["webviewsOpen"] == 0 && closed["connected"] == 0 && ChildWindows(parent) == 0,
          "stress: closing the recovered editor leaves no webview, session or child window");
    const auto askedSize = [](Instance& inst) {
      IPlugView* next = inst.controller->createView(ViewType::kEditor);
      ViewRect rect;
      const bool ok = next && next->getSize(&rect) == kResultOk;
      if (next) next->release();
      return ok ? std::make_pair(rect.getWidth(), rect.getHeight()) : std::make_pair(0, 0);
    };
    Check(askedSize(a) == std::make_pair(900, 640), "size: reopened, A's editor asks for the size it was left at");
    // a project reopened: a fresh instance restores the size; a chunk
    // without one (saved before the resize) loads at the default
    Instance c;
    const bool made = Create(module, host, c);
    Check(made && LoadState(c, sized) && askedSize(c) == std::make_pair(900, 640),
          "size: a restored instance's editor opens at the saved size");
    Check(made && ChunkSection(saved, "WSIZ").empty() && LoadState(c, saved) &&
            askedSize(c) == std::make_pair(1024, 720),
          "size: a chunk without one restores the default size");
    if (made) Destroy(c);
    DestroyWindow(parent);
    std::printf("stall lockstep: %d blocks, %d with MIDI, %d diverged\n", lockstep.blocks, lockstep.events,
                lockstep.diverged);
    Check(lockstep.events > 20 && lockstep.diverged == 0,
          "stress: A plays exactly as B while its editor is stalled, flooded with input and recovers");
  }

  // --- host bypass: process not called, held notes released on return ----------
  {
    // from a clean start: a stopped block releases what A held
    a.ctx.state &= ~ProcessContext::kPlaying;
    Block(a);
    a.ctx.state |= ProcessContext::kPlaying;
    int held[16][128] = {};
    int heldBefore = 0;
    // play until a note is sounding, so the bypass cuts one off
    for (int i = 0; i < 400 && (i < 10 || heldBefore == 0); i++)
    {
      Held(Block(a), held);
      heldBefore = 0;
      for (auto& c : held)
        for (int n : c) heldBefore += n;
    }
    a.processor->setProcessing(false);
    // the host skips 50 blocks; its transport moves on
    a.ctx.projectTimeSamples += 50 * kBlock;
    a.ctx.projectTimeMusic += 50 * kBlock * a.ctx.tempo / 60. / kRate;
    a.processor->setProcessing(true);
    for (int i = 0; i < 40; i++) Held(Block(a), held);
    a.ctx.state &= ~ProcessContext::kPlaying;
    Held(Block(a), held);
    Held(Block(a), held);
    a.ctx.state |= ProcessContext::kPlaying;
    std::printf("bypass: %d notes held when processing stopped\n", heldBefore);
    Check(heldBefore > 0 && Stuck(held) == 0 && Status(host, a)["forcedNoteOffs"] == 0,
          "stress: a host bypass (process not called) leaves no note stuck when processing resumes");
  }
  Destroy(a);
  Destroy(b);
  return saved;
}

void RunReloadChecks(HostApplication& host, const char* bundlePath, const std::vector<uint8_t>& saved)
{
  std::printf("--- unload and reload (#431) ---\n");
  if (saved.empty())
  {
    Check(false, "reload: a saved chunk from the stress checks");
    return;
  }
  std::string first;
  int same = 0, unloaded = 0, loaded = 0;
  constexpr int kCycles = 5;
  DWORD handles0 = 0;
  for (int cycle = 0; cycle < kCycles; cycle++)
  {
    std::string error;
    auto module = VST3::Hosting::Module::create(bundlePath, error);
    if (!module)
    {
      std::printf("reload %d: %s\n", cycle, error.c_str());
      break;
    }
    loaded++;
    std::string played;
    {
      Instance x;
      if (Create(*module, host, x) && LoadState(x, saved))
        for (int i = 0; i < 200; i++) played += Block(x);
      Destroy(x);
    }
    if (cycle == 0) first = played;
    if (!played.empty() && played == first) same++;
    module.reset();
    // the DLL is gone once no handle holds it
    if (!GetModuleHandleW(L"PuncherDev.vst3")) unloaded++;
    if (cycle == 1) GetProcessHandleCount(GetCurrentProcess(), &handles0);
  }
  DWORD handles = 0;
  GetProcessHandleCount(GetCurrentProcess(), &handles);
  std::printf("reload: %d loads, %d unloaded after release, %d played as the first; handles %lu -> %lu\n", loaded,
              unloaded, same, handles0, handles);
  Check(loaded == kCycles && same == kCycles,
        "reload: the bundle loads, restores the saved chunk and plays the same notes 5 times over");
  Check(unloaded == kCycles, "reload: releasing the module unloads the DLL each time");
  Check(handles <= handles0 + 50, "reload: handles do not grow across reloads");
}
