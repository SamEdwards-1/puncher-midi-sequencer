// HostSmokeTest's voice-output checks (#464): one main instance with the
// demo patch, two instances linked to it as voice outputs (voices 1 and 3),
// and a second main that mutes those voices, all driven by one simulated
// host with the same ProcessContext, block by block. Twice: once with the
// voice outputs processed before the main in every block, once after (a
// host promises no order between tracks, VoiceLinks.h).
//
// The checks: each voice output's MIDI is exactly the main's on that
// voice's channel (the demo patch gives voice v channel v + 1), sample for
// sample, across play, stop, play again, a seek and a stop; nothing stuck;
// the second main's mutes reach no voice output (mains don't cross); a
// main no longer processed (a DAW keeps a deleted device for undo) lets go
// of its outputs, which then say it is stopped; and once it is destroyed,
// they say it is missing. A third instance turned into a voice output while
// the host plays stays silent until the next restart (here a seek), then
// plays the main's notes: starting at the beat it joined on would play
// others.
#include "HostSim.h"

using namespace Steinberg;
using namespace Steinberg::Vst;
using Json = nlohmann::ordered_json;

using namespace hostsim;

namespace {

constexpr int kVoices[2] = {0, 2};

/** One editor message through the probe after hello; the first reply's type
 *  (an ack, before anything it caused). */
std::string Post(HostApplication& host, Sim& sim, const std::string& session, int requestId,
                 Json body)
{
  body["session"] = session;
  body["requestId"] = requestId;
  const auto replies = ProbePost(host, *sim.connection, Json({{"msg", "PNCH"}, {"body", body}}).dump());
  return replies.empty() ? std::string() : Json::parse(replies[0], nullptr, false).value("type", "");
}

std::string Hello(HostApplication& host, Sim& sim)
{
  const auto replies = ProbePost(host, *sim.connection, R"({"msg":"PNCH","body":{"type":"hello","protocol":1}})");
  return replies.empty() ? std::string() : Json::parse(replies[0], nullptr, false).value("session", "");
}

struct Rig
{
  Sim main, other;
  Sim outs[2];
  Sim late;  // a main until it becomes a voice output mid-play
  bool haveMain = true;
};

template <typename F>
void All(Rig& rig, F each)
{
  if (rig.haveMain) each(rig.main);
  each(rig.other);
  for (Sim& out : rig.outs) each(out);
  each(rig.late);
}

/** `n` blocks of every instance; the voice outputs before or after the mains. */
void Step(Rig& rig, bool outputsFirst, int n)
{
  for (int i = 0; i < n; i++)
  {
    if (outputsFirst)
    {
      for (Sim& out : rig.outs) Block(out);
      Block(rig.late);
    }
    if (rig.haveMain) Block(rig.main);
    Block(rig.other);
    if (!outputsFirst)
    {
      for (Sim& out : rig.outs) Block(out);
      Block(rig.late);
    }
  }
}

std::vector<Ev> OnChannel(const std::vector<Ev>& events, int channel)
{
  std::vector<Ev> out;
  for (const Ev& e : events)
    if (e.channel == channel) out.push_back(e);
  return out;
}

void RunOrder(VST3::Hosting::Module& module, HostApplication& host, const std::string& engine,
              const Json& document, bool outputsFirst)
{
  const char* order = outputsFirst ? "outputs first" : "main first";
  char what[200];
  Rig rig;
  if (!StartInstance(module, host, rig.main, engine, document, "voice outputs: main")) return;
  std::string otherSession;
  if (!StartInstance(module, host, rig.other, engine, document, "voice outputs: other main",
                     &otherSession))
    return;
  const int64 number = ProbeStatus(host, *rig.main.connection)["instanceNumber"];
  snprintf(what, sizeof(what), "voice outputs (%s): the main reports its instance number", order);
  Check(number >= 1, what);
  // the other main plays the same patch with voices 1 and 3 muted: were a
  // voice output to follow it, those voices would fall silent
  Check(Post(host, rig.other, otherSession, 2,
             {{"type", "listening"}, {"solo", nullptr}, {"muted", {0, 2}}}) == "ack",
        "voice outputs: the other main mutes voices 1 and 3");

  for (int i = 0; i < 2; i++)
  {
    if (!OpenInstance(module, host, rig.outs[i], "voice outputs: output")) return;
    const std::string session = Hello(host, rig.outs[i]);
    snprintf(what, sizeof(what), "voice outputs (%s): voice %d's output links to the main", order,
             kVoices[i] + 1);
    Check(Post(host, rig.outs[i], session, 1,
               {{"type", "voiceOutput"}, {"role", "voiceOutput"}, {"main", number},
                {"voice", kVoices[i]}}) == "ack",
          what);
  }

  if (!OpenInstance(module, host, rig.late, "voice outputs: late output")) return;
  const std::string lateSession = Hello(host, rig.late);

  Step(rig, outputsFirst, 2);  // stopped: engines adopted, nothing plays
  snprintf(what, sizeof(what), "voice outputs (%s): the main lists voices 1 and 3 as linked", order);
  Check(ProbeStatus(host, *rig.main.connection)["linkedVoices"] == 0b0101, what);
  snprintf(what, sizeof(what), "voice outputs (%s): stopped, an output says its main is stopped", order);
  Check(ProbeStatus(host, *rig.outs[0].connection)["linkState"] == 2, what);

  const int beats4 = 188;  // 4 beats at 120 BPM in 512-sample blocks
  All(rig, [](Sim& s) {
    SetPlaying(s, true);
    s.ctx.projectTimeMusic = 0.;
  });
  Step(rig, outputsFirst, beats4);
  snprintf(what, sizeof(what), "voice outputs (%s): playing, an output says it is linked", order);
  Check(ProbeStatus(host, *rig.outs[1].connection)["linkState"] == 0, what);
  All(rig, [](Sim& s) { SetPlaying(s, false); });
  Step(rig, outputsFirst, 1);
  All(rig, [](Sim& s) {
    SetPlaying(s, true);
    s.ctx.projectTimeMusic = 0.;
  });
  Step(rig, outputsFirst, 100);
  // voice 1 again, from an instance that becomes a voice output mid-run
  snprintf(what, sizeof(what), "voice outputs (%s): an instance becomes voice 1's output while playing",
           order);
  Check(Post(host, rig.late, lateSession, 1,
             {{"type", "voiceOutput"}, {"role", "voiceOutput"}, {"main", number}, {"voice", 0}}) == "ack",
        what);
  const int64 linkedAt = rig.late.timeline;
  Step(rig, outputsFirst, beats4 - 100);
  const int64 seekAt = rig.main.timeline;
  All(rig, [](Sim& s) { s.ctx.projectTimeMusic = 16.; });  // a seek while playing
  Step(rig, outputsFirst, 40);
  {
    std::vector<Ev> before, after, expected;
    for (const Ev& e : rig.late.events)
      if (e.type == Event::kNoteOnEvent && e.sample >= linkedAt) (e.sample < seekAt ? before : after).push_back(e);
    for (const Ev& e : OnChannel(rig.main.events, 0))
      if (e.type == Event::kNoteOnEvent && e.sample >= seekAt) expected.push_back(e);
    std::printf("voice outputs (%s): joined mid-run: %zu note-ons before the seek, %zu after (main %zu)\n",
                order, before.size(), after.size(), expected.size());
    snprintf(what, sizeof(what),
             "voice outputs (%s): joined mid-run: silent until the seek, then the main's notes", order);
    Check(before.empty() && !expected.empty() && after == expected, what);
  }
  All(rig, [](Sim& s) { SetPlaying(s, false); });
  Step(rig, outputsFirst, 1);

  for (int i = 0; i < 2; i++)
  {
    const int voice = kVoices[i];
    const std::vector<Ev> expected = OnChannel(rig.main.events, voice);
    const std::vector<Ev>& got = rig.outs[i].events;
    std::printf("voice outputs (%s): voice %d: main %d note-ons on channel %d, output %d\n", order,
                voice + 1, NoteOns(expected), voice + 1, NoteOns(got));
    snprintf(what, sizeof(what),
             "voice outputs (%s): voice %d's output is the main's channel %d, sample for sample",
             order, voice + 1, voice + 1);
    Check(NoteOns(expected) >= 4 && got == expected, what);
    if (got != expected)
    {
      // the first difference, to say how far off it is
      size_t k = 0;
      while (k < got.size() && k < expected.size() && got[k] == expected[k]) k++;
      if (k < got.size() || k < expected.size())
        std::printf("  first difference at #%zu: output %lld type %d key %d, main %lld type %d key %d\n", k,
                    k < got.size() ? static_cast<long long>(got[k].sample) : -1LL,
                    k < got.size() ? got[k].type : -1, k < got.size() ? got[k].data1 : -1,
                    k < expected.size() ? static_cast<long long>(expected[k].sample) : -1LL,
                    k < expected.size() ? expected[k].type : -1,
                    k < expected.size() ? expected[k].data1 : -1);
    }
    snprintf(what, sizeof(what), "voice outputs (%s): voice %d's output leaves nothing stuck", order,
             voice + 1);
    Check(Stuck(got) == 0 && rig.outs[i].badOffsets == 0, what);
  }

  // the main no longer processed mid-note (deleted, kept for undo): each
  // output lets go of what it holds once the heartbeat stops
  All(rig, [](Sim& s) {
    SetPlaying(s, true);
    s.ctx.projectTimeMusic = 0.;
  });
  Step(rig, outputsFirst, 50);
  const int64 holding = ProbeStatus(host, *rig.outs[0].connection)["sounding"] +
                        ProbeStatus(host, *rig.outs[1].connection)["sounding"];
  rig.haveMain = false;  // no more process calls
  Step(rig, outputsFirst, 70);
  std::printf("voice outputs (%s): %lld notes held when the main stopped being processed\n", order,
              static_cast<long long>(holding));
  snprintf(what, sizeof(what),
           "voice outputs (%s): main no longer processed: the outputs hold nothing after", order);
  Check(holding > 0 && Stuck(rig.outs[0].events) == 0 && Stuck(rig.outs[1].events) == 0 &&
          ProbeStatus(host, *rig.outs[0].connection)["sounding"] == 0,
        what);
  snprintf(what, sizeof(what), "voice outputs (%s): main no longer processed: an output says it is stopped",
           order);
  Check(ProbeStatus(host, *rig.outs[0].connection)["linkState"] == 2, what);
  // destroyed: the number has no main
  StopInstance(rig.main);
  rig.main.component = nullptr;
  Step(rig, outputsFirst, 1);
  snprintf(what, sizeof(what), "voice outputs (%s): main destroyed: an output says its main is missing",
           order);
  Check(ProbeStatus(host, *rig.outs[0].connection)["linkState"] == 1, what);

  StopInstance(rig.other);
  for (Sim& out : rig.outs) StopInstance(out);
  StopInstance(rig.late);
}

}  // namespace

