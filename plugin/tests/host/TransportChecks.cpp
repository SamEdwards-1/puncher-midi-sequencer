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
#include "HostSim.h"

#include "pluginterfaces/vst/ivsteditcontroller.h"  // IMidiMapping

using namespace Steinberg;
using namespace Steinberg::Vst;
using Json = nlohmann::ordered_json;

using namespace hostsim;

void RunTransportChecks(VST3::Hosting::Module& module, HostApplication& host, const char* fixturePath,
                        const char* documentsPath)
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
  if (!StartInstance(module, host, sim, engine, DemoDocument(documentsPath), "transport")) return;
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

  // --- the snapshot the editor draws the host's position from (#458) ---------------
  const auto snapshot = [&] {
    Json transport;
    for (const auto& line : ProbeDrain(host, *sim.connection))
    {
      const Json m = Json::parse(line, nullptr, false);
      if (m.value("type", "") == "transport") transport = m;
    }
    return transport;
  };
  {
    const Json t = snapshot();
    const double beat = t.value("beat", -1.);
    Check(t.value("playing", false) && beat > 3. && beat < 4.5,
          "transport: the snapshot's beat is the host's PPQ");
    Check(t.value("age", -1.) >= 0. && t.value("age", -1.) < 5000.,
          "transport: the snapshot says how long ago that PPQ was read");
    // the step may begin inside the block the position was read at, a block
    // (0.02 beat here) past it: the editor clamps that to the step's start
    const double stepBeat = t["stepBeat"].is_number() ? t["stepBeat"].get<double>() : -1e9;
    std::printf("transport: snapshot beat %.4f, step beat %.4f, age %.1f ms\n", beat, stepBeat,
                t.value("age", -1.));
    Check(stepBeat <= beat + 0.05 && stepBeat > beat - 4.,
          "transport: the snapshot says where the engine's step began");
    Check(t["cycle"].is_null(), "transport: no loop reported, none in the snapshot");
  }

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
  SetPlaying(sim, true);
  sim.ctx.projectTimeMusic = 0.;
  const int64 play2 = sim.timeline;
  Blocks(sim, beats4);
  const std::vector<Ev> second = Slice(sim.events, play2, sim.timeline);
  Check(second == first, "transport: play again from the same beat: identical MIDI (seeded restart)");

  // --- seek while playing ----------------------------------------------------------
  const int64 beforeSeek = ProbeStatus(host, *sim.connection)["sounding"];
  sim.ctx.projectTimeMusic = 16.;
  const int64 seekAt = sim.timeline;
  Blocks(sim, 40);
  const auto seekSlice = Slice(sim.events, seekAt, sim.timeline);
  Check(beforeSeek > 0 && LeadingOffs(seekSlice) == static_cast<int>(beforeSeek),
        "transport: a seek sends the note-offs first, at the jump's sample");
  Check(ProbeStatus(host, *sim.connection)["seeks"] == 1, "transport: probe counts one seek");

  // --- loop brace 16..18 (cycle reported): wraps inside blocks ---------------------
  sim.cycleOn = true;
  sim.ctx.state |= ProcessContext::kCycleActive | ProcessContext::kCycleValid;
  sim.ctx.cycleStartMusic = 16.;
  sim.ctx.cycleEndMusic = 18.;
  for (int pass = 0; pass < 3; pass++)
  {
    Blocks(sim, 94);  // 2 beats = 48,000 samples ~ 94 blocks
  }
  const auto status = ProbeStatus(host, *sim.connection);
  std::printf("transport: loop wraps %lld, loop jumps %lld, seeks %lld\n",
              static_cast<long long>(status.at("loopWraps")), static_cast<long long>(status.at("loopJumps")),
              static_cast<long long>(status.at("seeks")));
  Check(status.at("loopWraps") >= 2 && status.at("seeks") == 1,
        "transport: the loop brace wraps inside blocks, never taken for a seek");
  {
    const Json t = snapshot();
    Check(t["cycle"].is_object() && t["cycle"].value("start", 0.) == 16. && t["cycle"].value("end", 0.) == 18.,
          "transport: the snapshot carries the host's loop for the editor to wrap its clock at (#458)");
  }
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
// Input from the plug-in's own track (a note event, and a CC: none reaches
// this build from a DAW, as IMidiMapping assigns none, so the CC is pushed on
// the wrapper's parameter) reaches the editor's side stamped and is never echoed;
// panic sends note-offs then All Notes Off per used channel; an audition
// plays while stopped with exact note ownership, ends at its length and at
// stopPreview, and is refused while playing; input while the editor is
// closed waits for the next editor only while armed. Recording itself (MIDIRecorder
// in the editor) is app/src/plugin/pluginStore.test.ts.

