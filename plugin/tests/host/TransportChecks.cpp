// HostSmokeTest's host-transport checks (#427) and host MIDI checks (#428,
// section "Host MIDI" at the end), against the built bundle.
//
// One fresh instance gets the fixture's demo patch through the bridge probe,
// then a simulated host drives process() with a ProcessContext the way a DAW
// does: play, stop, play again from the same place, a seek, a loop brace, a
// tempo change, a sample-rate change (deactivate, setupProcessing at 96 kHz,
// reactivate) and an offline (kOffline) render. Every MIDI event is captured
// on the host's sample timeline. The checks: offsets inside the block, note-
// offs on the discontinuity's sample before anything else, no note stuck,
// the same notes on the same samples for the same transport (real time and
// offline), and EngineRunner's own counters (probe) agreeing.
//
// The exhaustive sample-offset checks against the engine alone are the
// CTest (plugin/tests/EngineRunnerTest.cpp); this proves the same through
// the VST3 entry points, iPlug2's MIDI queue and the host event list. It
// proves nothing about a real DAW's transport: that is the user's pass
// (plugin/qualification/, the "Host transport" rows).
#include "BridgeChecks.h"

#include "json.hpp"
#include "public.sdk/source/vst/hosting/eventlist.h"
#include "public.sdk/source/vst/hosting/parameterchanges.h"
#include "public.sdk/source/vst/hosting/processdata.h"
#include "pluginterfaces/vst/ivstaudioprocessor.h"
#include "pluginterfaces/vst/ivstcomponent.h"
#include "pluginterfaces/vst/ivstevents.h"
#include "pluginterfaces/vst/ivstprocesscontext.h"

#define NOMINMAX
#include <windows.h>

#include <chrono>
#include <cmath>
#include <cstdio>
#include <fstream>
#include <sstream>
#include <string>
#include <vector>

using namespace Steinberg;
using namespace Steinberg::Vst;
using Json = nlohmann::ordered_json;

