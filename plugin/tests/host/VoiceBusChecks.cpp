// HostSmokeTest's voice-bus checks (VoiceBuses.h): the per-voice VST3 event
// outputs a host such as FL Studio's Patcher wires apart.
//
// One instance with the demo patch (voice v on MIDI channel v + 1, no key
// shared between voices, as VoiceOutputChecks.cpp relies on), played,
// stopped and played again:
// - with the voice buses left inactive (what Live 11 does), every event is on
//   bus 0: a host that reads the list as one stream never gets a note twice;
// - with them active, bus v + 1 carries exactly bus 0's events on voice v's
//   channel, sample for sample, nothing stuck on any bus, and the host's list
//   stays in sample order across the buses.
#include "HostSim.h"

using namespace Steinberg;
using namespace Steinberg::Vst;
using Json = nlohmann::ordered_json;

using namespace hostsim;

namespace {

constexpr int kVoiceBuses = 4;

std::vector<Ev> OnBus(const std::vector<Ev>& events, int bus)
{
  std::vector<Ev> out;
  for (const Ev& e : events)
    if (e.bus == bus) out.push_back(e);
  return out;
}

std::vector<Ev> OnChannel(const std::vector<Ev>& events, int channel)
{
  std::vector<Ev> out;
  for (const Ev& e : events)
    if (e.channel == channel) out.push_back(e);
  return out;
}

void PlayStopPlay(Sim& sim)
{
  SetPlaying(sim, true);
  Blocks(sim, 400);  // about 4 s at 48 kHz: several bars of the demo
  SetPlaying(sim, false);
  Blocks(sim, 8);
  sim.ctx.projectTimeMusic = 0.;
  SetPlaying(sim, true);
  Blocks(sim, 200);
  SetPlaying(sim, false);
  Blocks(sim, 8);
}

}  // namespace

void RunVoiceBusChecks(VST3::Hosting::Module& module, HostApplication& host, const char* fixturePath,
                       const char* documentsPath)
{
  std::printf("--- voice buses ---\n");
  const Json fixture = Json::parse(ReadFile(fixturePath), nullptr, false);
  if (!fixture.is_object() || !fixture.contains("cases"))
  {
    Check(false, "voice buses: engine fixture read");
    return;
  }
  const std::string engine = fixture["cases"][0].value("message", "");
  const Json document = DemoDocument(documentsPath);
  char what[200];

  // --- inactive (Live 11): nothing but bus 0 ---------------------------------
  {
    Sim sim;
    if (!StartInstance(module, host, sim, engine, document, "voice buses: inactive")) return;
    const int32 outputs = sim.component->getBusCount(kEvent, kOutput);
    Check(outputs == 1 + kVoiceBuses, "voice buses: the combined event output and one per voice");
    for (int32 i = 1; i < outputs; i++)
    {
      BusInfo info{};
      sim.component->getBusInfo(kEvent, kOutput, i, info);
      char16 expected[] = {'V', 'o', 'i', 'c', 'e', ' ', static_cast<char16>('0' + i), 0};
      snprintf(what, sizeof(what), "voice buses: output %d is named Voice %d, 16 channels", i, i);
      Check(std::memcmp(info.name, expected, sizeof(expected)) == 0 && info.channelCount == 16, what);
    }
    PlayStopPlay(sim);
    Check(NoteOns(sim.events) > 0, "voice buses: the demo plays");
    Check(OnBus(sim.events, 0).size() == sim.events.size(),
          "voice buses: left inactive, every event is on the combined output (no note twice)");
    StopInstance(sim);
  }

  // --- active (FL Studio's Patcher) -----------------------------------------
  {
    Sim sim;
    if (!StartInstance(module, host, sim, engine, document, "voice buses: active")) return;
    Deactivate(sim);  // a host activates buses while the component is inactive
    for (int32 i = 1; i <= kVoiceBuses; i++) sim.component->activateBus(kEvent, kOutput, i, true);
    Check(Setup(sim, 48000., kRealtime), "voice buses: active again with the voice outputs on");
    PlayStopPlay(sim);
    const std::vector<Ev> combined = OnBus(sim.events, 0);
    int voicesHeard = 0;
    for (int v = 0; v < kVoiceBuses; v++)
    {
      const std::vector<Ev> bus = OnBus(sim.events, v + 1);
      const std::vector<Ev> channel = OnChannel(combined, v);
      voicesHeard += NoteOns(bus) > 0 ? 1 : 0;
      snprintf(what, sizeof(what),
               "voice buses: output Voice %d is the combined output's channel %d, sample for sample "
               "(%zu events, %d note-ons)",
               v + 1, v + 1, bus.size(), NoteOns(bus));
      Check(bus == channel, what);
      snprintf(what, sizeof(what), "voice buses: nothing stuck on Voice %d", v + 1);
      Check(Stuck(bus) == 0, what);
    }
    Check(voicesHeard >= 2, "voice buses: at least two voices of the demo play on their outputs");
    bool ordered = true;
    for (size_t i = 1; i < sim.events.size(); i++) ordered = ordered && sim.events[i - 1].sample <= sim.events[i].sample;
    Check(ordered && sim.badOffsets == 0, "voice buses: the host's list stays in sample order across the outputs");

    // an output the host turns off again is sent nothing more
    Deactivate(sim);
    sim.component->activateBus(kEvent, kOutput, 1, false);
    Check(Setup(sim, 48000., kRealtime), "voice buses: active again with Voice 1 off");
    sim.events.clear();
    sim.ctx.projectTimeMusic = 0.;
    PlayStopPlay(sim);
    Check(OnBus(sim.events, 1).empty() && NoteOns(OnBus(sim.events, 0)) > 0,
          "voice buses: an output turned off again is sent nothing");
    StopInstance(sim);
  }
}