void RunHostMidiChecks(VST3::Hosting::Module& module, HostApplication& host, const char* fixturePath,
                       const char* documentsPath)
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
  if (!StartInstance(module, host, sim, fixture["cases"][0].value("message", ""),
                     DemoDocument(documentsPath), "host MIDI", &session))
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

  // --- CC input: what a DAW can send at all ----------------------------------
  // A DAW turns a track's CC into input only through the parameter that
  // IMidiMapping assigns it. CMakeLists.txt sets VST3_NUM_CC_CHANS=16
  // (#570), so iPlug2 assigns every CC on every channel (README "Host MIDI").
  // This expectation changes with that define; the check stops a pushed
  // wrapper parameter (below) passing for DAW CC input.
  constexpr bool kDawCcInput = true;  // VST3_NUM_CC_CHANS 16 (#570)
  FUnknownPtr<IMidiMapping> mapping(sim.component);
  ParamID ccTag = 0;
  const bool mapped = mapping && mapping->getMidiControllerAssignment(0, 0, 74, ccTag) == kResultTrue;
  ParamID ch16Tag = 0;
  const bool mapped16 = mapping && mapping->getMidiControllerAssignment(0, 15, 1, ch16Tag) == kResultTrue &&
                        ch16Tag == 65538 + 15 * 130 + 1;
  Check(mapped == kDawCcInput && mapped16 == kDawCcInput,
        kDawCcInput ? "host MIDI: IMidiMapping assigns CC 74 on channel 1 and CC 1 on channel 16 (DAW CC input)"
                    : "host MIDI: IMidiMapping assigns no CC (VST3_NUM_CC_CHANS 0): a DAW "
                      "sends this build no CC input");

  // --- input while stopped: a CC and a note, in sample order -----------------
  Event first = noteOn(100, 64, 100.f / 127.f);
  sim.in.addEvent(first);
  ParameterChanges params(4);
  int32 index = 0;
  // the CC's parameter: IMidiMapping's when it assigns one, else the
  // wrapper's own (kMIDICCParamStartIdx 65538 + channel 0 * 130 + CC 74,
  // IPlugVST3.cpp), which no DAW sends while it assigns none
  if (!mapped) ccTag = 65538 + 74;
  if (IParamValueQueue* queue = params.addParameterData(ccTag, index))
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
  Check(stoppedOk, mapped ? "host MIDI: stopped, a CC and a note reach the editor in sample order, on no step"
                          : "host MIDI: stopped, a CC pushed on the wrapper's CC parameter (no DAW path) and a "
                            "note reach the editor in sample order, on no step");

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

  // --- armed (#472): recording works the same whether the host plays -------
  // Stopped, input reaches the editor on no step (the recorder's target).
  // Playing, the sequence sits it out: nothing sent, input still on no step,
  // the snapshot not playing. Disarmed while playing, it joins, and stopping
  // leaves nothing hanging.
  post({{"type", "recording"}, {"armed", true}, {"target", 1}});
  sim.in.addEvent(noteOn(30, 66, 0.8f));
  Block(sim);
  sim.in.clear();
  drain(input, transport);
  Check(input.is_array() && input.size() == 1 && input[0]["data"][1] == 66 && input[0]["step"].is_null(),
        "record armed: stopped, input reaches the editor on no step");
  SetPlaying(sim, true);
  sim.ctx.projectTimeMusic = 0.;
  const int64 armedAt = sim.timeline;
  Blocks(sim, 40);
  sim.in.addEvent(noteOn(10, 67, 0.8f));
  Block(sim);
  sim.in.clear();
  drain(input, transport);
  Check(Slice(sim.events, armedAt, sim.timeline).empty(), "record armed: the host plays, the sequence sends nothing");
  Check(input.is_array() && input.size() == 1 && input[0]["step"].is_null() &&
          (transport.is_null() || !transport.value("playing", true)),
        "record armed: the host plays, input is on no step and the editor sees no playhead");
  post({{"type", "recording"}, {"armed", false}, {"target", 1}});
  const int64 disarmAt = sim.timeline;
  Blocks(sim, 40);
  Check(NoteOns(Slice(sim.events, disarmAt, sim.timeline)) > 0,
        "record armed: disarming while the host plays joins at the host's position");
  SetPlaying(sim, false);
  Block(sim);
  const auto armedEnd = ProbeStatus(host, *sim.connection);
  Check(Stuck(sim.events) == 0 && ProbeStatus(host, *sim.connection)["sounding"] == 0,
        "record armed: no note left hanging after the take");
  Check(armedEnd.at("inputNotesStopped") >= 1 && armedEnd.at("inputNotesPlaying") >= 1,
        "record armed: the report splits input notes by transport state");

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

