// The simulated host HostSmokeTest's transport, host MIDI and host
// parameter checks share (#427, #428, #430): one instance driven through
// process() with a ProcessContext, its MIDI captured on the host's sample
// timeline. Split out of TransportChecks.cpp so ParameterChecks.cpp drives
// the same host; header-only (inline), test code only.
#pragma once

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

namespace hostsim {

using namespace Steinberg;
using namespace Steinberg::Vst;
using Json = nlohmann::ordered_json;

struct Ev
{
  int64 sample;  // on the capture timeline (continuous across stops)
  int type;      // Event::kNoteOnEvent / kNoteOffEvent / kLegacyMIDICCOutEvent
  int channel, data1, data2;
  int bus = 0;  // Event::busIndex; not part of ==, which compares across instances and buses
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

inline bool Setup(Sim& sim, double rate, int32 mode)
{
  ProcessSetup setup{mode, kSample32, sim.block, rate};
  if (sim.processor->setupProcessing(setup) != kResultOk) return false;
  if (sim.component->setActive(true) != kResultOk) return false;
  sim.processor->setProcessing(true);
  sim.ctx.sampleRate = rate;
  return true;
}

inline void Deactivate(Sim& sim)
{
  sim.processor->setProcessing(false);
  sim.component->setActive(false);
}

inline void Block(Sim& sim)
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
    ev.bus = e.busIndex;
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

inline void Blocks(Sim& sim, int n)
{
  for (int i = 0; i < n; i++) Block(sim);
}

inline void SetPlaying(Sim& sim, bool playing)
{
  if (playing) sim.ctx.state |= ProcessContext::kPlaying;
  else sim.ctx.state &= ~ProcessContext::kPlaying;
}

inline void PumpFor(int ms)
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

inline int Stuck(const std::vector<Ev>& events)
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

inline int NoteOns(const std::vector<Ev>& events)
{
  int n = 0;
  for (const Ev& e : events) n += e.type == Event::kNoteOnEvent ? 1 : 0;
  return n;
}

inline std::vector<Ev> Slice(const std::vector<Ev>& events, int64 from, int64 to)
{
  std::vector<Ev> out;
  for (const Ev& e : events)
    if (e.sample >= from && e.sample < to) out.push_back({e.sample - from, e.type, e.channel, e.data1, e.data2});
  return out;
}

/** Leading note-offs at relative sample 0 (a discontinuity's release). */
inline int LeadingOffs(const std::vector<Ev>& slice)
{
  int n = 0;
  for (const Ev& e : slice)
  {
    if (e.sample != 0 || e.type != Event::kNoteOffEvent) break;
    n++;
  }
  return n;
}

inline std::string ReadFile(const char* path)
{
  std::ifstream f(path, std::ios::binary);
  std::stringstream ss;
  ss << f.rdbuf();
  return ss.str();
}

/** The "demo" case's patch document from native-engine-patches-v1.json
 *  (null when unreadable: the patch is then refused, and the check says so). */
inline Json DemoDocument(const char* documentsPath)
{
  if (!documentsPath) return Json();
  const Json documents = Json::parse(ReadFile(documentsPath), nullptr, false);
  if (documents.is_object() && documents.contains("cases"))
    for (const auto& c : documents["cases"])
      if (c.value("name", "") == "demo") return c["patch"];
  return Json();
}

/** A fresh, active instance at 48 kHz, 120 BPM, stopped, with no patch.
 *  `label` prefixes the checks. */
inline bool OpenInstance(VST3::Hosting::Module& module, HostApplication& host, Sim& sim,
                         const char* label)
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
  return true;
}

/**
 * OpenInstance with the editor's first patch (the demo document and the
 * fixture's engine message for it) acked through the probe; `session` is
 * the probe's bridge session.
 */
inline bool StartInstance(VST3::Hosting::Module& module, HostApplication& host, Sim& sim,
                   const std::string& engine, const Json& document, const char* label,
                   std::string* session = nullptr)
{
  char what[160];
  if (!OpenInstance(module, host, sim, label)) return false;

  // the editor's first patch, through the probe: the demo document and its
  // engine message (since #429 every patch passes the browser's file checks
  // and what plays is derived from the document)
  auto replies = ProbePost(host, *sim.connection, R"({"msg":"PNCH","body":{"type":"hello","protocol":1}})");
  const Json ready = replies.empty() ? Json() : Json::parse(replies[0], nullptr, false);
  if (session) *session = ready.value("session", "");
  const Json patch = {{"type", "patch"}, {"session", ready.value("session", "")}, {"requestId", 1},
                      {"baseRevision", 0},
                      {"patch", document}, {"engine", engine}};
  replies = ProbePost(host, *sim.connection, Json({{"msg", "PNCH"}, {"body", patch}}).dump());
  snprintf(what, sizeof(what), "%s: the demo patch is acked", label);
  const bool acked =
    replies.size() == 1 && Json::parse(replies[0], nullptr, false).value("type", "") == "ack";
  Check(acked, what);
  return acked;
}

inline void StopInstance(Sim& sim)
{
  Deactivate(sim);
  sim.data.unprepare();
  sim.connection = nullptr;
  sim.processor = nullptr;
  sim.component->terminate();
}

}  // namespace hostsim