namespace {

struct Ev
{
  int64 sample;  // on the capture timeline (continuous across stops)
  int type;      // Event::kNoteOnEvent / kNoteOffEvent / kLegacyMIDICCOutEvent
  int channel, data1, data2;
  bool operator==(const Ev& o) const
  {
    return sample == o.sample && type == o.type && channel == o.channel && data1 == o.data1 &&
           data2 == o.data2;
  }
};

struct Sim
{
  IPtr<IComponent> component;
  IPtr<IAudioProcessor> processor;
  IPtr<IConnectionPoint> connection;
  HostProcessData data;
  EventList in{16};
  EventList out{2048};
  ProcessContext ctx{};
  int block = 512;
  int64 timeline = 0;
  std::vector<Ev> events;
  int badOffsets = 0;
  bool cycleOn = false;
};

bool Setup(Sim& sim, double rate, int32 mode)
{
  ProcessSetup setup{mode, kSample32, sim.block, rate};
  if (sim.processor->setupProcessing(setup) != kResultOk) return false;
  if (sim.component->setActive(true) != kResultOk) return false;
  sim.processor->setProcessing(true);
  sim.ctx.sampleRate = rate;
  return true;
}

void Deactivate(Sim& sim)
{
  sim.processor->setProcessing(false);
  sim.component->setActive(false);
}

void Block(Sim& sim)
{
  sim.out.clear();
  sim.data.numSamples = sim.block;
  sim.processor->process(sim.data);
  for (int32 i = 0; i < sim.out.getEventCount(); i++)
  {
    Event e{};
    sim.out.getEvent(i, e);
    if (e.sampleOffset < 0 || e.sampleOffset >= sim.block) sim.badOffsets++;
    Ev ev{sim.timeline + e.sampleOffset, e.type, 0, 0, 0};
    if (e.type == Event::kNoteOnEvent)
      ev = {ev.sample, e.type, e.noteOn.channel, e.noteOn.pitch, static_cast<int>(std::lround(e.noteOn.velocity * 127.f))};
    else if (e.type == Event::kNoteOffEvent)
      ev = {ev.sample, e.type, e.noteOff.channel, e.noteOff.pitch, 0};
    else if (e.type == Event::kLegacyMIDICCOutEvent)
      ev = {ev.sample, e.type, e.midiCCOut.channel, e.midiCCOut.controlNumber, e.midiCCOut.value};
    sim.events.push_back(ev);
  }
  const bool playing = (sim.ctx.state & ProcessContext::kPlaying) != 0;
  if (playing)
  {
    sim.ctx.projectTimeMusic += sim.block * sim.ctx.tempo / 60. / sim.ctx.sampleRate;
    if (sim.cycleOn && sim.ctx.projectTimeMusic >= sim.ctx.cycleEndMusic)
      sim.ctx.projectTimeMusic = sim.ctx.cycleStartMusic + (sim.ctx.projectTimeMusic - sim.ctx.cycleEndMusic);
  }
  sim.ctx.projectTimeSamples += sim.block;
  sim.timeline += sim.block;
}

void Blocks(Sim& sim, int n)
{
  for (int i = 0; i < n; i++) Block(sim);
}

void SetPlaying(Sim& sim, bool playing)
{
  if (playing) sim.ctx.state |= ProcessContext::kPlaying;
  else sim.ctx.state &= ~ProcessContext::kPlaying;
}

void PumpFor(int ms)
{
  const auto end = std::chrono::steady_clock::now() + std::chrono::milliseconds(ms);
  while (std::chrono::steady_clock::now() < end)
  {
    MSG msg;
    while (PeekMessageW(&msg, nullptr, 0, 0, PM_REMOVE))
    {
      TranslateMessage(&msg);
      DispatchMessageW(&msg);
    }
    Sleep(5);
  }
}

/** Runs the main thread (iPlug2's idle timer: EngineRunner::Service) until
 *  the spare engine is back, as a host's UI thread would between restarts. */
bool PumpUntilSpare(HostApplication& host, Sim& sim)
{
  for (int i = 0; i < 100; i++)
  {
    if (ProbeStatus(host, *sim.connection)["spareReady"] == 1) return true;
    PumpFor(10);
  }
  return false;
}

int Stuck(const std::vector<Ev>& events)
{
  int held[16][128] = {};
  for (const Ev& e : events)
  {
    if (e.type == Event::kNoteOnEvent) held[e.channel & 15][e.data1 & 127]++;
    if (e.type == Event::kNoteOffEvent) held[e.channel & 15][e.data1 & 127]--;
  }
  int stuck = 0;
  for (auto& channel : held)
    for (int n : channel) stuck += std::abs(n);
  return stuck;
}

int NoteOns(const std::vector<Ev>& events)
{
  int n = 0;
  for (const Ev& e : events) n += e.type == Event::kNoteOnEvent ? 1 : 0;
  return n;
}

std::vector<Ev> Slice(const std::vector<Ev>& events, int64 from, int64 to)
{
  std::vector<Ev> out;
  for (const Ev& e : events)
    if (e.sample >= from && e.sample < to) out.push_back({e.sample - from, e.type, e.channel, e.data1, e.data2});
  return out;
}

/** Leading note-offs at relative sample 0 (a discontinuity's release). */
int LeadingOffs(const std::vector<Ev>& slice)
{
  int n = 0;
  for (const Ev& e : slice)
  {
    if (e.sample != 0 || e.type != Event::kNoteOffEvent) break;
    n++;
  }
  return n;
}

std::string ReadFile(const char* path)
{
  std::ifstream f(path, std::ios::binary);
  std::stringstream ss;
  ss << f.rdbuf();
  return ss.str();
}

/**
 * A fresh, active instance at 48 kHz, 120 BPM, stopped, with the editor's
 * first patch (the fixture's engine message) acked through the probe;
 * `session` is the probe's bridge session. `label` prefixes the checks.
 */
bool StartInstance(VST3::Hosting::Module& module, HostApplication& host, Sim& sim,
                   const std::string& engine, const char* label, std::string* session = nullptr)
{
  char what[160];
  for (auto& info : module.getFactory().classInfos())
  {
    if (info.category() != kVstAudioEffectClass) continue;
    sim.component = module.getFactory().createInstance<IComponent>(info.ID());
    break;
  }
  if (!sim.component || sim.component->initialize(&host) != kResultOk)
  {
    snprintf(what, sizeof(what), "%s: create an instance", label);
    Check(false, what);
    return false;
  }
  sim.processor = FUnknownPtr<IAudioProcessor>(sim.component);
  sim.connection = FUnknownPtr<IConnectionPoint>(sim.component);
  sim.component->activateBus(kEvent, kInput, 0, true);
  sim.component->activateBus(kEvent, kOutput, 0, true);
  snprintf(what, sizeof(what), "%s: setupProcessing 48 kHz, active", label);
  Check(Setup(sim, 48000., kRealtime), what);
  sim.data.prepare(*sim.component, sim.block, kSample32);
  sim.data.inputEvents = &sim.in;
  sim.data.outputEvents = &sim.out;
  sim.data.processContext = &sim.ctx;
  sim.ctx.state = ProcessContext::kTempoValid | ProcessContext::kTimeSigValid |
                  ProcessContext::kProjectTimeMusicValid;
  sim.ctx.tempo = 120.;
  sim.ctx.timeSigNumerator = 4;
  sim.ctx.timeSigDenominator = 4;

  // the editor's first patch, through the probe (the engine's MSQB message)
  auto replies = ProbePost(host, *sim.connection, R"({"msg":"PNCH","body":{"type":"hello","protocol":1}})");
  const Json ready = replies.empty() ? Json() : Json::parse(replies[0], nullptr, false);
  if (session) *session = ready.value("session", "");
  const Json patch = {{"type", "patch"}, {"session", ready.value("session", "")}, {"requestId", 1},
                      {"baseRevision", 0},
                      {"patch", {{"name", ""}, {"tempo", 120},
                                 {"voices", {Json::object(), Json::object(), Json::object(), Json::object()}},
                                 {"steps", Json::array({Json::object()})}}},
                      {"engine", engine}};
  replies = ProbePost(host, *sim.connection, Json({{"msg", "PNCH"}, {"body", patch}}).dump());
  snprintf(what, sizeof(what), "%s: the demo patch is acked", label);
  const bool acked =
    replies.size() == 1 && Json::parse(replies[0], nullptr, false).value("type", "") == "ack";
  Check(acked, what);
  return acked;
}

void StopInstance(Sim& sim)
{
  Deactivate(sim);
  sim.data.unprepare();
  sim.connection = nullptr;
  sim.processor = nullptr;
  sim.component->terminate();
}

}  // namespace

