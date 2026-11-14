// HostSmokeTest's host parameter checks (#430), against the built bundle,
// through the VST3 entry points a DAW uses:
// - enumeration: IEditController lists exactly the frozen table
//   (plugin/HostParams.h, tests/fixtures/parameters-v1.txt): IDs, names,
//   steps, defaults, units, automatable;
// - automation: points in IParameterChanges apply at their own sample, all
//   of them (the pinned iPlug2 alone hands over only each queue's last
//   point), in one instance while a second, processed in the same blocks,
//   plays on untouched (multi-instance isolation);
// - gestures: an editor change (through the dev-build bridge probe) reaches
//   the host as begin/perform/end once; the host's echo of it through the
//   queue sends the editor nothing and the host nothing; host automation
//   reaches the editor as one `controls` message and never as a gesture;
// - state: the values survive getState/setState into a fresh instance and
//   read back through getParamNormalized.
// Proves nothing about a DAW's automation lanes; those are the user's
// qualification rows (section 17 of plugin/qualification/live11/, reaper/).
#include "HostSim.h"

#include "public.sdk/source/common/memorystream.h"
#include "pluginterfaces/vst/ivsteditcontroller.h"

using namespace Steinberg;
using namespace Steinberg::Vst;
using namespace hostsim;

namespace {

// The frozen table, restated: a renumbered or renamed parameter fails here
// even if HostParams.h and its fixture were changed together.
struct Expected
{
  const char* name;
  int steps;         // max - min
  double normalDefault;
  const char* units;
};
const Expected kExpected[] = {
  {"Hold", 1, 0., ""},   {"Sync", 1, 0., ""},   {"Flip", 1, 0., ""},
  {"Transpose", 1, 0., ""}, {"Mute 1", 1, 0., ""}, {"Mute 2", 1, 0., ""},
  {"Mute 3", 1, 0., ""}, {"Mute 4", 1, 0., ""}, {"Solo", 4, 0., ""},
  {"Accent", 63, 19. / 63., "vel"},  // 1-64
  // #570, patch settings: Pace (24 paces, 8th the 8th), Notes per step 1-4, Sync voices
  {"Pace", 23, 7. / 23., ""}, {"Notes per step", 3, 1., ""}, {"Sync voices", 1, 0., ""},
};
constexpr int kListed = 13;
// iPlug2's MIDI CC parameters (#570, VST3_NUM_CC_CHANS 16): 130 a channel, hidden
constexpr int kCcParameters = 16 * 130;
constexpr int kMute1 = 4, kSolo = 8, kAccent = 9;

std::string Ascii(const String128 text)
{
  std::string out;
  for (int i = 0; i < 128 && text[i]; i++) out += static_cast<char>(text[i] < 128 ? text[i] : '?');
  return out;
}

/** The host side of IComponentHandler: every gesture, in order. */
class GestureLog : public IComponentHandler
{
public:
  std::vector<std::string> calls;
  tresult PLUGIN_API beginEdit(ParamID id) override
  {
    calls.push_back("begin " + std::to_string(id));
    return kResultOk;
  }
  tresult PLUGIN_API performEdit(ParamID id, ParamValue value) override
  {
    char text[64];
    snprintf(text, sizeof(text), "perform %u %.4f", id, value);
    calls.push_back(text);
    return kResultOk;
  }
  tresult PLUGIN_API endEdit(ParamID id) override
  {
    calls.push_back("end " + std::to_string(id));
    return kResultOk;
  }
  tresult PLUGIN_API restartComponent(int32) override { return kResultOk; }
  tresult PLUGIN_API queryInterface(const TUID iid, void** obj) override
  {
    QUERY_INTERFACE(iid, obj, FUnknown::iid, IComponentHandler)
    QUERY_INTERFACE(iid, obj, IComponentHandler::iid, IComponentHandler)
    *obj = nullptr;
    return kNoInterface;
  }
  uint32 PLUGIN_API addRef() override { return 1; }   // owned by the test, outlives the instance
  uint32 PLUGIN_API release() override { return 1; }
};

/** `events` without the notes starting at `sample` (their note-ons, and the
 *  note-off each would have had: a muted note's note-off is never sent). */
std::vector<Ev> WithoutNotesAt(const std::vector<Ev>& events, int64 sample)
{
  std::vector<Ev> out;
  bool owed[16][128] = {};
  for (const Ev& e : events)
  {
    if (e.type == Event::kNoteOnEvent && e.sample == sample)
    {
      owed[e.channel & 15][e.data1 & 127] = true;
      continue;
    }
    if (e.type == Event::kNoteOffEvent && owed[e.channel & 15][e.data1 & 127] && e.sample > sample)
    {
      owed[e.channel & 15][e.data1 & 127] = false;
      continue;
    }
    out.push_back(e);
  }
  return out;
}

void MuteAll(ParameterChanges& changes, int32 offset, double value)
{
  for (int v = 0; v < 4; v++)
  {
    int32 index = 0;
    if (IParamValueQueue* queue = changes.addParameterData(kMute1 + v, index))
      queue->addPoint(offset, value, index);
  }
}

/** The `controls` messages of a drain (what OnIdle would send the editor). */
std::vector<Json> ControlsMessages(HostApplication& host, Sim& sim)
{
  std::vector<Json> out;
  for (const auto& line : ProbeDrain(host, *sim.connection))
  {
    const Json m = Json::parse(line, nullptr, false);
    if (m.value("type", "") == "controls") out.push_back(m);
  }
  return out;
}

}  // namespace

