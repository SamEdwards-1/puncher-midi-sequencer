// The Rust engine on the process thread (#427, and the shell side of #424):
// adopts revisions the control side prepared, follows the host transport
// (HostTransport.h) and turns engine events into MIDI at sample offsets in
// the current block.
//
// Threads and handoff (all lock-free, single producer / single consumer):
//   control side (main thread)            process thread (host callback)
//   SubmitPatch: prepare ──pending patch──▶ swap_patch at the block start
//   Service: destroy    ◀─retired ring──── the previous patch
//   SubmitSnapshot      ──pending snapshot▶ release notes, swap_snapshot
//   Service: reset      ◀─retired engine── the engine replaced at a restart
//   Service: publish    ──spare engine───▶ taken at the next restart
//   SetControls/Listening/QueueStep/RequestPanic/RequestReset: atomics
// Invariants:
// - The process thread (Process, ReleaseForBypass) allocates, frees, locks,
//   logs and does I/O never: only [process] ABI calls, fixed arrays and
//   atomics (one exception, offline only: the in-place reset below). Everything that allocates or frees (prepare, create, destroy,
//   reset) runs in the control-side calls, and retired values wait in fixed
//   slots for Service(). A full slot defers the adoption (counted); it never
//   frees on the process thread.
// - No note is left stuck. Notes are released (stop, at the sample the
//   discontinuity falls on) before every restart, stop, seek, loop wrap,
//   panic, snapshot adoption, reset and bypass; `midiseq_engine_start` is
//   refused while a note is held (#439), so a restart can't forget one. A
//   per-(channel, note) count of what was actually sent filters note-offs for
//   notes never sent (muted, or deferred and dropped) and force-releases
//   anything the engine no longer tracks (counted; zero in every test).
// - Deterministic: every start comes from the creation seed. The engine that
//   played is retired at a restart and replaced by a spare the control side
//   already reset (midiseq_engine_reset is control-only), with the current
//   patch moved onto it by three O(1) swap_patch calls through a dummy handle.
//   Same host transport, same patch and controls => same MIDI, in real time
//   and offline (L8). If no spare is ready (two restarts inside one idle tick):
//   offline (the host waits, no deadline) the engine is reset in place on the
//   process thread, the one allocation this file allows there, counted as
//   offlineResets; in real time it restarts unseeded, counted as
//   restartsUnseeded.
// - Mute and solo (SetListening) filter the output; the engine still runs
//   every voice. Approved deviation from the browser, which disables the
//   voice in its patch: there a muted voice draws no random numbers and
//   doesn't advance its note cursor, so muting one voice can change the
//   others' random choices and where the voice resumes. Here a mute changes
//   nothing but what is heard (the prepared engine patch can't be edited
//   natively without a new ABI). Note-offs of notes already sounding still
//   go out, CCs aren't per voice (same as the browser), and a muted voice's
//   program change is owed until its first audible note.
// - Bounded per block: at most kMaxBlockEvents messages out (iPlug2's VST3
//   MIDI queue holds 512 without growing), kRealtimeUnitBudget work units in
//   real time (offline: no budget; the host waits), and kPendingEvents
//   deferred. Overload defers events to later blocks (counted as late), never
//   drops one; kReleaseReserve slots are always left for note-offs.
// - Ack semantics: a patch handed over here is in effect from the start of
//   the process thread's next block (as panic is, EditorBridge.h).
#pragma once

#include "HostTransport.h"
#include "midiseq_engine.h"

#include <atomic>
#include <cstddef>
#include <cstdint>

