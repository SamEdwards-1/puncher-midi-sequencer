// Host transport follower (#427): turns one block's host timing (the VST3
// ProcessContext) into the beat segments the engine renders, with the
// discontinuities (start, stop, seek, loop wrap) that need note-offs first.
//
// Invariants:
// - Process thread only, and pure: no allocation, locks, I/O or engine
//   calls. Free of iPlug2 and the VST3 SDK so a plain CTest drives it
//   (tests/EngineRunnerTest.cpp); PuncherDev.cpp static_asserts that the
//   HostTime flag bits below equal ProcessContext::StatesAndFlags.
// - The engine's beat IS the host's PPQ position (quarter notes; the engine
//   counts beats as quarter notes, 24 MIDI clocks each). Every block is
//   anchored on the host's own position, so nothing accumulates: a block's
//   events are placed relative to that block's start, never to a running sum.
// - The webview is never in the timing path. With no ProcessContext, or
//   with the host stopped, nothing is sequenced (L6: audition while stopped
//   is #428's) unless the editor pressed Play: then EngineRunner::OwnTime
//   (#473) hands this class a HostTime of its own clock, so own play follows
//   the very same rules; this class knows nothing of it.
//
// Behaviour when the host leaves something out (plugin/README.md "Host
// transport" is the user-facing version of this list):
// - No tempo (kTempoValid clear, or not finite/positive): the last valid
//   tempo, else 120 BPM. Counted as kTempoMissing.
// - No PPQ (kProjectTimeMusicValid clear): continue from the previous block
//   when projectTimeSamples is contiguous, else projectTimeSamples * tempo.
//   Counted as kPositionDerived.
// - No cycle (kCycleValid clear): a loop wrap is then seen one block late, as
//   a position jump at the next block's start (L7: Live may not report it).
// - Tempo changes, including a jump between blocks, are not discontinuities:
//   the engine is beat-based, so a tempo change only changes how beats map to
//   samples. Precision is the host's: within a block the tempo is constant
//   (the host gives one tempo per block), so a ramp is followed block by block.
// - Time signatures don't move the beat (beats are quarter notes), but they
//   time paces counted in bars: HostMeterFollower, below, hands the host's
//   signature to the engine each block (#457).
// - Negative PPQ (pre-roll, count-in): nothing is sequenced before beat 0; a
//   block that crosses 0 starts the engine at the sample where beat 0 falls.
#pragma once

#include <cstdint>

namespace puncher {

/** One block's host timing, copied from Vst::ProcessContext on the process thread. */
struct HostTime
{
  // ProcessContext::StatesAndFlags bits used here (asserted in PuncherDev.cpp)
  static constexpr uint32_t kPlaying = 1u << 1;
  static constexpr uint32_t kCycleActive = 1u << 2;
  static constexpr uint32_t kProjectTimeMusicValid = 1u << 9;
  static constexpr uint32_t kTempoValid = 1u << 10;
  static constexpr uint32_t kBarPositionValid = 1u << 11;
  static constexpr uint32_t kCycleValid = 1u << 12;
  static constexpr uint32_t kTimeSigValid = 1u << 13;

