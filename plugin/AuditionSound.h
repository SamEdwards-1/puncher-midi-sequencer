// Step auditions as sound (#466): PCM the editor rendered with the browser
// app's synth (app/src/audio/audition.worker.ts, MuseScore_General) at the
// host's sample rate, played on the plug-in's stereo output, which is
// otherwise silent. Sequencing stays MIDI only; this plays auditions alone.
//
// Handoff (lock-free, single producer / single consumer, as EngineRunner):
//   control side (main thread)                       process thread
//   Chunk, the first: a clip, copy ──pending clip──▶ adopted at a block start
//   Chunk, the rest: copy, then `ready` ───────────▶ plays only frames < ready
//   Cut / Begin: mCutThrough = the last serial ────▶ fades clips up to it
//   Service: delete          ◀──retired ring────── done, faded or never played
// Where the PCM comes from: the editor writes each chunk into one of
// kAuditionSlots slots of a WebView2 shared buffer (PuncherDev posts it to
// the page; the probe's own memory in HostSmokeTest) and sends an
// `auditionAudio` message naming the slot; EditorBridge hands the slot's
// samples to Chunk, which copies them before the message is acked, so the
// editor reuses a slot only after its ack (app/src/plugin/auditionStream.ts).
//
// Invariants:
// - The process thread (Render) allocates, frees, locks and logs never: a
//   clip's samples are reserved at its full length on the control side
//   (Chunk), and a clip done with goes to a fixed retired ring for Service.
//   A full ring keeps the clip in a fixed owed slot until there is room; it
//   is never freed on the process thread.
// - A clip plays from its sample 0 at offset 0 of the block that adopts it,
//   each sample as the editor rendered it (HostSmokeTest compares them).
// - Silent but for clips: Render only adds into outputs zeroed before it.
// - Every cut fades: another audition, stopPreview, panic, the host
//   starting, a reset, the editor closing, a bypassed block and processing
//   resuming after a gap (PuncherDev::process: Live's device off just stops
//   calling process, so there is no block to fade in) take the playing clip
//   to 0 over kFadeSeconds, linearly, and drop the rest. A clip's own end is
//   the editor's to shape (it fades its last samples).
// - An underrun (the next chunk not there yet) plays silence where it is
//   short and resumes where it stopped (counted): no sample is skipped.
// - Clips are ordered by serial (control side, rising). A cut names the
//   last serial it cuts, so it reaches every clip submitted before it and
//   none after, whatever order the process thread sees the two in.
#pragma once

#include <atomic>
#include <cstddef>
#include <cstdint>
#include <vector>

namespace puncher {

// The shared buffer's shape (nativeBridge.ts AUDITION_SLOTS and
// AUDITION_SLOT_FRAMES): slots of interleaved stereo float32 frames.
constexpr int kAuditionSlots = 4;
constexpr uint32_t kAuditionSlotFrames = 16384;
constexpr size_t kAuditionBufferFloats = size_t{kAuditionSlots} * kAuditionSlotFrames * 2;
// The longest clip (nativeBridge.ts AUDITION_MAX_SECONDS): a longer step is
// heard this long, its end faded by the editor.
constexpr double kMaxAuditionSeconds = 20.;
constexpr double kMaxAuditionRate = 384000.;
// A cut's fade: a few ms, at least kMinFadeFrames, at most kMaxFadeFrames.
constexpr double kFadeSeconds = 0.003;
constexpr int kMinFadeFrames = 16;
constexpr int kMaxFadeFrames = 2048;

/** Counters for diagnostics and HostSmokeTest; they only grow. */
struct AuditionSoundStats
{
  std::atomic<uint64_t> clipsStarted{0};   // adopted and played from sample 0
  std::atomic<uint64_t> clipsEnded{0};     // played to their last sample
  std::atomic<uint64_t> clipsCut{0};       // faded out by a cut
  std::atomic<uint64_t> clipsDropped{0};   // cut before they played
  std::atomic<uint64_t> underrunBlocks{0}; // a chunk late: silence where it was short
  std::atomic<uint64_t> retireDeferred{0}; // the retired ring full for a block
  std::atomic<bool> sounding{false};       // a clip playing or fading after the last block
};

class AuditionSound
{
public:
  /** What Chunk did with a chunk. */
  enum class ChunkResult
  {
    kOk,
    kStale,    // not the audition expected (cut, replaced, or the rate changed)
    kInvalid,  // out of order, over the clip, or bigger than a slot
  };