void RunTransportChecks(VST3::Hosting::Module& module, HostApplication& host, const char* fixturePath)
{
  std::printf("--- host transport (#427) ---\n");
  const Json fixture = Json::parse(ReadFile(fixturePath), nullptr, false);
  if (!fixture.is_object() || !fixture.contains("cases"))
  {
    Check(false, "transport: engine fixture read");
    return;
  }
  const std::string engine = fixture["cases"][0].value("message", "");

  Sim sim;
  if (!StartInstance(module, host, sim, engine, "transport")) return;
  Blocks(sim, 2);  // stopped: adopts the engine, plays nothing
  Check(sim.events.empty(), "transport: nothing is sequenced while the host is stopped");

  // --- play from beat 0 ----------------------------------------------------------
  const int beats4 = 188;  // 4 beats at 120 BPM in 512-sample blocks (96,256 samples)
  SetPlaying(sim, true);
  sim.ctx.projectTimeMusic = 0.;
  const int64 play1 = sim.timeline;
  Blocks(sim, beats4);
  const std::vector<Ev> first = Slice(sim.events, play1, sim.timeline);
  std::printf("transport: %d note-ons in the first 4 beats\n", NoteOns(first));
  Check(NoteOns(first) >= 4, "transport: the engine plays the patch from the host's play");
  Check(ProbeStatus(host, *sim.connection)["sequencing"] == 1, "transport: probe says sequencing");

  // --- stop: every sounding note off at the stop block's first sample --------------
  const int64 sounding = ProbeStatus(host, *sim.connection)["sounding"];
  SetPlaying(sim, false);
  const int64 stopAt = sim.timeline;
  Block(sim);
  const auto stopSlice = Slice(sim.events, stopAt, sim.timeline);
  Check(LeadingOffs(stopSlice) == static_cast<int>(sounding) &&
          stopSlice.size() == static_cast<size_t>(sounding),
        "transport: stop sends one note-off per sounding note, at offset 0");
  Check(Stuck(sim.events) == 0 && ProbeStatus(host, *sim.connection)["sounding"] == 0,
        "transport: nothing stuck after stop");

  // --- play again from beat 0: the same notes on the same samples -----------------
  Check(PumpUntilSpare(host, sim), "transport: the idle timer readies the spare engine");
  SetPlaying(sim, true);
  sim.ctx.projectTimeMusic = 0.;
  const int64 play2 = sim.timeline;
  Blocks(sim, beats4);
  const std::vector<Ev> second = Slice(sim.events, play2, sim.timeline);
  Check(second == first, "transport: play again from the same beat: identical MIDI (seeded restart)");

  // --- seek while playing ----------------------------------------------------------
  // (4 beats of real time went by: a host's UI thread would have run the idle
  // timer; without it this restart counts as unseeded)
  PumpUntilSpare(host, sim);
  const int64 beforeSeek = ProbeStatus(host, *sim.connection)["sounding"];
  sim.ctx.projectTimeMusic = 16.;
  const int64 seekAt = sim.timeline;
  Blocks(sim, 40);
  const auto seekSlice = Slice(sim.events, seekAt, sim.timeline);
  Check(beforeSeek > 0 && LeadingOffs(seekSlice) == static_cast<int>(beforeSeek),
        "transport: a seek sends the note-offs first, at the jump's sample");
  Check(ProbeStatus(host, *sim.connection)["seeks"] == 1, "transport: probe counts one seek");
  PumpUntilSpare(host, sim);

  // --- loop brace 16..18 (cycle reported): wraps inside blocks ---------------------
  sim.cycleOn = true;
  sim.ctx.state |= ProcessContext::kCycleActive | ProcessContext::kCycleValid;
  sim.ctx.cycleStartMusic = 16.;
  sim.ctx.cycleEndMusic = 18.;
  for (int pass = 0; pass < 3; pass++)
  {
    Blocks(sim, 47);  // 2 beats = 48,000 samples ~ 94 blocks; pump half-way
    PumpUntilSpare(host, sim);
    Blocks(sim, 47);
    PumpUntilSpare(host, sim);
  }
  const auto status = ProbeStatus(host, *sim.connection);
  std::printf("transport: loop wraps %lld, loop jumps %lld, seeks %lld\n",
              static_cast<long long>(status.at("loopWraps")), static_cast<long long>(status.at("loopJumps")),
              static_cast<long long>(status.at("seeks")));
  Check(status.at("loopWraps") >= 2 && status.at("seeks") == 1,
        "transport: the loop brace wraps inside blocks, never taken for a seek");
  sim.cycleOn = false;
  sim.ctx.state &= ~(ProcessContext::kCycleActive | ProcessContext::kCycleValid);

  // --- tempo change while playing ---------------------------------------------------
  const int64 startsBefore = ProbeStatus(host, *sim.connection)["starts"];
  sim.ctx.tempo = 90.;
  Blocks(sim, 60);
  Check(ProbeStatus(host, *sim.connection)["starts"] == startsBefore &&
          ProbeStatus(host, *sim.connection)["seeks"] == 1,
        "transport: a tempo change plays on, no restart");

  // --- sample-rate change: deactivate, setupProcessing 96 kHz, reactivate ----------
  const int64 heldAtRate = ProbeStatus(host, *sim.connection)["sounding"];
  Deactivate(sim);
  Check(Setup(sim, 96000., kRealtime), "transport: setupProcessing 96 kHz");
  const int64 rateAt = sim.timeline;
  Blocks(sim, 200);
  const auto rateSlice = Slice(sim.events, rateAt, sim.timeline);
  Check(LeadingOffs(rateSlice) == static_cast<int>(heldAtRate),
        "transport: notes held at deactivation get their note-offs in the first block after");
  Check(NoteOns(rateSlice) > 0, "transport: and it plays on at 96 kHz");

  // --- offline render (Export, Freeze): same notes as real time --------------------
  SetPlaying(sim, false);
  Block(sim);
  Deactivate(sim);
  sim.ctx.tempo = 120.;
  Check(Setup(sim, 48000., kOffline), "transport: setupProcessing kOffline 48 kHz");
  PumpUntilSpare(host, sim);
  SetPlaying(sim, true);
  sim.ctx.projectTimeMusic = 0.;
  const int64 offlineAt = sim.timeline;
  Blocks(sim, beats4);  // no message pump: offline never waits for the UI
  const std::vector<Ev> offline = Slice(sim.events, offlineAt, sim.timeline);
  Check(offline == first, "transport: an offline render from beat 0 is identical to real time");

  SetPlaying(sim, false);
  Block(sim);
  const auto end = ProbeStatus(host, *sim.connection);
  Check(Stuck(sim.events) == 0, "transport: no note stuck over the whole run");
  Check(sim.badOffsets == 0, "transport: every offset inside its block");
  Check(end.at("forcedNoteOffs") == 0 && end.at("engineErrors") == 0 && end.at("restartsUnseeded") == 0,
        "transport: no forced note-off, engine error or unseeded restart");
  std::printf("transport: %zu events, starts %lld, unseeded %lld, forced note-offs %lld, engine errors "
              "%lld, late events %lld, overload blocks %lld\n",
              sim.events.size(), static_cast<long long>(end.at("starts")),
              static_cast<long long>(end.at("restartsUnseeded")),
              static_cast<long long>(end.at("forcedNoteOffs")), static_cast<long long>(end.at("engineErrors")),
              static_cast<long long>(end.at("lateEvents")), static_cast<long long>(end.at("overloadBlocks")));

  StopInstance(sim);
}

