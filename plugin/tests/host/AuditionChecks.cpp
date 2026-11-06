// HostSmokeTest's audition sound checks (#466, plugin/AuditionSound.h): the
// editor's rendered PCM, written into the probe's stand-in for the WebView2
// shared buffer and announced by `auditionAudio` messages exactly as the
// page sends them, must come out of the stereo output sample for sample from
// the block after its first chunk, with silence before and after; and every
// cut (stopPreview, another audition, the host starting, panic, processing
// resuming after a gap) must fade the sound out over a few ms and leave
// silence, never stop it dead.
#include "HostSim.h"

#include <algorithm>
#include <functional>

namespace {

using namespace hostsim;

constexpr int kSlotFrames = 16384;  // AuditionSound.h kAuditionSlotFrames
constexpr int kFadeFrames = 144;    // kFadeSeconds (3 ms) at 48 kHz

/** The output a block of `sim` wrote: left and right, appended. */
struct Out
{
  std::vector<float> left, right;
  bool AllZero(size_t from = 0) const
  {
    for (size_t i = from; i < left.size(); i++)
      if (left[i] != 0.f || right[i] != 0.f) return false;
    return true;
  }
};

void Capture(Sim& sim, Out& out, int blocks)
{
  for (int b = 0; b < blocks; b++)
  {
    // stale non-zero data, so an output the plug-in leaves untouched fails
    for (int32 c = 0; c < sim.data.outputs[0].numChannels; c++)
      std::fill_n(sim.data.outputs[0].channelBuffers32[c], sim.block, 1.f);
    Block(sim);
    out.left.insert(out.left.end(), sim.data.outputs[0].channelBuffers32[0],
                    sim.data.outputs[0].channelBuffers32[0] + sim.block);
    out.right.insert(out.right.end(), sim.data.outputs[0].channelBuffers32[1],
                     sim.data.outputs[0].channelBuffers32[1] + sim.block);
  }
}

/** A clip `frames` long: something no two samples share, left unlike right. */
std::vector<float> Clip(int frames, float level)
{
  std::vector<float> pcm(static_cast<size_t>(frames) * 2);
  for (int i = 0; i < frames; i++)
  {
    pcm[2 * i] = level * static_cast<float>(std::sin(i * 0.013));
    pcm[2 * i + 1] = level * static_cast<float>(std::cos(i * 0.007)) * 0.5f;
  }
  return pcm;
}

/** The fade after a cut at `at` in `out`: falling from where it was to
 *  silence within kFadeFrames + a block, never a jump to 0 from a loud sample. */
bool FadesOut(const Out& out, size_t at, float level)
{
  float last = 2.f;
  for (size_t i = at; i < at + kFadeFrames && i < out.left.size(); i++)
  {
    const float magnitude = std::max(std::abs(out.left[i]), std::abs(out.right[i]));
    if (magnitude > level + 1e-6f) return false;
    // linear from near full: a step to silence here would be the click
    if (i == at && magnitude < level * 0.9f) return false;
    if (magnitude > last + 1e-6f) return false;
    last = magnitude;
  }
  return out.AllZero(at + kFadeFrames);
}

}  // namespace