  AuditionSound() = default;
  /** Control side, with the process thread stopped (host teardown). */
  ~AuditionSound();
  AuditionSound(const AuditionSound&) = delete;
  AuditionSound& operator=(const AuditionSound&) = delete;

  // === Control side ========================================================
  /** The host's sample rate: a chunk at another rate is stale, and what
   *  plays is cut (OnReset). */
  void SetSampleRate(double sampleRate);
  double SampleRate() const { return mSampleRate; }
  /**
   * A new audition (previewStep): what plays is cut from the next block,
   * and only chunks of `id` are taken from now on (0: none, a MIDI-only
   * audition).
   */
  void Begin(uint64_t id);
  /**
   * The next `frames` frames of audition `id`, interleaved stereo at `pcm`,
   * starting at frame `at` of a clip `total` frames long, rendered at
   * `sampleRate`. The first chunk (at 0) reserves the whole clip and hands
   * it to the process thread; the rest follow in order. Non-finite samples
   * are taken as 0. Copies before it returns.
   */
  ChunkResult Chunk(uint64_t id, uint32_t at, const float* pcm, uint32_t frames, uint32_t total,
                    double sampleRate);
  /** Ends what plays (fading) and takes no more chunks: stopPreview, panic,
   *  the editor closing. */
  void Cut();
  /** Frees the clips the process thread retired (OnIdle). */
  void Service();
  /** The longest clip at `sampleRate`, frames. */
  static uint32_t MaxFrames(double sampleRate);

  // === Either side ==========================================================
  const AuditionSoundStats& Stats() const { return mStats; }
  /** A clip playing, fading or waiting to (the editor's `auditioning`). */
  bool Active() const
  {
    return mStats.sounding.load(std::memory_order_relaxed) ||
           mPending.load(std::memory_order_relaxed) != nullptr;
  }

  // === Process thread =======================================================
  /**
   * Adds this block's audition sound into `left` and `right` (already
   * zeroed; either may be null), `frames` long, at `sampleRate`. `cut`:
   * something native-side ends the audition at this block's start (the
   * host playing, a bypassed block); a clip adopted then never plays.
   */
  void Render(float* left, float* right, int frames, double sampleRate, bool cut);
  /** As Render, into double outputs (a host processing 64-bit). */
  void Render(double* left, double* right, int frames, double sampleRate, bool cut);

private:
  struct Clip
  {
    uint64_t serial = 0;
    uint64_t id = 0;
    uint32_t frames = 0;
    std::atomic<uint32_t> ready{0};  // frames copied in, in order
    std::vector<float> samples;      // 2 * frames, interleaved
  };
  /** A clip on the process thread: where it is, and its fade if fading. */
  struct Voice
  {
    Clip* clip = nullptr;
    uint32_t position = 0;
    int fadeLeft = 0;   // frames of fade still to play
    int fadeFrames = 0; // 0: not fading
  };

  template <typename Sample>
  void RenderInto(Sample* left, Sample* right, int frames, double sampleRate, bool cut);
  template <typename Sample>
  bool Play(Voice& voice, Sample* left, Sample* right, int frames);
  void StartFade(Voice& voice, double sampleRate);
  void Retire(Clip* clip);
  void RetireOwed();

  AuditionSoundStats mStats;

  // control -> process
  std::atomic<Clip*> mPending{nullptr};
  std::atomic<uint64_t> mCutThrough{0};  // clips with a serial up to this fade

  // process -> control: done with (Service deletes)
  static constexpr int kRetired = 16;
  Clip* mRetired[kRetired] = {};
  std::atomic<uint32_t> mRetiredHead{0};  // written by the process thread
  std::atomic<uint32_t> mRetiredTail{0};  // written by the control side

  // control side only
  double mSampleRate = 44100.;
  uint64_t mSerial = 0;      // the last clip's serial
  uint64_t mExpectId = 0;    // the audition whose chunks are taken; 0 none
  Clip* mWriting = nullptr;  // that audition's clip, until it is retired

  // process thread only
  Voice mPlaying;
  static constexpr int kFades = 2;
  Voice mFading[kFades];
  static constexpr int kOwed = 4;  // retirements the ring had no room for
  Clip* mOwed[kOwed] = {};
  int mOwedCount = 0;
};

}  // namespace puncher
