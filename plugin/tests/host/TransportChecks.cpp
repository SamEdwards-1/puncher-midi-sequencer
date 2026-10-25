// HostSmokeTest's host-transport checks (#427), against the built bundle.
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
  for (auto& info : module.getFactory().classInfos())
  {
    if (info.category() != kVstAudioEffectClass) continue;
    sim.component = module.getFactory().createInstance<IComponent>(info.ID());
    break;
  }
  if (!sim.component || sim.component->initialize(&host) != kResultOk)
  {
    Check(false, "transport: create an instance");
    return;
  }
  sim.processor = FUnknownPtr<IAudioProcessor>(sim.component);
  sim.connection = FUnknownPtr<IConnectionPoint>(sim.component);
  sim.component->activateBus(kEvent, kInput, 0, true);
  sim.component->activateBus(kEvent, kOutput, 0, true);
  Check(Setup(sim, 48000., kRealtime), "transport: setupProcessing 48 kHz, active");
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
  const Json patch = {{"type", "patch"}, {"session", ready.value("session", "")}, {"requestId", 1},
                      {"baseRevision", 0},
                      {"patch", {{"name", ""}, {"tempo", 120},
                                 {"voices", {Json::object(), Json::object(), Json::object(), Json::object()}},
                                 {"steps", Json::array({Json::object()})}}},
                      {"engine", engine}};
  replies = ProbePost(host, *sim.connection, Json({{"msg", "PNCH"}, {"body", patch}}).dump());
  Check(replies.size() == 1 && Json::parse(replies[0], nullptr, false).value("type", "") == "ack",
        "transport: the demo patch is acked");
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

  Deactivate(sim);
  sim.data.unprepare();
  sim.connection = nullptr;
  sim.processor = nullptr;
  sim.component->terminate();
}