void RunParameterChecks(VST3::Hosting::Module& module, HostApplication& host, const char* fixturePath,
                        const char* documentsPath)
{
  std::printf("--- host parameters (#430) ---\n");
  const Json fixture = Json::parse(ReadFile(fixturePath), nullptr, false);
  if (!fixture.is_object() || !fixture.contains("cases"))
  {
    Check(false, "params: engine fixture read");
    return;
  }
  const std::string engine = fixture["cases"][0].value("message", "");
  const Json document = DemoDocument(documentsPath);
  Sim a, b;
  std::string sessionA;
  if (!StartInstance(module, host, a, engine, document, "params A", &sessionA)) return;
  if (!StartInstance(module, host, b, engine, document, "params B"))
  {
    StopInstance(a);
    return;
  }
  FUnknownPtr<IEditController> controller(a.component);

  // --- enumeration -------------------------------------------------------------
  bool listed = controller && controller->getParameterCount() == kListed + kCcParameters;
  for (int32 i = 0; listed && i < kListed; i++)
  {
    ParameterInfo info{};
    const Expected& want = kExpected[i];
    listed = controller->getParameterInfo(i, info) == kResultOk && info.id == static_cast<ParamID>(i) &&
             Ascii(info.title) == want.name && info.stepCount == want.steps &&
             std::abs(info.defaultNormalizedValue - want.normalDefault) < 1e-9 &&
             Ascii(info.units) == want.units && (info.flags & ParameterInfo::kCanAutomate) &&
             !(info.flags & ParameterInfo::kIsReadOnly);
    if (!listed)
      std::printf("params: parameter %d is %s, %d steps, default %.4f, flags %d\n", i,
                  Ascii(info.title).c_str(), info.stepCount, info.defaultNormalizedValue, info.flags);
  }
  Check(listed, "params: the host lists exactly the 13 frozen parameters (IDs, names, steps, defaults, units)");
  bool hidden = listed;
  for (int32 i = kListed; hidden && i < kListed + kCcParameters; i++)
  {
    ParameterInfo info{};
    hidden = controller->getParameterInfo(i, info) == kResultOk && info.id >= 65538 &&
             (info.flags & ParameterInfo::kIsHidden) && !(info.flags & ParameterInfo::kCanAutomate);
  }
  Check(hidden, "params: the 2,080 MIDI CC parameters (IMidiMapping's) are hidden and not automatable");

  // --- automation: a reference pass, then the same pass automated in A ---------
  const int blocks = 188;  // 4 beats at 120 BPM in 512-sample blocks
  Blocks(a, 2);
  Blocks(b, 2);
  SetPlaying(b, true);
  b.ctx.projectTimeMusic = 0.;
  const int64 refStart = b.timeline;
  Blocks(b, blocks);
  const std::vector<Ev> reference = Slice(b.events, refStart, b.timeline);
  SetPlaying(b, false);
  Block(b);
  // a note-on inside a block, none on the next sample
  int64 at = -1;
  for (const Ev& e : reference)
  {
    if (e.type != Event::kNoteOnEvent || e.sample < a.block || e.sample % a.block < 4 || e.sample % a.block > 500)
      continue;
    bool clear = true;
    for (const Ev& o : reference)
      clear = clear && !(o.type == Event::kNoteOnEvent && o.sample == e.sample + 1);
    if (clear)
    {
      at = e.sample;
      break;
    }
  }
  Check(at > 0, "params: the demo has a note-on inside a block to automate around");
  const int32 k = static_cast<int32>(at % a.block);
  const int automatedBlock = static_cast<int>(at / a.block);

  // both play the same pass in the same blocks; only A gets parameter changes
  SetPlaying(a, true);
  SetPlaying(b, true);
  a.ctx.projectTimeMusic = b.ctx.projectTimeMusic = 0.;
  const int64 startA = a.timeline, startB = b.timeline;
  for (int i = 0; i < blocks; i++)
  {
    ParameterChanges changes(8);
    if (i == automatedBlock)
    {
      MuteAll(changes, k, 1.);       // on, on the note's own sample
      MuteAll(changes, k + 1, 0.);   // and off again in the same block
      a.data.inputParameterChanges = &changes;
    }
    Block(a);
    a.data.inputParameterChanges = nullptr;
    Block(b);
  }
  const std::vector<Ev> automated = Slice(a.events, startA, a.timeline);
  const std::vector<Ev> untouched = Slice(b.events, startB, b.timeline);
  Check(automated == WithoutNotesAt(reference, at),
        "params: a mute lane on for one sample mutes exactly the note on it (each point at its own sample, "
        "every point applied, not only the queue's last)");
  Check(untouched == reference, "params: a second instance in the same blocks plays on untouched (isolation)");
  SetPlaying(a, false);
  SetPlaying(b, false);
  Block(a);
  Block(b);

  // --- isolation while A is muted across B's block ---------------------------
  // Above, A is unmuted again inside its block, so state the instances shared
  // would be back to normal before B renders. Here A stays muted from the
  // note's sample until its next block, and B renders the same block between.
  SetPlaying(a, true);
  SetPlaying(b, true);
  a.ctx.projectTimeMusic = b.ctx.projectTimeMusic = 0.;
  const int64 heldA = a.timeline, heldB = b.timeline;
  for (int i = 0; i < blocks; i++)
  {
    ParameterChanges changes(8);
    if (i == automatedBlock) MuteAll(changes, k, 1.);
    if (i == automatedBlock + 1) MuteAll(changes, 0, 0.);
    if (i == automatedBlock || i == automatedBlock + 1) a.data.inputParameterChanges = &changes;
    Block(a);
    a.data.inputParameterChanges = nullptr;
    Block(b);
  }
  Check(Slice(a.events, heldA, a.timeline) != reference && Slice(b.events, heldB, b.timeline) == reference,
        "params: a second instance plays on untouched while the first holds a mute across the block (isolation)");
  SetPlaying(a, false);
  SetPlaying(b, false);
  Block(a);
  Block(b);

  // --- host automation reaches the editor once, never the host ------------------
  GestureLog log;
  controller->setComponentHandler(&log);
  ControlsMessages(host, a);  // the mute lane ended where it began: nothing to show
  {
    ParameterChanges accent(2);
    int32 index = 0;
    if (IParamValueQueue* queue = accent.addParameterData(kAccent, index)) queue->addPoint(0, 1., index);
    a.data.inputParameterChanges = &accent;
    Block(a);  // stopped: applied at the block end
    a.data.inputParameterChanges = nullptr;
  }
  std::vector<Json> controls = ControlsMessages(host, a);
  auto status = ProbeStatus(host, *a.connection);
  if (controls.size() != 1 || status.at("hostGestures") != 0 || !log.calls.empty())
    std::printf("params: %zu controls messages, %lld gestures, %zu host calls%s%s\n", controls.size(),
                static_cast<long long>(status.at("hostGestures")), log.calls.size(),
                log.calls.empty() ? "" : ", first ", log.calls.empty() ? "" : log.calls[0].c_str());
  Check(controls.size() == 1 && controls[0]["controls"].value("accentAmount", 0.) == 64. &&
          status.at("param9") == 64 && status.at("hostGestures") == 0 && log.calls.empty(),
        "params: host automation reaches the editor as one controls message and is never sent back to the host");
  std::printf("params: point changes %lld, render splits %lld, late %lld\n",
              static_cast<long long>(status.at("paramChanges")), static_cast<long long>(status.at("paramSplits")),
              static_cast<long long>(status.at("paramLate")));

  // --- an editor gesture, and the host's echo of it ---------------------------
  int request = 2;
  const auto post = [&](Json body) {
    body["session"] = sessionA;
    body["requestId"] = request++;
    return ProbePost(host, *a.connection, Json({{"msg", "PNCH"}, {"body", body}}).dump());
  };
  post({{"type", "listening"}, {"solo", nullptr}, {"muted", Json::array({2})}});
  const std::vector<std::string> wantGesture = {"begin 6", "perform 6 1.0000", "end 6"};
  if (log.calls != wantGesture)
  {
    std::printf("params: the host saw %zu gesture calls:", log.calls.size());
    for (const auto& call : log.calls) std::printf(" [%s]", call.c_str());
    std::printf(" (hostGestures %lld)\n", static_cast<long long>(ProbeStatus(host, *a.connection).at("hostGestures")));
  }
  Check(log.calls == wantGesture, "params: an editor mute goes to the host as one begin/perform/end gesture");
  {
    // the host records it and plays it back through the queue
    ParameterChanges echo(2);
    int32 index = 0;
    if (IParamValueQueue* queue = echo.addParameterData(kMute1 + 2, index)) queue->addPoint(0, 1., index);
    a.data.inputParameterChanges = &echo;
    Block(a);
    a.data.inputParameterChanges = nullptr;
  }
  controls = ControlsMessages(host, a);
  post({{"type", "accentAmount"}, {"amount", 64}});  // the value native already has
  Check(controls.empty() && log.calls == wantGesture,
        "params: the host's echo of an editor gesture reaches neither the editor nor the host (no loop)");
  post({{"type", "listening"}, {"solo", 1}, {"muted", Json::array({2})}});
  Check(log.calls.size() == 6 && log.calls[3] == "begin 8" && log.calls[4] == "perform 8 0.5000",
        "params: an editor change of solo gestures only solo, not the mute it restated");

  // --- state: the parameters survive getState/setState -------------------------
  MemoryStream saved;
  const bool got = a.component->getState(&saved) == kResultOk;
  controller->setComponentHandler(nullptr);
  Sim c;
  bool restored = false;
  if (got && StartInstance(module, host, c, engine, document, "params C"))
  {
    saved.seek(0, IBStream::kIBSeekSet, nullptr);
    FUnknownPtr<IEditController> restoredController(c.component);
    restored = c.component->setState(&saved) == kResultOk && restoredController &&
               restoredController->getParamNormalized(kMute1 + 2) == 1. &&
               restoredController->getParamNormalized(kSolo) == 0.5 &&
               restoredController->getParamNormalized(kAccent) == 1. &&
               ProbeStatus(host, *c.connection).at("param9") == 64;
    StopInstance(c);
  }
  Check(restored, "params: getState/setState brings every parameter back, read back by the host");
  Check(Stuck(a.events) == 0 && Stuck(b.events) == 0 && a.badOffsets == 0,
        "params: no note stuck, offsets in block");
  StopInstance(a);
  StopInstance(b);
}