// === Host MIDI (#428) =======================================================
// Input from the plug-in's own track (a note event and a CC through
// IMidiMapping) reaches the editor's side stamped and is never echoed;
// panic sends note-offs then All Notes Off per used channel; an audition
// plays while stopped with exact note ownership, ends at its length and at
// stopPreview, and is refused while playing; input while the editor is
// closed waits for the next editor only while armed. Recording itself (MIDIRecorder
// in the editor) is app/src/plugin/pluginStore.test.ts.

void RunHostMidiChecks(VST3::Hosting::Module& module, HostApplication& host, const char* fixturePath)
{
  std::printf("--- host MIDI (#428) ---\n");
  const Json fixture = Json::parse(ReadFile(fixturePath), nullptr, false);
  if (!fixture.is_object() || !fixture.contains("cases"))
  {
    Check(false, "host MIDI: engine fixture read");
    return;
  }
  Sim sim;
  std::string session;
  if (!StartInstance(module, host, sim, fixture["cases"][0].value("message", ""), "host MIDI", &session))
    return;
  int request = 2;
  const auto post = [&](Json body) {
    body["session"] = session;
    body["requestId"] = request++;
    return ProbePost(host, *sim.connection, Json({{"msg", "PNCH"}, {"body", body}}).dump());
  };
  const auto noteOn = [](int32 offset, int16 pitch, float velocity) {
    Event e{};
    e.type = Event::kNoteOnEvent;
    e.sampleOffset = offset;
    e.noteOn.channel = 0;
    e.noteOn.pitch = pitch;
    e.noteOn.velocity = velocity;
    e.noteOn.noteId = -1;
    return e;
  };
  // the first input message's events, and the transport snapshot, of a drain
  const auto drain = [&](Json& input, Json& transport) {
    input = Json();
    transport = Json();
    for (const auto& line : ProbeDrain(host, *sim.connection))
    {
      const Json m = Json::parse(line, nullptr, false);
      if (m.value("type", "") == "input" && input.is_null()) input = m["events"];
      if (m.value("type", "") == "transport") transport = m;
    }
  };
  Blocks(sim, 2);  // adopts the engine
  Json input, transport;
  drain(input, transport);

  // --- input while stopped: a CC (IMidiMapping) and a note, in sample order --
  Event first = noteOn(100, 64, 100.f / 127.f);
  sim.in.addEvent(first);
  ParameterChanges params(4);
  int32 index = 0;
  // kMIDICCParamStartIdx (65538) + channel 0 * 130 + CC 74 (IPlugVST3.cpp)
  if (IParamValueQueue* queue = params.addParameterData(65538 + 74, index))
    queue->addPoint(50, 64.5 / 127., index);  // iPlug2 truncates value * 127
  sim.data.inputParameterChanges = &params;
  const size_t before = sim.events.size();
  Block(sim);
  sim.in.clear();
  sim.data.inputParameterChanges = nullptr;
  Check(sim.events.size() == before, "host MIDI: input is never echoed to the output");
  drain(input, transport);
  const bool stoppedOk = input.is_array() && input.size() == 2 &&
                         input[0]["data"] == Json::array({0xB0, 74, 64}) && input[0]["step"].is_null() &&
                         input[1]["data"][0] == 0x90 && input[1]["data"][1] == 64 &&
                         input[1]["step"].is_null();
  if (input.is_array() && input.size() == 2)
    std::printf("host MIDI: a host velocity of 100/127 arrives as %d\n", input[1]["data"][2].get<int>());
  Check(stoppedOk, "host MIDI: stopped, a CC and a note reach the editor in sample order, on no step");

  // --- input while playing: stamped with the engine's step and the epoch ----
  SetPlaying(sim, true);
  sim.ctx.projectTimeMusic = 0.;
  Blocks(sim, 30);
  Event second = noteOn(10, 65, 0.5f);
  sim.in.addEvent(second);
  Block(sim);
  sim.in.clear();
  drain(input, transport);
  const auto status = ProbeStatus(host, *sim.connection);
  Check(input.is_array() && input.size() == 1 && input[0]["step"].is_number_integer() &&
          input[0]["epoch"] == status.at("epoch") && input[0]["beat"].get<double>() > 0.,
        "host MIDI: playing, input is stamped with the step, beat and epoch at its sample");
  Check(transport.value("voiceDots", Json()).is_array() && transport.value("tempo", 0.) == 120.,
        "host MIDI: the transport snapshot carries the voice dots and the host tempo");

  // --- panic: note-offs, then All Notes Off on every used channel ----------
  Blocks(sim, 40);
  int used = 0;
  for (const Ev& e : sim.events) used |= 1 << (e.channel & 15);
  const int64 sounding = ProbeStatus(host, *sim.connection)["sounding"];
  post({{"type", "panic"}});
  const int64 panicAt = sim.timeline;
  Block(sim);
  const auto panicSlice = Slice(sim.events, panicAt, sim.timeline);
  int cleared = 0;
  const int leading = LeadingOffs(panicSlice);
  bool offsFirst = leading == static_cast<int>(sounding);
  for (size_t i = static_cast<size_t>(leading); i < panicSlice.size(); i++)
  {
    const Ev& e = panicSlice[i];
    if (e.type == Event::kLegacyMIDICCOutEvent && e.data1 == 123 && e.sample == 0) cleared |= 1 << e.channel;
    else offsFirst = false;
  }
  std::printf("host MIDI: panic released %lld notes; channels used %04X, All Notes Off on %04X\n",
              static_cast<long long>(sounding), used, cleared);
  Check(sounding > 0 && offsFirst && cleared == used && Stuck(sim.events) == 0,
        "host MIDI: panic sends every note-off, then CC 123 on each used channel");

  // --- audition while stopped: two voices on one key, exact ownership -------
  SetPlaying(sim, false);
  Block(sim);
  const Json shared = {{"beat", 0}, {"type", "noteOn"}, {"channel", 2}, {"number", 72}, {"value", 90}};
  Json events = Json::array();
  for (int v = 0; v < 2; v++)
  {
    Json on = shared;
    on["voice"] = v;
    events.push_back(on);
  }
  events.push_back({{"beat", 0.5}, {"type", "noteOff"}, {"voice", 0}, {"channel", 2}, {"number", 72}, {"value", 0}});
  events.push_back({{"beat", 1}, {"type", "noteOff"}, {"voice", 1}, {"channel", 2}, {"number", 72}, {"value", 0}});
  auto replies = post({{"type", "previewStep"}, {"step", 0}, {"lengthBeats", 2}, {"events", events}});
  Check(replies.size() == 1 && Json::parse(replies[0], nullptr, false).value("type", "") == "ack",
        "host MIDI: the audition is acked");
  const int64 auditionAt = sim.timeline;
  Blocks(sim, 20);
  drain(input, transport);
  Check(transport.value("auditioning", false), "host MIDI: the snapshot says an audition is playing");
  Blocks(sim, 80);  // past its 2 beats (48,000 samples)
  const auto audition = Slice(sim.events, auditionAt, sim.timeline);
  const std::vector<Ev> wantAudition = {{0, Event::kNoteOnEvent, 1, 72, 90},
                                        {24000, Event::kNoteOffEvent, 1, 72, 0}};
  Check(audition == wantAudition,
        "host MIDI: an audition's shared key: one note-on, one note-off when the last voice lets go");

  // --- stopPreview cuts an audition; none starts while playing --------------
  Json held = shared;
  held["voice"] = 3;
  post({{"type", "previewStep"}, {"step", 0}, {"lengthBeats", 8}, {"events", Json::array({held})}});
  Blocks(sim, 4);
  post({{"type", "stopPreview"}});
  const int64 stopAt = sim.timeline;
  Block(sim);
  const auto stopped = Slice(sim.events, stopAt, sim.timeline);
  Check(stopped.size() == 1 && stopped[0].type == Event::kNoteOffEvent && stopped[0].sample == 0,
        "host MIDI: stopPreview releases the audition at the next block");
  SetPlaying(sim, true);
  sim.ctx.projectTimeMusic = 0.;
  Blocks(sim, 4);
  post({{"type", "previewStep"}, {"step", 0}, {"lengthBeats", 8}, {"events", Json::array({held})}});
  Blocks(sim, 4);
  SetPlaying(sim, false);
  Block(sim);
  const auto end = ProbeStatus(host, *sim.connection);
  Check(end.at("auditionsRefused") == 1, "host MIDI: an audition asked while the host plays is refused");

  // --- the editor closes mid-take: input waits for the next editor ---------
  // (a hello in another protocol ends the session, as CloseWindow does)
  const auto hello = [&](int protocol) {
    const auto r = ProbePost(host, *sim.connection,
                             Json({{"msg", "PNCH"}, {"body", {{"type", "hello"}, {"protocol", protocol}}}}).dump());
    return r.empty() ? Json() : Json::parse(r[0], nullptr, false);
  };
  replies = post({{"type", "recording"}, {"armed", true}, {"target", 3}});
  const bool armedAcked =
    replies.size() == 1 && Json::parse(replies[0], nullptr, false).value("type", "") == "ack";
  hello(0);
  sim.in.addEvent(noteOn(20, 67, 0.8f));
  Block(sim);
  sim.in.clear();
  drain(input, transport);
  const bool heldWhileClosed = input.is_null();
  Json ready = hello(1);
  session = ready.value("session", "");
  drain(input, transport);
  Check(armedAcked && heldWhileClosed &&
          ready.value("recording", Json()) == Json({{"armed", true}, {"target", 3}}) && input.is_array() &&
          input.size() == 1 && input[0]["data"][1] == 67,
        "host MIDI: armed, input while the editor is closed waits, and the next editor re-arms then gets it");
  post({{"type", "recording"}, {"armed", false}, {"target", 3}});
  hello(0);
  sim.in.addEvent(noteOn(20, 68, 0.8f));
  Block(sim);
  sim.in.clear();
  drain(input, transport);
  ready = hello(1);
  session = ready.value("session", "");
  drain(input, transport);
  Check(input.is_null() && ready.value("recording", Json()).value("armed", true) == false,
        "host MIDI: not armed, input while the editor is closed is dropped");
  Check(Stuck(sim.events) == 0 && sim.badOffsets == 0 && end.at("forcedNoteOffs") == 0,
        "host MIDI: no note stuck, offsets in block, no forced note-off");
  std::printf("host MIDI: input notes %lld, CCs %lld, ignored %lld; auditions %lld (refused %lld); deduped "
              "%lld, retriggers %lld, orphan note-offs %lld\n",
              static_cast<long long>(end.at("inputNotes")), static_cast<long long>(end.at("inputCCs")),
              static_cast<long long>(end.at("inputIgnored")), static_cast<long long>(end.at("auditionsStarted")),
              static_cast<long long>(end.at("auditionsRefused")), static_cast<long long>(end.at("dedupedNoteOns")),
              static_cast<long long>(end.at("retriggers")), static_cast<long long>(end.at("orphanNoteOffs")));
  StopInstance(sim);
}