namespace puncher {

/** One MIDI message for the host's event output, in the current block. */
struct MidiOut
{
  int32_t offset;  // 0 <= offset < frames
  uint8_t status;  // channel in the low nibble
  uint8_t data1;
  uint8_t data2;
};

/** Performance controls as the editor sets them (EditorBridge's BridgeControls). */
struct RunnerControls
{
  uint8_t actions = 0;        // MIDISEQ_ACTION_* bits that are on
  uint8_t selectedVoice = 0;  // 0..3
  double accentAmount = 20.;
};

/** Written by the process thread, read anywhere (diagnostics, report, probe). */
struct RunnerStats
{
  std::atomic<uint64_t> blocks{0};
  std::atomic<uint64_t> starts{0};
  std::atomic<uint64_t> restartsUnseeded{0};  // started with no spare ready (not from the seed)
  std::atomic<uint64_t> offlineResets{0};     // offline, no spare ready: reset in place instead
  std::atomic<uint64_t> stops{0};
  std::atomic<uint64_t> seeks{0};
  std::atomic<uint64_t> loopWraps{0};         // cycle end inside a block (host reported the cycle)
  std::atomic<uint64_t> loopJumps{0};         // jump to the cycle start seen at a block start
  std::atomic<uint64_t> prerollBlocks{0};
  std::atomic<uint64_t> tempoMissingBlocks{0};
  std::atomic<uint64_t> derivedPositionBlocks{0};
  std::atomic<uint64_t> noContextBlocks{0};
  std::atomic<uint64_t> bypassedBlocks{0};
  std::atomic<uint64_t> overloadBlocks{0};    // budget or capacity cut a render short
  std::atomic<uint64_t> lateEvents{0};        // placed after their beat (overload, small jumps)
  std::atomic<uint64_t> deferredEvents{0};    // carried into a later block
  std::atomic<uint64_t> droppedEvents{0};     // deferred, then made stale by a discontinuity
  std::atomic<uint64_t> filteredEvents{0};    // muted voices, modulation CCs turned off
  std::atomic<uint64_t> orphanNoteOffs{0};    // note-offs for notes never sent: not sent
  std::atomic<uint64_t> forcedNoteOffs{0};    // sent for notes the engine had lost track of
  std::atomic<uint64_t> patchesAdopted{0};
  std::atomic<uint64_t> adoptionsDeferred{0};
  std::atomic<uint64_t> snapshotsAdopted{0};
  std::atomic<uint64_t> queuedApplied{0};
  std::atomic<uint64_t> queuedStale{0};
  std::atomic<uint64_t> engineErrors{0};      // an ABI call failed; should stay 0
  std::atomic<uint64_t> epoch{0};             // +1 on every transport discontinuity
  std::atomic<uint32_t> sounding{0};          // notes sent and not yet released
  std::atomic<int32_t> step{-1};              // the engine's step, -1 while not sequencing
  std::atomic<bool> sequencing{false};
};

class EngineRunner
{
public:
  static constexpr int kMaxBlockEvents = 512;
  static constexpr uint32_t kEngineEvents = 4096;  // engine reservation and render scratch
  static constexpr int kPendingEvents = 4096;
  static constexpr int kReleaseReserve = 64;       // out slots kept for note-offs
  static constexpr uint32_t kRealtimeUnitBudget = 4096;
  static constexpr uint32_t kSeed = 1;             // the browser's default seed

  EngineRunner();
  /** Control side, with the process thread stopped (host teardown). */
  ~EngineRunner();
  EngineRunner(const EngineRunner&) = delete;
  EngineRunner& operator=(const EngineRunner&) = delete;

  // === Control side =========================================================

  /**
   * Prepares an MSQB patch message and hands it to the process thread. The
   * first one creates the engine (and its spare). Returns the prepare result;
   * on an error nothing changes and `error` (optional) says why.
   */
  MidiseqResult SubmitPatch(const uint8_t* bytes, size_t length, MidiseqError* error);
  /** As SubmitPatch for a `restore` message (#429's state chunks). Needs an
   *  engine; MIDISEQ_ERR_STATE before the first patch. */
  MidiseqResult SubmitSnapshot(const uint8_t* bytes, size_t length, MidiseqError* error);
  void SetControls(const RunnerControls& controls);
  /** Voices whose note-ons are not sent: the muted ones, and all but `solo`
   *  (-1 none). Not the browser's mechanism; see the invariants above. */
  void SetListening(uint8_t mutedMask, int solo);
  void SetSendModulationCCs(bool send);
  /** Queues `step` if the transport is still at `epoch` at the next block. */
  void QueueStep(uint8_t step, uint64_t epoch);
  void RequestPanic();
  /** Activation, sample-rate change: release notes at the next block, forget
   *  the transport's history (the next playing block is a fresh start). */
  void RequestReset(double sampleRate);
  /** Main-thread housekeeping (OnIdle): frees retired patches and snapshots,
   *  resets the retired engine and publishes it as the spare. */
  void Service();
  bool HasEngine() const { return mCreated; }
  bool SpareReady() const { return mSpare.load(std::memory_order_acquire) != nullptr; }

  // === Either side ==========================================================
  const RunnerStats& Stats() const { return mStats; }
  uint64_t Epoch() const { return mStats.epoch.load(std::memory_order_acquire); }

  // === Process thread =======================================================

  /**
   * One block of `frames` samples. Writes at most min(capacity,
   * kMaxBlockEvents) messages to `out`, sorted by offset (stable: engine
   * order within an offset, so a note-off precedes a retrigger). Returns the
   * count.
   */
  int Process(const HostTime& time, int frames, bool offline, MidiOut* out, int capacity);
  /** A block the host processed bypassed (ProcessBlock not called): releases
   *  every note at offset 0 and forgets the transport. */
  int ReleaseForBypass(MidiOut* out, int capacity);
  bool HasActiveEngine() const { return mActive != nullptr; }

private:
  struct Pending
  {
    MidiseqEvent event;
    bool immediate;  // a note-off from a release that didn't fit: offset 0 next block
  };