void RunAuditionChecks(VST3::Hosting::Module& module, HostApplication& host, const char* fixture,
                       const char* documents)
{
  const Json demo = DemoDocument(documents);
  // the engine message for the demo patch (as VoiceOutputChecks.cpp reads it)
  const Json events = Json::parse(ReadFile(fixture), nullptr, false);
  const std::string engine = events.is_object() && events.contains("cases") && !events["cases"].empty()
                               ? events["cases"][0].value("message", "")
                               : std::string();
  Sim sim;
  std::string session;
  if (!StartInstance(module, host, sim, engine, demo, "audition sound", &session)) return;
  sim.component->activateBus(kAudio, kOutput, 0, true);
  uint64_t request = 2;
  const auto post = [&](Json body) {
    body["session"] = session;
    body["requestId"] = request++;
    const auto replies = ProbePost(host, *sim.connection, Json({{"msg", "PNCH"}, {"body", body}}).dump());
    return replies.empty() ? Json() : Json::parse(replies[0], nullptr, false);
  };
  const auto acked = [](const Json& reply) { return reply.value("type", "") == "ack"; };
  // one chunk: written into `slot`, then announced, as the page does
  const auto chunk = [&](uint64_t audition, int slot, const std::vector<float>& pcm, int at, int frames,
                         int total) {
    ProbeAuditionPcm(host, *sim.connection, slot, pcm.data() + 2 * static_cast<size_t>(at),
                     static_cast<size_t>(frames));
    return post({{"type", "auditionAudio"}, {"audition", audition}, {"slot", slot}, {"at", at},
                 {"frames", frames}, {"total", total}, {"sampleRate", 48000.}});
  };
  const auto preview = [&](uint64_t audio) {
    return post({{"type", "previewStep"}, {"step", 0}, {"lengthBeats", 1}, {"events", Json::array()},
                 {"audio", audio}});
  };

  // --- an audition's PCM, sample for sample ------------------------------
  Out before;
  Capture(sim, before, 4);
  Check(before.AllZero(), "audition sound: silent before any audition");

  constexpr int kTotal = 30000;  // more than a slot: three chunks
  const std::vector<float> pcm = Clip(kTotal, 0.5f);
  Check(acked(preview(1)), "audition sound: the previewStep with audio is acked");
  Check(acked(chunk(1, 0, pcm, 0, 2048, kTotal)), "audition sound: the first chunk is acked");
  // the rest before the playhead reaches it (2048 frames = 4 blocks)
  const bool restAcked = acked(chunk(1, 1, pcm, 2048, kSlotFrames, kTotal)) &&
                         acked(chunk(1, 2, pcm, 2048 + kSlotFrames, kTotal - 2048 - kSlotFrames, kTotal));
  Check(restAcked, "audition sound: the later chunks are acked, in order");
  Out heard;
  Capture(sim, heard, (kTotal + 2047) / sim.block + 4);
  bool same = true;
  for (int i = 0; i < kTotal && same; i++)
    same = heard.left[i] == pcm[2 * i] && heard.right[i] == pcm[2 * i + 1];
  Check(same, "audition sound: its PCM on the stereo output sample for sample, from the next block's start");
  Check(heard.AllZero(kTotal), "audition sound: silent once the clip is over");
  auto status = ProbeStatus(host, *sim.connection);
  Check(status["auditionClipsStarted"] == 1 && status["auditionClipsEnded"] == 1 &&
          status["auditionUnderruns"] == 0,
        "audition sound: one clip started and played to its end, no underrun");

  // a chunk out of order, or from an audition that is over, is refused
  Check(post({{"type", "auditionAudio"}, {"audition", 1}, {"slot", 0}, {"at", 0}, {"frames", 16},
              {"total", 16}, {"sampleRate", 48000.}})
            .value("code", "") == "stale",
        "audition sound: a chunk of an audition that played out is stale");
  Check(post({{"type", "auditionAudio"}, {"audition", 1}, {"slot", 0}, {"at", 0}, {"frames", 16},
              {"total", 16}, {"sampleRate", 44100.}})
            .value("code", "") == "stale",
        "audition sound: a chunk at another sample rate is stale");

  // --- every cut fades to silence ------------------------------------------
  constexpr int kLong = 48000;
  const std::vector<float> flat(static_cast<size_t>(kLong) * 2, 0.5f);
  uint64_t audition = 2;
  // starts a long, level clip (0.5) and lets it play `blocks` blocks
  const auto playLevel = [&](int blocks) {
    preview(audition);
    chunk(audition, 0, flat, 0, kSlotFrames, kLong);
    Out playing;
    Capture(sim, playing, blocks);
    return playing.left.back() == 0.5f;
  };
  const struct
  {
    const char* what;
    std::function<void()> cut;
  } cuts[] = {
    {"audition sound: stopPreview fades it out and leaves silence", [&] { post({{"type", "stopPreview"}}); }},
    {"audition sound: another audition (MIDI only) fades it out", [&] {
       post({{"type", "previewStep"}, {"step", 0}, {"lengthBeats", 1}, {"events", Json::array()}});
     }},
    {"audition sound: panic fades it out", [&] { post({{"type", "panic"}}); }},
    // Live's device off: process stops being called, then starts again
    {"audition sound: processing resuming after a gap fades out what was left", [&] { Sleep(300); }},
  };
  for (const auto& each : cuts)
  {
    const bool playing = playLevel(3);
    each.cut();
    Out after;
    Capture(sim, after, 4);
    Check(playing && FadesOut(after, 0, 0.5f), each.what);
    audition++;
  }
  // the host starting
  {
    const bool playing = playLevel(3);
    SetPlaying(sim, true);
    Out after;
    Capture(sim, after, 4);
    SetPlaying(sim, false);
    Check(playing && FadesOut(after, 0, 0.5f), "audition sound: the host starting fades it out");
    audition++;
  }
  // after a cut, the rest of that audition has nowhere to go
  playLevel(1);
  post({{"type", "stopPreview"}});
  Check(chunk(audition, 1, flat, kSlotFrames, kSlotFrames, kLong).value("code", "") == "stale",
        "audition sound: a chunk of a cut audition is stale");
  Out tail;
  Capture(sim, tail, 8);
  Check(tail.AllZero(kFadeFrames), "audition sound: silent after the cut");
  status = ProbeStatus(host, *sim.connection);
  Check(status["auditionSounding"] == 0, "audition sound: nothing left sounding");

  // --- #499: its MIDI goes out with the sound -------------------------------
  {
    const Json note = {{"beat", 0}, {"type", "noteOn"}, {"voice", 0}, {"channel", 2}, {"number", 72}, {"value", 90}};
    const Json off = {{"beat", 0.5}, {"type", "noteOff"}, {"voice", 0}, {"channel", 2}, {"number", 72}, {"value", 0}};
    audition++;
    const int64 at = sim.timeline;
    post({{"type", "previewStep"}, {"step", 0}, {"lengthBeats", 1}, {"events", Json::array({note, off})},
          {"audio", audition}});
    chunk(audition, 0, flat, 0, 4096, 4096);
    Out both;
    Capture(sim, both, 24000 / sim.block + 2);
    const std::vector<Ev> wantNote = {{0, Event::kNoteOnEvent, 1, 72, 90}, {12000, Event::kNoteOffEvent, 1, 72, 0}};
    Check(both.left[0] == 0.5f && Slice(sim.events, at, sim.timeline) == wantNote,
          "audition sound: a step's MIDI goes out with its sound, its note released at its note-off");

    audition++;
    const int64 cutAt = sim.timeline;
    post({{"type", "previewStep"}, {"step", 0}, {"lengthBeats", 8}, {"events", Json::array({note})},
          {"audio", audition}});
    chunk(audition, 0, flat, 0, 4096, kLong);
    Out playing;
    Capture(sim, playing, 2);
    post({{"type", "stopPreview"}});
    Out cut;
    Capture(sim, cut, 2);
    const auto heldThenCut = Slice(sim.events, cutAt, sim.timeline);
    Check(playing.left[0] == 0.5f && heldThenCut.size() == 2 && heldThenCut[1].type == Event::kNoteOffEvent,
          "audition sound: stopPreview releases the note of an audition with sound");
  }
  StopInstance(sim);
}
