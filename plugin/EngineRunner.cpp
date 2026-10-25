// The engine on the process thread (#427, #428); the contract is in
// EngineRunner.h.
//
// Sections: === Control side === · === Process thread: block === ·
// === Process thread: start and release === · === Process thread: events ===
// · === Process thread: audition and input ===
#include "EngineRunner.h"

#include <algorithm>
#include <cmath>
#include <thread>

namespace puncher {

static_assert(std::atomic<MidiseqPatch*>::is_always_lock_free &&
                std::atomic<double>::is_always_lock_free &&
                std::atomic<uint64_t>::is_always_lock_free,
              "the handoff must be lock-free on the process thread");

namespace {

constexpr uint8_t kAllActions =
  MIDISEQ_ACTION_HOLD | MIDISEQ_ACTION_SYNC | MIDISEQ_ACTION_FLIP | MIDISEQ_ACTION_TRANSPOSE;

// An event this close before a sample boundary (in samples) is placed on it:
// beats come through floating-point sums, and an event exactly on a block
// boundary must land at the next block's offset 0, never at frames - 1.
constexpr double kBoundaryEpsilon = 1e-6;

uint8_t Clamp7(double value)
{
  if (!(value > 0.)) return 0;
  if (value >= 127.) return 127;
  return static_cast<uint8_t>(std::lround(value));
}

}  // namespace

// === Control side ===========================================================

EngineRunner::EngineRunner() = default;

EngineRunner::~EngineRunner()
{
  // The host stopped processing before teardown, so this thread owns every
  // slot, the active engine included.
  midiseq_engine_destroy(mActive);
  midiseq_engine_destroy(mPendingEngine.exchange(nullptr));
  midiseq_engine_destroy(mSpare.exchange(nullptr));
  midiseq_engine_destroy(mRetiredEngine.exchange(nullptr));
  midiseq_patch_destroy(mPendingPatch.exchange(nullptr));
  midiseq_snapshot_destroy(mPendingSnapshot.exchange(nullptr));
  midiseq_patch_destroy(mDummy);
  MidiseqPatch* patch = nullptr;
  while (mRetiredPatches.Pop(patch)) midiseq_patch_destroy(patch);
  MidiseqSnapshot* snapshot = nullptr;
  while (mRetiredSnapshots.Pop(snapshot)) midiseq_snapshot_destroy(snapshot);
}

MidiseqEngine* EngineRunner::CreateEngine(MidiseqPatch** patch)
{
  MidiseqEngineConfig config{};
  config.struct_size = sizeof(MidiseqEngineConfig);
  config.abi_version = MIDISEQ_ABI_VERSION;
  config.seed = kSeed;
  config.event_capacity = kEngineEvents;
  config.accent_amount = mControls.accentAmount;
  MidiseqEngine* engine = nullptr;
  if (midiseq_engine_create(&config, patch, &engine) != MIDISEQ_OK) return nullptr;
  return engine;
}

MidiseqResult EngineRunner::SubmitPatch(const uint8_t* bytes, size_t length, MidiseqError* error)
{
  MidiseqPatch* patch = nullptr;
  const MidiseqResult prepared = midiseq_patch_prepare(bytes, length, &patch, error);
  if (prepared != MIDISEQ_OK) return prepared;
  const MidiseqResult submitted = SubmitPrepared(patch, bytes, length);
  midiseq_patch_destroy(patch);  // NULL once taken
  return submitted;
}

MidiseqResult EngineRunner::SubmitPrepared(MidiseqPatch*& patch, const uint8_t* spareBytes,
                                           size_t spareLength)
{
  if (!patch) return MIDISEQ_ERR_NULL;
  if (mCreated)
  {
    // A patch the process thread never took is replaced, and freed here.
    midiseq_patch_destroy(mPendingPatch.exchange(patch, std::memory_order_acq_rel));
    patch = nullptr;
    return MIDISEQ_OK;
  }
  // First patch: the engine, its spare and the dummy handle the process
  // thread uses to move a patch onto the spare (EngineRunner.h). The same
  // bytes prepared again can't fail where the first prepare passed.
  MidiseqPatch* sparePatch = nullptr;
  MidiseqPatch* dummy = nullptr;
  if (spareBytes)
  {
    midiseq_patch_prepare(spareBytes, spareLength, &sparePatch, nullptr);
    midiseq_patch_prepare(spareBytes, spareLength, &dummy, nullptr);
  }
  MidiseqEngine* active = CreateEngine(&patch);
  MidiseqEngine* spare = sparePatch ? CreateEngine(&sparePatch) : nullptr;
  if (!active || (spareBytes && (!spare || !dummy)))
  {
    midiseq_engine_destroy(active);
    midiseq_engine_destroy(spare);
    midiseq_patch_destroy(sparePatch);
    midiseq_patch_destroy(dummy);
    return MIDISEQ_ERR_ALLOCATION;  // `patch` is still the caller's unless an engine took it
  }
  mDummy = dummy;
  mSpare.store(spare, std::memory_order_release);
  mPendingEngine.store(active, std::memory_order_release);  // publishes mDummy too
  mCreated = true;
  return MIDISEQ_OK;
}

MidiseqResult EngineRunner::SubmitSnapshot(const uint8_t* bytes, size_t length, MidiseqError* error)
{
  if (!mCreated) return MIDISEQ_ERR_STATE;
  MidiseqSnapshot* snapshot = nullptr;
  const MidiseqResult prepared = midiseq_snapshot_prepare(bytes, length, &snapshot, error);
  if (prepared != MIDISEQ_OK) return prepared;
  midiseq_snapshot_destroy(mPendingSnapshot.exchange(snapshot, std::memory_order_acq_rel));
  return MIDISEQ_OK;
}

void EngineRunner::SetControls(const RunnerControls& controls)
{
  mControls = controls;
  const uint32_t word = (controls.actions & kAllActions) |
                        static_cast<uint32_t>(controls.selectedVoice & 3u) << 4;
  // seqlock, one writer: odd while the two fields change
  const uint32_t generation = mControlsGeneration.load(std::memory_order_relaxed);
  mControlsGeneration.store(generation + 1, std::memory_order_relaxed);
  std::atomic_thread_fence(std::memory_order_release);
  mControlsWord.store(word, std::memory_order_relaxed);
  mControlsAccent.store(controls.accentAmount, std::memory_order_relaxed);
  mControlsGeneration.store(generation + 2, std::memory_order_release);
}

void EngineRunner::SetListening(uint8_t mutedMask, int solo)
{
  uint8_t silenced = mutedMask & 0x0F;
  if (solo >= 0 && solo < 4) silenced |= static_cast<uint8_t>(~(1u << solo) & 0x0Fu);
  mSilencedVoices.store(silenced, std::memory_order_relaxed);
}

void EngineRunner::SetSendModulationCCs(bool send)
{
  mSendModulationCCs.store(send, std::memory_order_relaxed);
}

void EngineRunner::QueueStep(uint8_t step, uint64_t epoch)
{
  mQueued.store(((epoch + 1) << 8) | step, std::memory_order_release);
}

void EngineRunner::RequestPanic()
{
  mPanicRequested.store(true, std::memory_order_release);
}

void EngineRunner::RequestReset(double sampleRate)
{
  if (sampleRate > 0. && std::isfinite(sampleRate))
    mSampleRate.store(sampleRate, std::memory_order_relaxed);
  mResetRequested.store(true, std::memory_order_release);
}

bool EngineRunner::SubmitAudition(const MidiseqEvent* events, int count, double lengthBeats)
{
  if (count < 0 || count > kMaxAuditionEvents || (count > 0 && !events)) return false;
  // a stop asked before this audition is about the one it replaces
  mAuditionStop.store(false, std::memory_order_relaxed);
  // claim the slot: empty or ready (an untaken audition is replaced); wait
  // out the process thread's copy (state 3), a bounded memcpy
  for (;;)
  {
    uint32_t state = mAuditionSlot.load(std::memory_order_acquire);
    if (state == 3)
    {
      std::this_thread::yield();
      continue;
    }
    if (mAuditionSlot.compare_exchange_weak(state, 2, std::memory_order_acq_rel)) break;
  }
  for (int i = 0; i < count; i++) mAuditionShared[i] = events[i];
  // by beat, stable: the order the process thread plays them in (a note-off
  // given before a retrigger on the same beat stays before it)
  std::stable_sort(mAuditionShared, mAuditionShared + count,
                   [](const MidiseqEvent& a, const MidiseqEvent& b) { return a.beat < b.beat; });
  mAuditionSharedCount = count;
  mAuditionSharedLength = lengthBeats > 0. && std::isfinite(lengthBeats)
                            ? (lengthBeats < kMaxAuditionBeats ? lengthBeats : kMaxAuditionBeats)
                            : 0.;
  mAuditionSlot.store(1, std::memory_order_release);
  return true;
}

void EngineRunner::StopAudition()
{
  // an audition not taken yet never starts; one playing ends at the next block
  uint32_t ready = 1;
  mAuditionSlot.compare_exchange_strong(ready, 0, std::memory_order_acq_rel);
  mAuditionStop.store(true, std::memory_order_release);
}

void EngineRunner::Service()
{
  MidiseqPatch* patch = nullptr;
  while (mRetiredPatches.Pop(patch)) midiseq_patch_destroy(patch);
  MidiseqSnapshot* snapshot = nullptr;
  while (mRetiredSnapshots.Pop(snapshot)) midiseq_snapshot_destroy(snapshot);
  // The process thread retires an engine only after taking the spare, so the
  // spare slot is empty here. It released every note first, so reset can't
  // refuse; if it ever did, the engine is dropped (restarts then go unseeded).
  if (MidiseqEngine* engine = mRetiredEngine.exchange(nullptr, std::memory_order_acq_rel))
  {
    if (midiseq_engine_reset(engine) == MIDISEQ_OK)
      mSpare.store(engine, std::memory_order_release);
    else
      midiseq_engine_destroy(engine);
  }
}

// === Process thread: block ==================================================

void EngineRunner::AdoptPending()
{
  if (!mActive)
  {
    mActive = mPendingEngine.exchange(nullptr, std::memory_order_acq_rel);
    if (!mActive) return;
    mActiveFresh = true;
    mStarted = false;
    mAppliedControls = 0xFFFFFFFFu;
  }
  // A full retired ring defers the adoption: taking the patch now would leave
  // its predecessor with nowhere to go but a free on this thread.
  if (mPendingPatch.load(std::memory_order_relaxed))
  {
    if (mRetiredPatches.Full())
    {
      mStats.adoptionsDeferred.fetch_add(1, std::memory_order_relaxed);
    }
    else if (MidiseqPatch* patch = mPendingPatch.exchange(nullptr, std::memory_order_acq_rel))
    {
      if (midiseq_engine_swap_patch(mActive, &patch) == MIDISEQ_OK)
        mStats.patchesAdopted.fetch_add(1, std::memory_order_relaxed);
      else
        mStats.engineErrors.fetch_add(1, std::memory_order_relaxed);
      mRetiredPatches.Push(patch);  // the previous patch (or, on error, the refused one)
    }
  }
  ApplyControls(mActive, false);
  if (mPendingSnapshot.load(std::memory_order_relaxed))
  {
    if (mRetiredSnapshots.Full())
    {
      mStats.adoptionsDeferred.fetch_add(1, std::memory_order_relaxed);
    }
    else if (MidiseqSnapshot* snapshot =
               mPendingSnapshot.exchange(nullptr, std::memory_order_acq_rel))
    {
      // swap_snapshot refuses while a note is held: release first, at the
      // block start. The restored state is the new origin (not the seed).
      if (mAuditioning || mAuditionReleaseOwed) EndAudition(0);
      ReleaseAt(0, false);
      if (midiseq_engine_swap_snapshot(mActive, &snapshot) == MIDISEQ_OK)
      {
        mStats.snapshotsAdopted.fetch_add(1, std::memory_order_relaxed);
        mActiveFresh = true;
      }
      else
      {
        mStats.engineErrors.fetch_add(1, std::memory_order_relaxed);
      }
      mRetiredSnapshots.Push(snapshot);
    }
  }
}

void EngineRunner::ApplyControls(MidiseqEngine* engine, bool force)
{
  if (!engine) return;
  const uint32_t generation = mControlsGeneration.load(std::memory_order_acquire);
  if (generation & 1u) return;  // mid-write: next block
  if (!force && generation == mAppliedControls) return;
  const uint32_t word = mControlsWord.load(std::memory_order_relaxed);
  const double accent = mControlsAccent.load(std::memory_order_relaxed);
  std::atomic_thread_fence(std::memory_order_acquire);
  if (mControlsGeneration.load(std::memory_order_relaxed) != generation) return;
  MidiseqControls c{};
  c.struct_size = sizeof(MidiseqControls);
  c.present = kAllActions;
  c.values = static_cast<uint8_t>(word & kAllActions);
  c.selected_voice = static_cast<uint8_t>((word >> 4) & 3u);
  c.has_accent = 1;
  c.accent_amount = accent;
  if (midiseq_engine_set_controls(engine, &c) != MIDISEQ_OK)
    mStats.engineErrors.fetch_add(1, std::memory_order_relaxed);
  mAppliedControls = generation;
}

int EngineRunner::Process(const HostTime& time, int frames, bool offline, MidiOut* out, int capacity)
{
  mOut = out;
  mOutCapacity = capacity < kMaxBlockEvents ? capacity : kMaxBlockEvents;
  mOutCount = 0;
  mOffline = offline;
  mStats.blocks.fetch_add(1, std::memory_order_relaxed);
  mSilenced = mSilencedVoices.load(std::memory_order_relaxed);
  mSendMod = mSendModulationCCs.load(std::memory_order_relaxed);
  mMarkCount = 0;
  mReleaseCount = 0;

  const bool reset = mResetRequested.load(std::memory_order_relaxed) && frames > 0 &&
                     mResetRequested.exchange(false, std::memory_order_acquire);
  if (reset)
  {
    mTransport.SetSampleRate(mSampleRate.load(std::memory_order_relaxed));
    mTransport.Reset();
    mReleaseOwed = true;
  }
  const bool panic = mPanicRequested.exchange(false, std::memory_order_acquire);
  if (frames <= 0)
  {
    // VST3 hosts send 0-sample blocks to flush parameters. Nowhere to put
    // events: owed releases, the panic, the reset and adoptions (a
    // snapshot's release writes note-offs) wait for a real block, and so
    // does the host MIDI input queued for it. HostTransport plans nothing.
    if (panic) mPanicRequested.store(true, std::memory_order_release);
    Finish();
    return 0;
  }
  AdoptPending();

  const TransportPlan plan = mTransport.Plan(time, frames);
  const uint32_t ev = plan.events;
  const auto count = [&](uint32_t bit, std::atomic<uint64_t>& stat) {
    if (ev & bit) stat.fetch_add(1, std::memory_order_relaxed);
  };
  count(kTransportStopped, mStats.stops);
  count(kTransportSeek, mStats.seeks);
  count(kTransportLoopWrap, mStats.loopWraps);
  count(kTransportLoopJump, mStats.loopJumps);
  count(kTransportPreroll, mStats.prerollBlocks);
  count(kTransportTempoMissing, mStats.tempoMissingBlocks);
  count(kTransportPositionDerived, mStats.derivedPositionBlocks);
  count(kTransportNoContext, mStats.noContextBlocks);
  if (ev & kEpochEvents) mStats.epoch.fetch_add(1, std::memory_order_acq_rel);

  // Audition first: it ends before anything the transport does releases, so
  // its notes are its own note-offs, never counted as forced. It only plays
  // while the engine isn't sequencing (the browser starts none while playing).
  const bool transportRunning = plan.segmentCount > 0;
  const bool stopAudition = mAuditionStop.exchange(false, std::memory_order_acquire);
  if ((mAuditioning && (stopAudition || reset || panic || transportRunning)) || mAuditionReleaseOwed)
    EndAudition(0);
  if (panic)
  {
    // a panic also drops an audition that hasn't started
    uint32_t ready = 1;
    mAuditionSlot.compare_exchange_strong(ready, 0, std::memory_order_acq_rel);
  }
  TakeAudition(transportRunning);

  if (panic)
  {
    // the editor's panic: every note off now, and silence until the host
    // transport restarts (start, seek or loop), as the browser's panic stops.
    // Then All Notes Off on every channel used since the last panic.
    ReleaseAt(0, true);
    mSuspended = true;
    mQueued.store(0, std::memory_order_relaxed);
    mAllNotesOffOwed |= mUsedChannels;
    mUsedChannels = 0;
  }
  if (mAllNotesOffOwed) SendAllNotesOff(0);
  // A restart in the first segment is a discontinuity at the block start,
  // even when pre-roll moved the segment's first sample later.
  const bool releaseFirst = plan.release || mReleaseOwed ||
                            (plan.segmentCount > 0 && plan.segments[0].restart);
  if (releaseFirst) ReleaseAt(0, false);
  else if (plan.segmentCount > 0) FlushPending(plan.segments[0], plan.beatsPerSample);

  uint32_t budget = offline ? 0xFFFFFFFFu : kRealtimeUnitBudget;
  for (int i = 0; i < plan.segmentCount; i++)
  {
    const TransportSegment& segment = plan.segments[i];
    if (segment.restart)
    {
      if (i > 0) ReleaseAt(segment.from, false);  // the loop wrap's sample
      mSuspended = false;
      Start(segment.beat);
    }
    else if (!mStarted && !mSuspended)
    {
      // engine adopted mid-play, or the play head crossed beat 0
      Start(segment.beat);
    }
    if (i == 0)
    {
      // a queued step belongs to the epoch it was queued in
      if (const uint64_t queued = mQueued.exchange(0, std::memory_order_acquire))
      {
        if ((queued >> 8) - 1 == mStats.epoch.load(std::memory_order_relaxed) && mActive && mStarted &&
            midiseq_engine_queue(mActive, static_cast<uint8_t>(queued & 0xFF)) == MIDISEQ_OK)
          mStats.queuedApplied.fetch_add(1, std::memory_order_relaxed);
        else
          mStats.queuedStale.fetch_add(1, std::memory_order_relaxed);
      }
    }
    RenderSegment(segment, plan.beatsPerSample, budget);
  }
  if (mAuditioning) RenderAudition(frames, plan.beatsPerSample);
  StampInputs(plan);
  Finish();
  mClock += static_cast<uint64_t>(frames);
  return mOutCount;
}

int EngineRunner::ReleaseForBypass(MidiOut* out, int capacity)
{
  mOut = out;
  mOutCapacity = capacity < kMaxBlockEvents ? capacity : kMaxBlockEvents;
  mOutCount = 0;
  mStats.bypassedBlocks.fetch_add(1, std::memory_order_relaxed);
  if (mTransport.Playing()) mStats.epoch.fetch_add(1, std::memory_order_acq_rel);
  mTransport.Reset();
  // bypassed, the plug-in is off: input that came with the block isn't
  // recorded, and an audition ends with the sequence's notes
  mStats.inputDiscarded.fetch_add(static_cast<uint64_t>(mInputCount), std::memory_order_relaxed);
  mInputCount = 0;
  if (mAuditioning || mAuditionReleaseOwed) EndAudition(0);
  ReleaseAt(0, false);
  mCarriedMark.step = -1;  // no StampInputs follows to carry the release
  mReleaseCount = 0;
  mSuspended = false;
  Finish();
  return mOutCount;
}

void EngineRunner::Finish()
{
  // stable insertion sort by offset; the list is nearly sorted already
  for (int i = 1; i < mOutCount; i++)
  {
    const MidiOut item = mOut[i];
    int j = i - 1;
    while (j >= 0 && mOut[j].offset > item.offset)
    {
      mOut[j + 1] = mOut[j];
      j--;
    }
    mOut[j + 1] = item;
  }
  mStats.sounding.store(mSoundingTotal, std::memory_order_relaxed);
  mStats.sequencing.store(mStarted, std::memory_order_relaxed);
  mStats.step.store(mStarted ? mStep : -1, std::memory_order_relaxed);
  const bool dots = mStarted && mDotsValid;
  mStats.voiceDots.store(dots ? mVoiceDots : 0xFFFFFFFFu, std::memory_order_relaxed);
  mStats.playingDots.store(dots ? mPlayingDots : 0xFFFFFFFFu, std::memory_order_relaxed);
  mStats.dotsValid.store(dots, std::memory_order_relaxed);
  mStats.auditioning.store(mAuditioning, std::memory_order_relaxed);
}

// === Process thread: start and release ======================================

void EngineRunner::Start(double beat)
{
  if (!mActive) return;
  if (!mActiveFresh)
  {
    // Swap in the spare (reset to the seed on the control side). The retired
    // slot must be free to take the engine that played; the spare takes the
    // current patch via the dummy handle: spare<->dummy, active<->dummy,
    // spare<->dummy leaves the spare with the active's patch, the active
    // with the spare's old one, and the dummy handle as it was.
    MidiseqEngine* spare = mRetiredEngine.load(std::memory_order_acquire) == nullptr
                             ? mSpare.exchange(nullptr, std::memory_order_acq_rel)
                             : nullptr;
    if (spare)
    {
      MidiseqPatch* handle = mDummy;
      const bool moved = midiseq_engine_swap_patch(spare, &handle) == MIDISEQ_OK &&
                         midiseq_engine_swap_patch(mActive, &handle) == MIDISEQ_OK &&
                         midiseq_engine_swap_patch(spare, &handle) == MIDISEQ_OK;
      if (!moved) mStats.engineErrors.fetch_add(1, std::memory_order_relaxed);
      mRetiredEngine.store(mActive, std::memory_order_release);
      mActive = spare;
      mActiveFresh = true;
      ApplyControls(mActive, true);
    }
    else if (mOffline && midiseq_engine_reset(mActive) == MIDISEQ_OK)
    {
      // Offline only (Export, Freeze): the host waits for this block, so the
      // allocation reset makes can't cause a dropout, and the render may run
      // many restarts (loop passes) between two idle ticks, or with the main
      // thread busy. Without this every restart after the first would go
      // unseeded and offline would play other notes than real time (L8).
      // Reset keeps the patch, actions, voice and accent.
      mStats.offlineResets.fetch_add(1, std::memory_order_relaxed);
      mActiveFresh = true;
    }
    else
    {
      mStats.restartsUnseeded.fetch_add(1, std::memory_order_relaxed);
    }
  }
  if (midiseq_engine_start(mActive, beat, MIDISEQ_NONE) != MIDISEQ_OK)
  {
    mStats.engineErrors.fetch_add(1, std::memory_order_relaxed);
    return;
  }
  mStats.starts.fetch_add(1, std::memory_order_relaxed);
  mStarted = true;
  mActiveFresh = false;
  mStep = -1;
}

void EngineRunner::ReleaseAt(int32_t offset, bool panic)
{
  // 1. deferred note-offs were due before this point; everything else
  //    deferred belongs to a timeline that just ended
  int kept = 0;
  for (int i = 0; i < mPendingCount; i++)
  {
    const Pending& p = mPending[i];
    if (p.event.kind == MIDISEQ_EVENT_NOTE_OFF)
    {
      if (!Emit(p.event, offset)) mPending[kept++] = {p.event, true};
    }
    else
    {
      mStats.droppedEvents.fetch_add(1, std::memory_order_relaxed);
    }
  }
  mPendingCount = kept;
  // 2. the engine's held notes. Stop needs every note-off to fit; the
  //    scratch holds kEngineEvents, far over the 4 a stop can need.
  if (mActive)
  {
    uint32_t written = 0;
    const MidiseqResult r =
      panic ? midiseq_engine_panic(mActive, 0., mScratch, kEngineEvents, &written)
            : midiseq_engine_stop(mActive, 0., mScratch, kEngineEvents, &written);
    if (r != MIDISEQ_OK) mStats.engineErrors.fetch_add(1, std::memory_order_relaxed);
    for (uint32_t i = 0; i < written; i++)
      if (!Emit(mScratch[i], offset)) Defer(mScratch[i], true);
  }
  mStarted = false;
  // The step and dots end with the run: input from this sample on isn't on
  // the step before it. Kept as an offset, not by clearing mCarriedMark:
  // input earlier in this block (before a loop wrap's release) is still on
  // the carried step (StampInputs).
  if (mReleaseCount < kMaxReleases) mReleases[mReleaseCount++] = offset;
  else mReleases[kMaxReleases - 1] = offset;
  mDotsValid = false;
  mPlayingDots = 0xFFFFFFFFu;
  // 3. anything still owned that the engine no longer tracks
  bool fitted = true;
  for (int channel = 0; channel < 16 && mSoundingTotal > 0; channel++)
  {
    for (int note = 0; note < 128; note++)
    {
      if (mOwners[channel][note] == 0) continue;
      if (OutFree() <= 0) { fitted = false; break; }
      mStats.forcedNoteOffs.fetch_add(1, std::memory_order_relaxed);
      mOwners[channel][note] = 0;
      mSoundingTotal--;
      Push(offset, static_cast<uint8_t>(0x80 | channel), static_cast<uint8_t>(note), 0);
    }
  }
  mReleaseOwed = !fitted || mPendingCount > 0;
}

// === Process thread: events =================================================

void EngineRunner::FlushPending(const TransportSegment& segment, double beatsPerSample)
{
  int kept = 0;
  const int count = mPendingCount;
  mPendingCount = 0;  // Place/Defer below append to the front again
  for (int i = 0; i < count; i++)
  {
    const Pending p = mPending[i];
    if (p.immediate)
    {
      if (!Emit(p.event, segment.from)) mPending[kept++] = p;
      continue;
    }
    mPendingCount = kept;
    Place(p.event, segment, beatsPerSample);
    kept = mPendingCount;
  }
  mPendingCount = kept;
}

void EngineRunner::RenderSegment(const TransportSegment& segment, double beatsPerSample,
                                 uint32_t& budget)
{
  if (!mActive || !mStarted) return;
  const double end = segment.beat + (segment.to - segment.from) * beatsPerSample;
  for (;;)
  {
    MidiseqCapacity capacity{};
    midiseq_engine_capacity(mActive, &capacity);
    // every rendered event goes out or into the pending list, so the render
    // may produce only as many as both can still take, less the release reserve
    int room = OutFree() + (kPendingEvents - mPendingCount) - kReleaseReserve;
    if (room > static_cast<int>(kEngineEvents)) room = static_cast<int>(kEngineEvents);
    if (budget == 0 || room < static_cast<int>(capacity.events_per_unit) || room <= 0)
    {
      mStats.overloadBlocks.fetch_add(1, std::memory_order_relaxed);
      return;
    }
    MidiseqRender render{};
    const MidiseqResult r = midiseq_engine_render(mActive, end, budget, mScratch,
                                                  static_cast<uint32_t>(room), &render);
    if (r < 0)
    {
      mStats.engineErrors.fetch_add(1, std::memory_order_relaxed);
      return;
    }
    budget = render.spent >= budget ? 0 : budget - render.spent;
    for (uint32_t i = 0; i < render.written; i++) Place(mScratch[i], segment, beatsPerSample);
    if (r == MIDISEQ_OK) return;
    if (render.spent == 0 && render.written == 0)
    {
      mStats.overloadBlocks.fetch_add(1, std::memory_order_relaxed);
      return;
    }
  }
}

void EngineRunner::Place(const MidiseqEvent& event, const TransportSegment& segment,
                         double beatsPerSample)
{
  const double position = (event.beat - segment.beat) / beatsPerSample;
  const double sample = std::floor(position + kBoundaryEpsilon);
  if (sample >= static_cast<double>(segment.to - segment.from))
  {
    // at or past this segment's end: the next block's (exact boundary
    // events and anything after); a loop wrap's release drops all but offs
    Defer(event, false);
    return;
  }
  int32_t offset = segment.from;
  if (sample > 0.) offset += static_cast<int32_t>(sample);
  if (position < -kBoundaryEpsilon) mStats.lateEvents.fetch_add(1, std::memory_order_relaxed);
  // keep the reserve for note-offs; anything else waits
  const int needed = event.kind == MIDISEQ_EVENT_NOTE_OFF ? 1 : kReleaseReserve + 1;
  if (OutFree() < needed || !Emit(event, offset))
  {
    mStats.lateEvents.fetch_add(1, std::memory_order_relaxed);
    Defer(event, false);
  }
}

bool EngineRunner::Defer(const MidiseqEvent& event, bool immediate)
{
  // RenderSegment sizes each render so this can't fill; a release's
  // overflow (at most a few note-offs) lands in the reserve it keeps
  if (mPendingCount >= kPendingEvents) return false;
  mPending[mPendingCount++] = {event, immediate};
  mStats.deferredEvents.fetch_add(1, std::memory_order_relaxed);
  return true;
}

bool EngineRunner::Emit(const MidiseqEvent& e, int32_t offset, uint8_t owner)
{
  const uint8_t channel = static_cast<uint8_t>((e.channel >= 1 && e.channel <= 16 ? e.channel : 1) - 1);
  const bool silenced = e.voice < 4 && (mSilenced & (1u << e.voice)) != 0;
  if (owner == 0) owner = static_cast<uint8_t>(1u << (e.voice < 4 ? e.voice : 0));
  switch (e.kind)
  {
    case MIDISEQ_EVENT_NOTE_ON:
    {
      if (silenced)
      {
        mStats.filteredEvents.fetch_add(1, std::memory_order_relaxed);
        return true;
      }
      const uint8_t note = Clamp7(e.value);
      uint8_t velocity = Clamp7(e.velocity);
      if (velocity == 0) velocity = 1;  // velocity 0 would be a note-off
      uint8_t& owners = mOwners[channel][note];
      const uint64_t at = mClock + static_cast<uint64_t>(offset);
      // AllOutDedupe.noteOn, owner for voice, sample for time
      if (owners == 0)
      {
        if (OutFree() < 1) return false;
        owners = owner;
        mOnSample[channel][note] = at;
        mSoundingTotal++;
        Push(offset, static_cast<uint8_t>(0x90 | channel), note, velocity);
      }
      else if (mOnSample[channel][note] == at && (owners & owner) == 0)
      {
        // two owners starting the key together: one note-on
        owners |= owner;
        mStats.dedupedNoteOns.fetch_add(1, std::memory_order_relaxed);
      }
      else
      {
        // a held key started again: note-off first, so the instrument sees
        // a new note and the key's one note-off later still matches
        if (OutFree() < 2) return false;
        owners |= owner;
        mOnSample[channel][note] = at;
        mStats.retriggers.fetch_add(1, std::memory_order_relaxed);
        Push(offset, static_cast<uint8_t>(0x80 | channel), note, 0);
        Push(offset, static_cast<uint8_t>(0x90 | channel), note, velocity);
      }
      return true;
    }
    case MIDISEQ_EVENT_NOTE_OFF:
    {
      const uint8_t note = Clamp7(e.value);
      uint8_t& owners = mOwners[channel][note];
      // AllOutDedupe.noteOff: only the last owner's note-off goes out
      if ((owners & owner) == 0)
      {
        mStats.orphanNoteOffs.fetch_add(1, std::memory_order_relaxed);
        return true;
      }
      if (owners != owner)
      {
        owners = static_cast<uint8_t>(owners & ~owner);
        return true;
      }
      if (OutFree() <= 0) return false;
      owners = 0;
      mSoundingTotal--;
      Push(offset, static_cast<uint8_t>(0x80 | channel), note, 0);
      return true;
    }
    case MIDISEQ_EVENT_PROGRAM:
      // never sent: no synth, no instrument set-up (EngineRunner.h)
      mStats.filteredEvents.fetch_add(1, std::memory_order_relaxed);
      return true;
    case MIDISEQ_EVENT_CC:
    {
      if (e.detail == MIDISEQ_CC_SOURCE_MODULATION && !mSendMod)
      {
        mStats.filteredEvents.fetch_add(1, std::memory_order_relaxed);
        return true;
      }
      if (OutFree() <= 0) return false;
      const uint8_t number = static_cast<uint8_t>(e.number & 0x7F);
      // which CC numbers went out, for the L4 qualification rows (a lock-free
      // OR; the report lists them)
      mStats.ccNumbersSent[number >> 5].fetch_or(1u << (number & 31), std::memory_order_relaxed);
      Push(offset, static_cast<uint8_t>(0xB0 | channel), number, Clamp7(e.value));
      return true;
    }
    case MIDISEQ_EVENT_STEP:
    {
      mStep = e.number;
      // voice_dots[v]: the dot voice v is on at this step (header: STEP)
      mVoiceDots = static_cast<uint32_t>(e.voice_dots[0]) | static_cast<uint32_t>(e.voice_dots[1]) << 8 |
                   static_cast<uint32_t>(e.voice_dots[2]) << 16 |
                   static_cast<uint32_t>(e.voice_dots[3]) << 24;
      mDotsValid = true;
      // the step mark input is stamped against (StampInputs)
      const StepMark mark = {offset, static_cast<int32_t>(e.number), e.beat};
      if (mMarkCount < kMaxMarks) mMarks[mMarkCount++] = mark;
      else mMarks[kMaxMarks - 1] = mark;
      return true;
    }
    case MIDISEQ_EVENT_DOT:
      if (e.voice < 4)
      {
        const uint32_t shift = 8u * e.voice;
        mPlayingDots = (mPlayingDots & ~(0xFFu << shift)) | static_cast<uint32_t>(e.number) << shift;
      }
      return true;
    default:
      return true;
  }
}

void EngineRunner::Push(int32_t offset, uint8_t status, uint8_t data1, uint8_t data2)
{
  mUsedChannels = static_cast<uint16_t>(mUsedChannels | (1u << (status & 0x0F)));
  mOut[mOutCount++] = {offset, status, data1, data2};
}

void EngineRunner::SendAllNotesOff(int32_t offset)
{
  for (int channel = 0; channel < 16 && mAllNotesOffOwed; channel++)
  {
    if (!(mAllNotesOffOwed & (1u << channel))) continue;
    if (OutFree() <= 0) return;  // the rest at the next block's start
    // straight to the list: not a use of the channel
    mOut[mOutCount++] = {offset, static_cast<uint8_t>(0xB0 | channel), 123, 0};
    mAllNotesOffOwed = static_cast<uint16_t>(mAllNotesOffOwed & ~(1u << channel));
    mStats.allNotesOffSent.fetch_add(1, std::memory_order_relaxed);
  }
}

// === Process thread: audition and input =====================================

void EngineRunner::TakeAudition(bool sequencing)
{
  uint32_t ready = 1;
  if (!mAuditionSlot.compare_exchange_strong(ready, 3, std::memory_order_acq_rel)) return;
  if (sequencing)
  {
    mStats.auditionsRefused.fetch_add(1, std::memory_order_relaxed);
    mAuditionSlot.store(0, std::memory_order_release);
    return;
  }
  if (mAuditioning) EndAudition(0);  // the new one replaces it
  const int count = mAuditionSharedCount;
  for (int i = 0; i < count; i++) mAudition[i] = mAuditionShared[i];
  mAuditionCount = count;
  mAuditionLength = mAuditionSharedLength;
  mAuditionSlot.store(0, std::memory_order_release);
  mAuditionNext = 0;
  mAuditionBeat = 0.;
  mAuditioning = true;
  mStats.auditionsStarted.fetch_add(1, std::memory_order_relaxed);
}

void EngineRunner::RenderAudition(int frames, double beatsPerSample)
{
  const double end = mAuditionBeat + frames * beatsPerSample;
  while (mAuditionNext < mAuditionCount)
  {
    const MidiseqEvent& e = mAudition[mAuditionNext];
    // anything at or past the length is cut: EndAudition releases its notes
    if (e.beat >= end || e.beat >= mAuditionLength) break;
    const double sample = std::floor((e.beat - mAuditionBeat) / beatsPerSample + kBoundaryEpsilon);
    int32_t offset = sample > 0. ? static_cast<int32_t>(sample) : 0;
    if (offset >= frames) offset = frames - 1;
    const int needed = e.kind == MIDISEQ_EVENT_NOTE_OFF ? 1 : kReleaseReserve + 1;
    const uint8_t owner = static_cast<uint8_t>(0x10u << (e.voice < 4 ? e.voice : 0));
    if (OutFree() < needed || !Emit(e, offset, owner))
    {
      mStats.lateEvents.fetch_add(1, std::memory_order_relaxed);
      break;  // the rest from the next block's start
    }
    mAuditionNext++;
  }
  if (mAuditionLength < end)
  {
    const double sample = std::floor((mAuditionLength - mAuditionBeat) / beatsPerSample + kBoundaryEpsilon);
    int32_t offset = sample > 0. ? static_cast<int32_t>(sample) : 0;
    if (offset >= frames) offset = frames - 1;
    EndAudition(offset);
  }
  else
  {
    mAuditionBeat = end;
  }
}

void EngineRunner::EndAudition(int32_t offset)
{
  if (mAuditioning) mStats.auditionsEnded.fetch_add(1, std::memory_order_relaxed);
  mAuditioning = false;
  mAuditionCount = 0;
  mAuditionNext = 0;
  // every key an audition owner holds: its note-off once no engine voice
  // holds it too (a note-off owed when out of room, retried next block)
  bool fitted = true;
  for (int channel = 0; channel < 16 && mSoundingTotal > 0; channel++)
  {
    for (int note = 0; note < 128; note++)
    {
      uint8_t& owners = mOwners[channel][note];
      if ((owners & kAuditionOwners) == 0) continue;
      if ((owners & ~kAuditionOwners) != 0)
      {
        owners = static_cast<uint8_t>(owners & ~kAuditionOwners);
        continue;
      }
      if (OutFree() <= 0)
      {
        fitted = false;
        continue;
      }
      owners = 0;
      mSoundingTotal--;
      Push(offset, static_cast<uint8_t>(0x80 | channel), static_cast<uint8_t>(note), 0);
    }
  }
  mAuditionReleaseOwed = !fitted;
}

void EngineRunner::QueueInput(int32_t offset, uint8_t status, uint8_t data1, uint8_t data2)
{
  // Notes and CCs: what the browser's MIDIInput hands its listeners (sync
  // messages aside, which the host owns). Pitch bend, aftertouch, program
  // and the pinned iPlug2's out-of-range CC numbers (it maps the VST3
  // program-change controller, 130, to a CC) are counted, not forwarded.
  const uint8_t kind = status & 0xF0;
  const bool known = kind == 0x80 || kind == 0x90 || kind == 0xB0;
  if (!known || data1 > 127 || data2 > 127)
  {
    mStats.inputIgnored.fetch_add(1, std::memory_order_relaxed);
    return;
  }
  if (mInputCount >= kMaxBlockInputs)
  {
    mStats.inputOverflow.fetch_add(1, std::memory_order_relaxed);
    return;
  }
  mInput[mInputCount++] = {offset > 0 ? offset : 0, status, data1, data2};
}

void EngineRunner::StampInputs(const TransportPlan& plan)
{
  // iPlug2 delivers the host's CCs (parameter changes, IMidiMapping) before
  // its note events, whatever their offsets: put them back in time order
  for (int i = 1; i < mInputCount; i++)
  {
    const MidiOut item = mInput[i];
    int j = i - 1;
    while (j >= 0 && mInput[j].offset > item.offset)
    {
      mInput[j + 1] = mInput[j];
      j--;
    }
    mInput[j + 1] = item;
  }
  const uint64_t epoch = mStats.epoch.load(std::memory_order_relaxed);
  for (int i = 0; i < mInputCount; i++)
  {
    const MidiOut& m = mInput[i];
    int segment = -1;
    for (int s = 0; s < plan.segmentCount; s++)
      if (m.offset >= plan.segments[s].from && m.offset < plan.segments[s].to) segment = s;
    // the step sounding at the message's sample: the last mark at or before
    // it (the carried one counts as before this block), unless a release
    // fell after that mark and at or before the message (a stop, seek or
    // loop wrap ended that step; a release and a mark on one sample are a
    // restart, the mark after the release)
    StepMark mark = mCarriedMark;
    mark.offset = -1;
    for (int k = 0; k < mMarkCount; k++)
      if (mMarks[k].offset <= m.offset) mark = mMarks[k];
    for (int r = 0; r < mReleaseCount; r++)
      if (mReleases[r] <= m.offset && mReleases[r] > mark.offset) mark.step = -1;
    InputEvent event{};
    event.status = m.status;
    event.data1 = m.data1;
    event.data2 = m.data2;
    event.epoch = epoch;
    if (segment >= 0)
    {
      const TransportSegment& seg = plan.segments[segment];
      event.beat = seg.beat + (m.offset - seg.from) * plan.beatsPerSample;
    }
    event.sequencing = segment >= 0 && mark.step >= 0;
    event.step = static_cast<int8_t>(event.sequencing ? mark.step : -1);
    event.beatInStep = event.sequencing && event.beat > mark.beat ? event.beat - mark.beat : 0.;
    const bool note = (m.status & 0xF0) != 0xB0;
    if (!mInputRing.Push(event))
      mStats.inputOverflow.fetch_add(1, std::memory_order_relaxed);
    else
      (note ? mStats.inputNotes : mStats.inputCCs).fetch_add(1, std::memory_order_relaxed);
  }
  mInputCount = 0;
  // what the next block's input before its first mark is on: this block's
  // last mark, or the one carried in, unless a release came after it
  StepMark last = mCarriedMark;
  last.offset = -1;
  if (mMarkCount > 0) last = mMarks[mMarkCount - 1];
  for (int r = 0; r < mReleaseCount; r++)
    if (mReleases[r] > last.offset) last.step = -1;
  if (!mStarted) last.step = -1;
  mCarriedMark = last;
}

}  // namespace puncher