  template <typename T, int N>
  class Ring  // single producer (process), single consumer (control)
  {
  public:
    bool Full() const
    {
      return mHead.load(std::memory_order_relaxed) - mTail.load(std::memory_order_acquire) >= N;
    }
    bool Push(T value)
    {
      const uint32_t head = mHead.load(std::memory_order_relaxed);
      if (head - mTail.load(std::memory_order_acquire) >= N) return false;
      mSlots[head % N] = value;
      mHead.store(head + 1, std::memory_order_release);
      return true;
    }
    bool Pop(T& value)
    {
      const uint32_t tail = mTail.load(std::memory_order_relaxed);
      if (tail == mHead.load(std::memory_order_acquire)) return false;
      value = mSlots[tail % N];
      mTail.store(tail + 1, std::memory_order_release);
      return true;
    }

  private:
    T mSlots[N] = {};
    std::atomic<uint32_t> mHead{0};
    std::atomic<uint32_t> mTail{0};
  };

  // process thread
  void AdoptPending();
  void ApplyControls(MidiseqEngine* engine, bool force);
  void Start(double beat);
  void ReleaseAt(int32_t offset, bool panic);
  void FlushPending(const TransportSegment& segment, double beatsPerSample);
  void RenderSegment(const TransportSegment& segment, double beatsPerSample, uint32_t& budget);
  void Place(const MidiseqEvent& event, const TransportSegment& segment, double beatsPerSample);
  bool Emit(const MidiseqEvent& event, int32_t offset);
  void Push(int32_t offset, uint8_t status, uint8_t data1, uint8_t data2);
  bool Defer(const MidiseqEvent& event, bool immediate);
  int OutFree() const { return mOutCapacity - mOutCount; }
  void Finish();

  // control side
  MidiseqEngine* CreateEngine(MidiseqPatch** patch);

  RunnerStats mStats;

  // handoff slots (written by one side, taken by the other with exchange)
  std::atomic<MidiseqEngine*> mPendingEngine{nullptr};
  std::atomic<MidiseqPatch*> mPendingPatch{nullptr};
  std::atomic<MidiseqSnapshot*> mPendingSnapshot{nullptr};
  std::atomic<MidiseqEngine*> mSpare{nullptr};
  std::atomic<MidiseqEngine*> mRetiredEngine{nullptr};
  Ring<MidiseqPatch*, 16> mRetiredPatches;
  Ring<MidiseqSnapshot*, 4> mRetiredSnapshots;

  // control -> process requests and settings
  std::atomic<uint32_t> mControlsGeneration{0};  // seqlock: odd while writing
  std::atomic<uint32_t> mControlsWord{0};        // actions | selectedVoice << 4
  std::atomic<double> mControlsAccent{20.};
  std::atomic<uint8_t> mSilencedVoices{0};
  std::atomic<bool> mSendModulationCCs{false};
  std::atomic<uint64_t> mQueued{0};              // 0 none, else (epoch + 1) << 8 | step
  std::atomic<bool> mPanicRequested{false};
  std::atomic<bool> mResetRequested{false};
  std::atomic<double> mSampleRate{44100.};

  // control side only
  bool mCreated = false;
  RunnerControls mControls;

  // process thread only (mDummy is set before mPendingEngine is published)
  MidiseqEngine* mActive = nullptr;
  MidiseqPatch* mDummy = nullptr;  // the third handle for moving a patch onto the spare
  bool mActiveFresh = false;       // at the seed state, never started since
  bool mStarted = false;           // started by us in this transport run
  bool mSuspended = false;         // panicked: wait for the next restart
  bool mReleaseOwed = false;       // a release that didn't fit, or one requested
  bool mOffline = false;           // this block is kOffline (the host waits)
  struct OwedProgram
  {
    bool valid;
    uint8_t channel;  // 0..15
    uint8_t program;
  };
  OwedProgram mOwedPrograms[4] = {};  // per voice: sent while silenced, not yet heard
  uint32_t mAppliedControls = 0xFFFFFFFFu;
  HostTransport mTransport;
  MidiOut* mOut = nullptr;
  int mOutCapacity = 0;
  int mOutCount = 0;
  int32_t mStep = -1;
  uint8_t mSilenced = 0;
  bool mSendMod = false;
  uint32_t mSoundingTotal = 0;
  uint8_t mSounding[16][128] = {};
  Pending mPending[kPendingEvents];
  int mPendingCount = 0;
  MidiseqEvent mScratch[kEngineEvents];
};

}  // namespace puncher