void RunVoiceOutputChecks(VST3::Hosting::Module& module, HostApplication& host, const char* fixturePath,
                          const char* documentsPath)
{
  std::printf("--- voice outputs (#464) ---\n");
  const Json fixture = Json::parse(ReadFile(fixturePath), nullptr, false);
  if (!fixture.is_object() || !fixture.contains("cases"))
  {
    Check(false, "voice outputs: engine fixture read");
    return;
  }
  const std::string engine = fixture["cases"][0].value("message", "");
  const Json document = DemoDocument(documentsPath);
  RunOrder(module, host, engine, document, true);
  RunOrder(module, host, engine, document, false);
}

// Port test (branch vst3/port-test): does Live list five MIDI output ports?
// Bus 0 stays the combined stream; buses 1-4 repeat one voice each, once the
// host activates them. The demo patch gives voice v channel v + 1, so a voice's
// bus must equal bus 0's events on that channel, sample for sample.
void RunEventBusChecks(VST3::Hosting::Module& module, HostApplication& host, const char* fixturePath,
                       const char* documentsPath)
{
  std::printf("--- event output buses (port test) ---\n");
  const Json fixture = Json::parse(ReadFile(fixturePath), nullptr, false);
  if (!fixture.is_object() || !fixture.contains("cases"))
  {
    Check(false, "event buses: engine fixture read");
    return;
  }
  Sim sim;
  if (!StartInstance(module, host, sim, fixture["cases"][0].value("message", ""),
                     DemoDocument(documentsPath), "event buses"))
    return;
  const char* const names[5] = {"Puncher All", "Puncher Voice 1", "Puncher Voice 2",
                                "Puncher Voice 3", "Puncher Voice 4"};
  Check(sim.component->getBusCount(kEvent, kOutput) == 5, "event buses: five event outputs");
  for (int32 i = 0; i < 5; i++)
  {
    BusInfo info{};
    sim.component->getBusInfo(kEvent, kOutput, i, info);
    char name[128] = {};
    for (int c = 0; c < 127 && info.name[c]; c++) name[c] = static_cast<char>(info.name[c]);
    char what[160];
    snprintf(what, sizeof(what), "event buses: bus %d is named \"%s\" (got \"%s\")", i, names[i], name);
    Check(std::string(name) == names[i], what);
  }

  // not yet activated: bus 0 alone, as every other check in this test relies on
  SetPlaying(sim, true);
  Blocks(sim, 100);
  int stray = 0;
  for (const Ev& e : sim.events) stray += e.bus != 0 ? 1 : 0;
  Check(NoteOns(sim.events) > 0 && stray == 0, "event buses: nothing on a bus the host hasn't activated");

  for (int32 i = 1; i < 5; i++) sim.component->activateBus(kEvent, kOutput, i, true);
  const int64 from = sim.timeline;
  Blocks(sim, 800);
  SetPlaying(sim, false);
  Blocks(sim, 2);
  std::vector<Ev> byBus[5];
  for (const Ev& e : sim.events)
    if (e.sample >= from && e.bus >= 0 && e.bus < 5) byBus[e.bus].push_back(e);
  int playingVoices = 0;
  for (int voice = 0; voice < 4; voice++)
  {
    const std::vector<Ev> expected = OnChannel(byBus[0], voice);
    const std::vector<Ev>& got = byBus[voice + 1];
    std::printf("event buses: voice %d: %zu events on its bus, %zu on its channel of bus 0\n", voice + 1,
                got.size(), expected.size());
    char what[160];
    snprintf(what, sizeof(what), "event buses: voice %d's bus is bus 0's channel %d, sample for sample",
             voice + 1, voice + 1);
    Check(got == expected, what);
    if (NoteOns(expected) >= 4) playingVoices++;
  }
  Check(playingVoices >= 3, "event buses: the demo patch played at least three voices");
  StopInstance(sim);
}