// === Own play (#473) ========================================================
// With the host stopped, the editor's Play runs the sequence on native's own
// clock at the host's tempo: the same notes on the same samples (relative to
// the start) as the host playing from beat 0. Stop sends one note-off per
// sounding note at offset 0. The host starting mid-play takes over (note-offs
// first, then the host's run from its position, nothing doubled or hanging),
// and the host stopping doesn't bring own play back. Armed, Play is refused.

namespace {

/** A note-on for a (channel, key) already sounding: a doubled note. */
int Doubled(const std::vector<Ev>& events)
{
  std::map<std::pair<int, int>, int> on;
  int doubled = 0;
  for (const auto& e : events)
  {
    const auto key = std::make_pair(e.channel, e.data1);
    if (e.type == Event::kNoteOnEvent && on[key]++ > 0) doubled++;
    else if (e.type == Event::kNoteOffEvent && on[key] > 0) on[key]--;
  }
  return doubled;
}

}  // namespace

void RunOwnPlayChecks(VST3::Hosting::Module& module, HostApplication& host, const char* fixturePath,
                      const char* documentsPath)
{
  std::printf("--- own play (#473) ---\n");
  const Json fixture = Json::parse(ReadFile(fixturePath), nullptr, false);
  if (!fixture.is_object() || !fixture.contains("cases"))
  {
    Check(false, "own play: engine fixture read");
    return;
  }
  Sim sim;
  std::string session;
  if (!StartInstance(module, host, sim, fixture["cases"][0].value("message", ""),
                     DemoDocument(documentsPath), "own play", &session))
    return;
  int request = 2;
  const auto post = [&](Json body) {
    body["session"] = session;
    body["requestId"] = request++;
    const auto replies = ProbePost(host, *sim.connection, Json({{"msg", "PNCH"}, {"body", body}}).dump());
    return replies.empty() ? Json() : Json::parse(replies[0], nullptr, false);
  };
  const auto snapshot = [&] {
    Json transport;
    for (const auto& line : ProbeDrain(host, *sim.connection))
    {
      const Json m = Json::parse(line, nullptr, false);
      if (m.value("type", "") == "transport") transport = m;
    }
    return transport;
  };
  Blocks(sim, 2);
  const int beats4 = 188;  // 4 beats at 120 BPM, 48 kHz, 512-sample blocks

  // the reference: the host playing from beat 0
  SetPlaying(sim, true);
  sim.ctx.projectTimeMusic = 0.;
  const int64 hostAt = sim.timeline;
  Blocks(sim, beats4);
  const auto byHost = Slice(sim.events, hostAt, sim.timeline);
  SetPlaying(sim, false);
  Block(sim);
  const double stoppedAt = sim.ctx.projectTimeMusic;

  // --- Play with the host stopped: the host's notes, on the same samples --------
  Check(post({{"type", "transport"}, {"command", "play"}, {"from", nullptr}}).value("type", "") == "ack",
        "own play: Play is acked while the host is stopped");
  const int64 ownAt = sim.timeline;
  Blocks(sim, beats4);
  const auto byOwn = Slice(sim.events, ownAt, sim.timeline);
  std::printf("own play: %d note-ons in 4 beats (the host's run: %d)\n", NoteOns(byOwn), NoteOns(byHost));
  Check(NoteOns(byOwn) >= 4 && byOwn == byHost,
        "own play: the sequence's events at the host's samples for the host's tempo");
  Check(sim.ctx.projectTimeMusic == stoppedAt, "own play: the host's position never moved");
  {
    const Json t = snapshot();
    Check(t.value("playing", false) && !t.value("host", true) && t.value("beat", -1.) > 3. &&
            t.value("beat", -1.) < 4.5 && t.value("tempo", 0.) == 120.,
          "own play: the snapshot plays, not the host, at own play's beat and tempo");
  }

  // --- Stop: one note-off per sounding note, at offset 0 -------------------------
  const int64 sounding = ProbeStatus(host, *sim.connection)["sounding"];
  post({{"type", "transport"}, {"command", "stop"}, {"from", nullptr}});
  const int64 stopAt = sim.timeline;
  Blocks(sim, 20);
  const auto stopSlice = Slice(sim.events, stopAt, sim.timeline);
  Check(LeadingOffs(stopSlice) == static_cast<int>(sounding) &&
          stopSlice.size() == static_cast<size_t>(sounding),
        "own play: Stop sends one note-off per sounding note, at offset 0, then nothing");
  Check(ProbeStatus(host, *sim.connection)["sounding"] == 0, "own play: nothing sounding after Stop");

  // --- the host starts mid-play: it takes over --------------------------------------
  post({{"type", "transport"}, {"command", "play"}, {"from", nullptr}});
  Blocks(sim, 45);  // ~1 beat in
  const int64 held = ProbeStatus(host, *sim.connection)["sounding"];
  SetPlaying(sim, true);
  sim.ctx.projectTimeMusic = 8.;
  const int64 takeAt = sim.timeline;
  Blocks(sim, 60);
  const auto takeSlice = Slice(sim.events, takeAt, sim.timeline);
  const auto status = ProbeStatus(host, *sim.connection);
  Check(held > 0 && LeadingOffs(takeSlice) == static_cast<int>(held) && NoteOns(takeSlice) > 0,
        "own play: the host starting sends own play's note-offs first, then plays the host's run");
  Check(status.at("ownTakeovers") == 1 && status.at("ownPlaying") == 0,
        "own play: the host's start ends own play (counted)");
  Check(snapshot().value("host", false), "own play: the snapshot says the host plays");
  SetPlaying(sim, false);
  const int64 hostStopAt = sim.timeline;
  Blocks(sim, 40);
  const auto afterStop = Slice(sim.events, hostStopAt, sim.timeline);
  Check(NoteOns(afterStop) == 0, "own play: the host stopping doesn't restart own play");

  // --- armed (#472): Play is off ----------------------------------------------------
  post({{"type", "recording"}, {"armed", true}, {"target", 0}});
  Check(post({{"type", "transport"}, {"command", "play"}, {"from", nullptr}}).value("type", "") == "error",
        "own play: Play is refused while record is armed");
  const int64 armedAt = sim.timeline;
  Blocks(sim, 20);
  Check(Slice(sim.events, armedAt, sim.timeline).empty(), "own play: armed, nothing plays");
  post({{"type", "recording"}, {"armed", false}, {"target", 0}});

  Check(Stuck(sim.events) == 0 && Doubled(sim.events) == 0,
        "own play: no note hanging or doubled over the whole run");
  const auto end = ProbeStatus(host, *sim.connection);
  Check(end.at("forcedNoteOffs") == 0 && end.at("engineErrors") == 0 && end.at("restartsUnseeded") == 0,
        "own play: no forced note-off, engine error or unseeded restart");
  StopInstance(sim);
}