  bool hasContext = false;  // false: the host passed no ProcessContext
  uint32_t state = 0;
  double sampleRate = 0.;   // ProcessContext::sampleRate; <= 0 uses the setup rate
  double tempo = 0.;        // BPM
  double ppq = 0.;          // projectTimeMusic, quarter notes
  double cycleStart = 0.;   // quarter notes
  double cycleEnd = 0.;
  int64_t projectTimeSamples = 0;
  double barPosition = 0.;      // barPositionMusic: the current bar's first beat
  int32_t timeSigNumerator = 0;
  int32_t timeSigDenominator = 0;
};

/** What happened in a block; PuncherDev bumps the transport epoch on kEpochEvents. */
enum TransportEvent : uint32_t
{
  kTransportStarted = 1u << 0,    // stopped (or no context) -> playing
  kTransportStopped = 1u << 1,    // playing -> stopped
  kTransportSeek = 1u << 2,       // position jumped while playing
  kTransportLoopWrap = 1u << 3,   // the reported cycle end falls inside this block
  kTransportLoopJump = 1u << 4,   // a jump to the reported cycle start at the block start
  kTransportPreroll = 1u << 5,    // some of the block was before beat 0
  kTransportTempoMissing = 1u << 6,
  kTransportPositionDerived = 1u << 7,
  kTransportNoContext = 1u << 8,
};
constexpr uint32_t kEpochEvents = kTransportStarted | kTransportStopped | kTransportSeek |
                                  kTransportLoopWrap | kTransportLoopJump;

/**
 * Samples [from, to) of the block play beats from `beat` upward at the
 * plan's beatsPerSample. `restart`: the engine must release its notes at
 * `from` and start again at `beat` (play start, seek, loop wrap); otherwise
 * the segment continues the previous one.
 */
struct TransportSegment
{
  int32_t from = 0;
  int32_t to = 0;
  double beat = 0.;
  bool restart = false;
  /**
   * How far (in beats, under one sample) the musical start lies before
   * `beat`: the engine starts at `beat - lead`. Non-zero only where the
   * start falls between two samples: a loop wrap (the cycle start; `beat` is
   * the first sample's overshoot past it) and a count-in crossing beat 0
   * (beat 0), whether inside a block or on the block boundary (the host's
   * next block reports the overshoot; HostParityTest's one-sample blocks put
   * every wrap and crossing there). Events in that sliver land on `from`, on
   * time.
   * Starting the engine at the overshoot instead shifted every later pass's
   * timeline by up to a sample against the host's grid, so an envelope
   * breakpoint on the grid read the value just before it (#431,
   * HostParityTest's loop and count-in scenarios).
   */
  double lead = 0.;
};

struct TransportPlan
{
  /** Release every note at sample 0: the host stopped, or a jump landed in
   *  the pre-roll. Segments (if any) follow it. */
  bool release = false;
  /** 0 (stopped, all pre-roll, empty block), 1, or 2 (a loop wrap inside the block). */
  int segmentCount = 0;
  TransportSegment segments[2];
  double beatsPerSample = 0.;
  double tempo = 0.;
  uint32_t events = 0;  // TransportEvent bits
  /** Playing blocks: the host's beat at the first sample, before pre-roll
   *  trimming, and where the next block continues (a wrap's overshoot
   *  past the cycle start). A voice output compares them with its main's
   *  (#464, EngineRunner::SetJoinGate). */
  double startBeat = 0.;
  double endBeat = 0.;
};

class HostTransport
{
public:
  // A position more than this many samples (plus the tempo-change allowance)
  // from where the previous block ended is a jump. Hosts compute PPQ exactly,
  // so honest continuity is far closer; smaller nudges are absorbed (events
  // still land relative to the host's own position, never duplicated).
  static constexpr double kJumpToleranceSamples = 16.;
  static constexpr double kDefaultTempo = 120.;

  /** The setup sample rate, used when the context carries none. */
  void SetSampleRate(double rate) { mSetupRate = rate > 0. ? rate : 44100.; }

  /** Forget history: the next playing block is a fresh start (activation,
   *  sample-rate change, bypass, panic). Keeps the last known tempo. */
  void Reset()
  {
    mPlaying = false;
    mHaveExpected = false;
  }

  /** Plans one block of `frames` samples. frames <= 0 changes nothing. */
  TransportPlan Plan(const HostTime& time, int frames);

  bool Playing() const { return mPlaying; }

private:
  double mSetupRate = 44100.;
  double mTempo = kDefaultTempo;  // last valid tempo
  bool mPlaying = false;
  bool mHaveExpected = false;
  double mExpectedBeat = 0.;      // where the previous block ended
  int64_t mExpectedSamples = 0;
  double mPreviousTempo = kDefaultTempo;
  double mPreviousSeconds = 0.;   // the previous block's length
  bool mAllPreroll = false;       // the previous playing block was all pre-roll
};

/** The host's meter for one block: midiseq_engine_set_host_meter's
 *  arguments. numerator 0 leaves the patch's signatures in charge. */
struct MeterPlan
{
  uint32_t numerator = 0;
  uint32_t denominator = 0;
  double anchor = 0.;  // a beat a bar starts on
  double bar = 1.;     // which bar of the host's song that is, from 1 (the clock's)
};

/**
 * Follows the host's time signature (#457), block by block like tempo.
 * Pure and process-thread safe, as HostTransport is.
 *
 * - A signature the engine can't hold (kTimeSigValid clear, a numerator
 *   outside 1..99, a denominator that isn't a power of two up to 32) gives
 *   numerator 0: the patch's own signatures play.
 * - The bar line comes from barPositionMusic when kBarPositionValid is set.
 *   Ableton Live 11 never sets it (its reports show `bar: 0` throughout,
 *   #460), so otherwise bars count from beat 0 until the signature changes,
 *   and a change seen while playing on (no start, seek or loop) moves the
 *   anchor to the old signature's bar line at or before the block's start:
 *   the host reports a signature at each block's start, so the change fell
 *   on that bar line, at most a block ago. The engine re-times the step or
 *   dot that already landed there (midiseq_engine_set_host_meter).
 * - After a start, seek or loop into another signature there is no way to
 *   tell where it began, so the anchor stays where it was: right whenever
 *   the change fell a whole number of the new bars from it, as when a song
 *   changes signature once.
 */
class HostMeterFollower
{
public:
  void Reset() { mHave = false; }
  MeterPlan Follow(const HostTime& time, const TransportPlan& plan);

private:
  bool mHave = false;
  MeterPlan mMeter;
};

}  // namespace puncher
