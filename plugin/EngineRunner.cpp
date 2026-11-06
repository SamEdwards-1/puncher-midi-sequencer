// The engine on the process thread (#427, #428); the contract is in
// EngineRunner.h.
//
// Sections: === Control side === · === Process thread: block === ·
// === Process thread: controls and host parameters (#430) === ·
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
// A render split at a host parameter point (#430) stops this many beats
// short of the point: midiseq_engine_render includes events at its target
// beat, and an event on the point's sample must hear the new value.
constexpr double kSplitEpsilonBeats = 1e-9;

uint8_t Clamp7(double value)
{
  if (!(value > 0.)) return 0;
  if (value >= 127.) return 127;
  return static_cast<uint8_t>(std::lround(value));
}

// Whether a note-off may go ahead of `other` on the same sample (#455). A DAW
// recording the plug-in from another track may merge its channels (Live
// does): a note-off after another channel's note-on of the same key would
// close the new note there, recorded zero-length. So a note-off passes
// note-ons on other channels, and on its channel note-ons of other keys.
// It never passes its own key's note-on on its channel (a zero-length note:
// passing would leave the key stuck), nor another note-off (their order
// stays), nor a CC on its channel that changes what a note-off does: sustain
// 64, sostenuto 66, hold 69, and the channel-mode messages 120-127 (All Notes
// Off, Reset All Controllers, ...). It passes other CCs on its channel: the
// engine sends a voice's random-mod CC on channel 1 right after its note-on,
// which would otherwise keep channel 1's note-off behind it.
// The voices an mOwners byte names: bits 0..3 the engine's, 4..7 an audition's.
uint8_t OwnerVoices(uint8_t owners)
{
  return static_cast<uint8_t>((owners | owners >> 4) & 0x0F);
}

bool OffMayPass(const MidiOut& off, const MidiOut& other)
{
  const uint8_t kind = other.status & 0xF0;
  const bool sameChannel = (other.status & 0x0F) == (off.status & 0x0F);
  if (kind == 0x90) return !sameChannel || other.data1 != off.data1;
  if (kind == 0xB0)
  {
    const uint8_t cc = other.data1;
    return !sameChannel || !(cc == 64 || cc == 66 || cc == 69 || cc >= 120);
  }
  return false;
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
  midiseq_engine_destroy(mRetiredEngine.exchange(nullptr));
  midiseq_patch_destroy(mPendingPatch.exchange(nullptr));
  MidiseqPatch* patch = nullptr;
  while (mRetiredPatches.Pop(patch)) midiseq_patch_destroy(patch);
}

MidiseqEngine* EngineRunner::CreateEngine(MidiseqPatch** patch, uint32_t seed)
{
  MidiseqEngineConfig config{};
  config.struct_size = sizeof(MidiseqEngineConfig);
  config.abi_version = MIDISEQ_ABI_VERSION;
  config.seed = seed;
  config.event_capacity = kEngineEvents;
  config.accent_amount = mCreateAccent;
  MidiseqEngine* engine = nullptr;
  if (midiseq_engine_create(&config, patch, &engine) != MIDISEQ_OK) return nullptr;
  return engine;
}

MidiseqResult EngineRunner::SubmitPatch(const uint8_t* bytes, size_t length, MidiseqError* error)
{
  MidiseqPatch* patch = nullptr;
  const MidiseqResult prepared = midiseq_patch_prepare(bytes, length, &patch, error);
  if (prepared != MIDISEQ_OK) return prepared;
  const MidiseqResult submitted = SubmitPrepared(patch);
  midiseq_patch_destroy(patch);  // NULL once taken
  return submitted;
}

MidiseqResult EngineRunner::SubmitPrepared(MidiseqPatch*& patch)
{
  if (!patch) return MIDISEQ_ERR_NULL;
  if (mCreated)
  {
    // An engine the process thread hasn't adopted yet (the first, or a
    // restore's) takes the edit here, on this side, before it is handed over
    // again. Through the patch slot instead, a process thread that read the
    // engine slot empty just before the restore landed could take the edit
    // in that same AdoptPending and swap it into the engine being replaced:
    // the edit lost, the restored patch playing while the bridge acked it.
    // While the engine is reclaimed here the process thread sees no pending
    // engine; a loan it makes meanwhile is of the old engine, which
    // TakeRuntimeExport refuses (mLatestEngine).
    if (MidiseqEngine* pending = mPendingEngine.exchange(nullptr, std::memory_order_acq_rel))
    {
      const MidiseqResult swapped = midiseq_engine_swap_patch(pending, &patch);
      mPendingEngine.store(pending, std::memory_order_release);
      if (swapped != MIDISEQ_OK) return swapped;  // `patch` untouched: still the caller's
      midiseq_patch_destroy(patch);               // the engine's previous patch
      patch = nullptr;
      return MIDISEQ_OK;
    }
    // A patch the process thread never took is replaced, and freed here.
    midiseq_patch_destroy(mPendingPatch.exchange(patch, std::memory_order_acq_rel));
    patch = nullptr;
    return MIDISEQ_OK;
  }
  // First patch: the engine, at the seed, handed over whole. On failure
  // `patch` is still the caller's (create leaves it on error).
  MidiseqEngine* engine = CreateEngine(&patch, mSeed);
  if (!engine) return MIDISEQ_ERR_ALLOCATION;
  mPendingEngine.store(engine, std::memory_order_release);
  mLatestEngine = engine;
  mCreated = true;
  return MIDISEQ_OK;
}

MidiseqResult EngineRunner::SubmitRestore(MidiseqPatch*& patch, MidiseqSnapshot*& snapshot,
                                          uint32_t seed)
{
  if (!patch) return MIDISEQ_ERR_NULL;
  // A new engine at the restored seed, not a reseed of the old one: the ABI
  // has no reseed, and nothing of the previous project's runtime survives.
  MidiseqEngine* engine = CreateEngine(&patch, seed);
  if (!engine) return MIDISEQ_ERR_ALLOCATION;
  if (snapshot)
  {
    // Adopted here, before the handoff, while this thread still owns the
    // engine: one slot carries engine, patch and runtime together, so the
    // process thread can never apply the snapshot to the engine it replaces.
    // A new engine holds no note, so the swap can't be refused; the handle
    // comes back holding the new engine's initial state.
    if (midiseq_engine_swap_snapshot(engine, &snapshot) != MIDISEQ_OK)
    {
      midiseq_engine_destroy(engine);
      return MIDISEQ_ERR_STATE;
    }
    midiseq_snapshot_destroy(snapshot);
    snapshot = nullptr;
  }
  // An edit the process thread hasn't taken belongs to the project being
  // replaced: dropped. One it took already applied to the old engine.
  midiseq_patch_destroy(mPendingPatch.exchange(nullptr, std::memory_order_acq_rel));
  // An engine never taken (the first one, or an earlier restore) is ours again.
  midiseq_engine_destroy(mPendingEngine.exchange(engine, std::memory_order_acq_rel));
  mLatestEngine = engine;
  mSeed = seed;
  mCreated = true;
  return MIDISEQ_OK;
}

// The seqlock word both ways (#430): actions | muted << 4 | (solo + 1) << 8
// | selectedVoice << 11; the accent travels beside it as a double.
uint32_t PackLive(const LiveControls& c)
{
  return (c.actions & kAllActions) | static_cast<uint32_t>(c.mutedMask & 0x0Fu) << 4 |
         static_cast<uint32_t>((c.solo + 1) & 7) << 8 |
         static_cast<uint32_t>(c.selectedVoice & 3u) << 11;
}

LiveControls UnpackLive(uint32_t word, double accent)
{
  LiveControls c;
  c.actions = static_cast<uint8_t>(word & kAllActions);
  c.mutedMask = static_cast<uint8_t>((word >> 4) & 0x0Fu);
  const int solo = static_cast<int>((word >> 8) & 7u) - 1;
  c.solo = static_cast<int8_t>(solo > 3 ? -1 : solo);
  c.selectedVoice = static_cast<uint8_t>((word >> 11) & 3u);
  c.accentAmount = accent;
  return c;
}

void EngineRunner::SetLive(const LiveControls& values, uint32_t fields)
{
  fields &= kAllLiveFields;
  if (!fields) return;
  if (fields & (1u << kParamAccent)) mCreateAccent = values.accentAmount;
  // seqlock, one writer: odd while the two values change. The fields are
  // OR-ed in after the values, so the process thread never takes a field
  // before its value; it may take a newer value for an older field, which
  // is still the editor's latest word on that field.
  const uint32_t generation = mControlsGeneration.load(std::memory_order_relaxed);
  mControlsGeneration.store(generation + 1, std::memory_order_relaxed);
  std::atomic_thread_fence(std::memory_order_release);
  mControlsWord.store(PackLive(values), std::memory_order_relaxed);
  mControlsAccent.store(values.accentAmount, std::memory_order_relaxed);
  mControlsGeneration.store(generation + 2, std::memory_order_release);
  mControlFields.fetch_or(fields, std::memory_order_release);
}

bool EngineRunner::TakeHostChanges(LiveControls& values, uint32_t& fields)
{
  if (!mHostFields.load(std::memory_order_acquire)) return false;
  // the fields first, then the values: a block publishing in between only
  // makes the values newer (the latest as played), and its own fields wait
  // for the next call
  fields = mHostFields.exchange(0, std::memory_order_acq_rel);
  for (int attempt = 0; attempt < 1024; attempt++)
  {
    const uint32_t generation = mPlayedGeneration.load(std::memory_order_acquire);
    if (generation & 1u) continue;
    const uint32_t word = mPlayedWord.load(std::memory_order_relaxed);
    const double accent = mPlayedAccent.load(std::memory_order_relaxed);
    std::atomic_thread_fence(std::memory_order_acquire);
    if (mPlayedGeneration.load(std::memory_order_relaxed) != generation) continue;
    values = UnpackLive(word, accent);
    return fields != 0;
  }
  // the process thread kept writing: give the fields back for the next tick
  mHostFields.fetch_or(fields, std::memory_order_relaxed);
  return false;
}

void EngineRunner::SetSendModulationCCs(bool send)
{
  mSendModulationCCs.store(send, std::memory_order_relaxed);
}

void EngineRunner::SetVoiceFilter(int voice, int channel)
{
  const bool filter = voice >= 0 && voice < 4 && channel >= 1 && channel <= 16;
  mVoiceFilterWord.store(filter ? voice | (channel - 1) << 8 : -1, std::memory_order_release);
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

void EngineRunner::RequestRuntimeExport()
{
  uint32_t idle = kLoanNone;
  mLoan.compare_exchange_strong(idle, kLoanRequested, std::memory_order_acq_rel);
}

bool EngineRunner::TakeRuntimeExport(std::vector<uint8_t>& out, uint64_t& generation)
{
  // Lent -> exporting: from here the process thread can no longer take the
  // engine back (Process), so it stays untouched until the loan ends below.
  uint32_t lent = kLoanLent;
  if (!mLoan.compare_exchange_strong(lent, kLoanExporting, std::memory_order_acq_rel)) return false;
  MidiseqEngine* const engine = mLoanEngine.load(std::memory_order_relaxed);
  if (engine != mLatestEngine)
  {
    // Lent before a restore this side has since submitted (OnIdle adopts a
    // host restore before ServiceRuntime): the old project's runtime must
    // not be saved beside the restored document. Returned unexported; the
    // adoption moves the generation, so the next request lends the new one.
    mLoan.store(kLoanNone, std::memory_order_release);
    return false;
  }
  // snapshot_export is [control] (it allocates).
  MidiseqBytes* bytes = nullptr;
  const bool ok = midiseq_engine_snapshot_export(engine, &bytes, nullptr) == MIDISEQ_OK;
  if (ok)
  {
    const uint8_t* data = nullptr;
    size_t size = 0;
    midiseq_bytes_data(bytes, &data, &size);
    out.assign(data, data + size);
  }
  midiseq_bytes_destroy(bytes);
  generation = mLoanGeneration.load(std::memory_order_relaxed);
  mLoan.store(kLoanNone, std::memory_order_release);
  if (ok) mStats.runtimeExports.fetch_add(1, std::memory_order_relaxed);
  return ok;
}

void EngineRunner::Service()
{
  MidiseqPatch* patch = nullptr;
  while (mRetiredPatches.Pop(patch)) midiseq_patch_destroy(patch);
  midiseq_engine_destroy(mRetiredEngine.exchange(nullptr, std::memory_order_acq_rel));
}

// === Process thread: block ==================================================

void EngineRunner::AdoptPending()
{
  if (mPendingEngine.load(std::memory_order_relaxed))
  {
    // The first engine, or a restored one (#429). The engine it replaces goes
    // back through the one retired slot; while that is still full the
    // adoption waits, and so do patches behind it (they belong to the new
    // engine, not this one).
    if (mActive && mRetiredEngine.load(std::memory_order_acquire))
    {
      mStats.adoptionsDeferred.fetch_add(1, std::memory_order_relaxed);
      return;
    }
    MidiseqEngine* next = mPendingEngine.exchange(nullptr, std::memory_order_acq_rel);
    // Empty after all: SubmitPrepared reclaimed the pending engine between
    // the load above and this exchange, to give it an edit, and hands it
    // back shortly. Keep the active engine (retiring it here would leave
    // nothing playing) and look again next block.
    if (!next) return;
    if (mActive)
    {
      // A restore releases every held note, audition included, at the block
      // start; the old project's queued step goes with it. Playback carries
      // on from the host's position (as a patch adopted mid-play does), from
      // the restored seed.
      if (mAuditioning || mAuditionReleaseOwed) EndAudition(0);
      ReleaseAt(0, false);
      mQueued.store(0, std::memory_order_relaxed);
      mRetiredEngine.store(mActive, std::memory_order_release);
      mStats.restoresAdopted.fetch_add(1, std::memory_order_relaxed);
    }
    mActive = next;
    mStarted = false;
    // a voice output's engine adopted mid-play joins at the next restart
    // (SetJoinAtRestart); mTransport is still the previous block's
    if (mJoinAtRestart.load(std::memory_order_relaxed) && mTransport.Playing()) mSuspended = true;
    mEngineControlsDirty = true;  // the new engine gets the controls as played
    mRuntimeGeneration.fetch_add(1, std::memory_order_relaxed);
  }
  if (!mActive) return;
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
      {
        mStats.patchesAdopted.fetch_add(1, std::memory_order_relaxed);
        mRuntimeGeneration.fetch_add(1, std::memory_order_relaxed);
      }
      else
        mStats.engineErrors.fetch_add(1, std::memory_order_relaxed);
      mRetiredPatches.Push(patch);  // the previous patch (or, on error, the refused one)
    }
  }
  ApplyEngineControls();
}

// === Process thread: controls and host parameters (#430) ===================

void EngineRunner::TakeControlEdits()
{
  const uint32_t fields = mControlFields.exchange(0, std::memory_order_acquire);
  if (!fields) return;
  const uint32_t generation = mControlsGeneration.load(std::memory_order_acquire);
  const uint32_t word = mControlsWord.load(std::memory_order_relaxed);
  const double accent = mControlsAccent.load(std::memory_order_relaxed);
  std::atomic_thread_fence(std::memory_order_acquire);
  if ((generation & 1u) || mControlsGeneration.load(std::memory_order_relaxed) != generation)
  {
    // mid-write: the fields wait for the next block (this thread never waits)
    mControlFields.fetch_or(fields, std::memory_order_relaxed);
    return;
  }
  const LiveControls edit = UnpackLive(word, accent);
  for (uint32_t id = 0; id < kHostParamCount; id++)
    if (fields & (1u << id)) SetLivePlain(mLive, id, LivePlain(edit, id));
  // the editor's accent is taken as sent (the browser rounds it already)
  if (fields & (1u << kParamAccent)) mLive.accentAmount = edit.accentAmount;
  if (fields & kFieldSelectedVoice) mLive.selectedVoice = edit.selectedVoice;
  if (fields & ((1u << kParamAccent) | kFieldSelectedVoice | 0x0Fu)) mEngineControlsDirty = true;
  UpdateSilenced();
  mStats.controlEdits.fetch_add(1, std::memory_order_relaxed);
}

void EngineRunner::UpdateSilenced()
{
  uint8_t silenced = mLive.mutedMask & 0x0F;
  if (mLive.solo >= 0 && mLive.solo < 4) silenced |= static_cast<uint8_t>(~(1u << mLive.solo) & 0x0Fu);
  mSilenced = silenced;
}

void EngineRunner::MirrorLive(const LiveControls& live)
{
  if (live.actions != mLive.actions || live.selectedVoice != mLive.selectedVoice ||
      live.accentAmount != mLive.accentAmount)
    mEngineControlsDirty = true;
  mLive = live;
  UpdateSilenced();
}

void EngineRunner::ApplyParam(const ParamPoint& point)
{
  if (LivePlain(mLive, point.id) != point.plain)
  {
    SetLivePlain(mLive, point.id, point.plain);
    if (point.id <= kParamTranspose || point.id == kParamAccent) mEngineControlsDirty = true;
    else UpdateSilenced();
  }
  // published even when unchanged: the control side compares with its own
  // view, which may still hold an editor value this point overrode
  mHostChangedFields |= 1u << point.id;
  mStats.paramChanges.fetch_add(1, std::memory_order_relaxed);
}

void EngineRunner::ApplyAllParams()
{
  while (mParamNext < mParamCount) ApplyParam(mParams[mParamNext++]);
  for (uint32_t id = 0; mLateParamMask && id < kHostParamCount; id++)
  {
    if (!(mLateParamMask & (1u << id))) continue;
    mLateParamMask &= ~(1u << id);
    ApplyParam({0, id, mLateParams[id]});
  }
  mParamCount = mParamNext = 0;
}

void EngineRunner::ApplyEngineControls()
{
  if (!mActive || !mEngineControlsDirty) return;
  MidiseqControls c{};
  c.struct_size = sizeof(MidiseqControls);
  c.present = kAllActions;
  c.values = static_cast<uint8_t>(mLive.actions & kAllActions);
  c.selected_voice = mLive.selectedVoice;
  c.has_accent = 1;
  c.accent_amount = mLive.accentAmount;
  if (midiseq_engine_set_controls(mActive, &c) != MIDISEQ_OK)
    mStats.engineErrors.fetch_add(1, std::memory_order_relaxed);
  mEngineControlsDirty = false;
  mRuntimeGeneration.fetch_add(1, std::memory_order_relaxed);  // actions, voice: in the runtime
}

void EngineRunner::PublishLive()
{
  if (!mHostChangedFields) return;
  const uint32_t generation = mPlayedGeneration.load(std::memory_order_relaxed);
  mPlayedGeneration.store(generation + 1, std::memory_order_relaxed);
  std::atomic_thread_fence(std::memory_order_release);
  mPlayedWord.store(PackLive(mLive), std::memory_order_relaxed);
  mPlayedAccent.store(mLive.accentAmount, std::memory_order_relaxed);
  mPlayedGeneration.store(generation + 2, std::memory_order_release);
  mHostFields.fetch_or(mHostChangedFields, std::memory_order_release);
  mHostChangedFields = 0;
}

void EngineRunner::QueueParam(int32_t offset, uint32_t id, double normalized)
{
  if (id >= kHostParamCount) return;
  const int plain = ParamPlain(id, normalized);
  if (mParamCount >= kMaxBlockParams)
  {
    // past the bound: the last value per parameter, applied at the block end
    mLateParams[id] = plain;
    mLateParamMask |= 1u << id;
    mStats.paramLate.fetch_add(1, std::memory_order_relaxed);
    return;
  }
  // insertion by offset, stable: the host gives each parameter's points in
  // order, one parameter after another
  int i = mParamCount++;
  if (offset < 0) offset = 0;
  while (i > 0 && mParams[i - 1].offset > offset)
  {
    mParams[i] = mParams[i - 1];
    i--;
  }
  mParams[i] = {offset, id, plain};
}

void EngineRunner::FlushParams()
{
  // as in Process: a lent engine is not touched; its controls wait (dirty)
  const uint32_t loan = mLoan.load(std::memory_order_acquire);
  const bool lent = loan == kLoanLent || loan == kLoanExporting;
  MidiseqEngine* const held = mActive;
  if (lent) mActive = nullptr;
  TakeControlEdits();
  ApplyAllParams();
  ApplyEngineControls();
  PublishLive();
  mActive = held;
}

void EngineRunner::RenderWithParams(const TransportSegment& segment, double beatsPerSample,
                                    uint32_t& budget)
{
  TransportSegment part = segment;
  while (mParamNext < mParamCount && mParams[mParamNext].offset < segment.to)
  {
    const int32_t at = mParams[mParamNext].offset > part.from ? mParams[mParamNext].offset : part.from;
    if (at > part.from)
    {
      // up to just short of the point's sample: the engine renders events at
      // its target beat too, and one exactly on the point belongs after it
      TransportSegment head = part;
      head.to = at;
      const double split = part.beat + (at - part.from) * beatsPerSample;
      RenderSegment(head, beatsPerSample, budget, split - kSplitEpsilonBeats);
      part.beat = split;
      part.from = at;
      part.restart = false;
      part.lead = 0.;  // the start sliver belongs to the head
      mStats.paramSplits.fetch_add(1, std::memory_order_relaxed);
    }
    // every point on this sample, then the engine hears the result once
    while (mParamNext < mParamCount && mParams[mParamNext].offset <= at)
      ApplyParam(mParams[mParamNext++]);
    ApplyEngineControls();
    // what the head deferred past its end lands in the rest of the segment,
    // after the change (a muted voice's note-on there is filtered)
    FlushPending(part, beatsPerSample);
  }
  RenderSegment(part, beatsPerSample, budget);
}

const HostTime& EngineRunner::OwnTime(const HostTime& host, int frames)
{
  // Own play (#473, EngineRunner.h): a clock of this runner's own while the
  // host is stopped, fed to HostTransport as if the host played it, so every
  // rule of host-follow (release before restart, sample placement, meter,
  // join gate) holds unchanged. Allocation-free: one HostTime member.
  const bool hostPlaying = host.hasContext && (host.state & HostTime::kPlaying);
  const bool ends = mArmed.load(std::memory_order_relaxed) ||
                    mPanicRequested.load(std::memory_order_relaxed) ||
                    mResetRequested.load(std::memory_order_relaxed);
  if (frames > 0)
  {
    const uint32_t command = mOwnCommand.exchange(0, std::memory_order_acquire);
    if (command == kOwnStop)
    {
      mOwnPlaying = false;
    }
    else if (command != 0)
    {
      if (hostPlaying || ends)
      {
        mStats.ownRefused.fetch_add(1, std::memory_order_relaxed);
      }
      else
      {
        // a Play while playing starts again from its step: a fresh start
        mTransport.Reset();
        mOwnPlaying = true;
        mOwnBeat = 0.;
        mOwnSamples = 0;
        mOwnFrom = static_cast<uint8_t>(command >> 8);
        mOwnFromRun = mOwnFrom;
        mOwnTempo = mOwnTempoShared.load(std::memory_order_relaxed);
        mOwnRuns++;
        mStats.ownStarts.fetch_add(1, std::memory_order_relaxed);
      }
    }
  }
  if (mOwnPlaying && (hostPlaying || ends))
  {
    // The host starting takes over: forget the own run so the host's first
    // block is a fresh start (release at 0, start at the host's beat) even
    // when its position happens to match. Arming, a panic or a reset end it.
    mOwnPlaying = false;
    if (hostPlaying)
    {
      mTransport.Reset();
      mStats.ownTakeovers.fetch_add(1, std::memory_order_relaxed);
    }
  }
  mStats.ownPlaying.store(mOwnPlaying, std::memory_order_relaxed);
  if (!mOwnPlaying)
  {
    mOwnFrom = MIDISEQ_NONE;
    return host;
  }
  const bool hostTempo = host.hasContext && (host.state & HostTime::kTempoValid) &&
                         std::isfinite(host.tempo) && host.tempo > 0.;
  double rate = host.hasContext && host.sampleRate > 0. ? host.sampleRate
                                                        : mSampleRate.load(std::memory_order_relaxed);
  if (!(rate > 0.)) rate = 44100.;
  mOwnTime = HostTime{};
  mOwnTime.hasContext = true;
  // the host's signature (#457), never its bar line or cycle: those are the
  // song's, and own play runs from beat 0
  mOwnTime.state = HostTime::kPlaying | HostTime::kTempoValid | HostTime::kProjectTimeMusicValid |
                   (host.hasContext ? host.state & HostTime::kTimeSigValid : 0u);
  mOwnTime.sampleRate = rate;
  mOwnTime.tempo = hostTempo ? host.tempo : mOwnTempo;
  mOwnTime.ppq = mOwnBeat;
  mOwnTime.projectTimeSamples = mOwnSamples;
  mOwnTime.timeSigNumerator = host.timeSigNumerator;
  mOwnTime.timeSigDenominator = host.timeSigDenominator;
  mStats.ownTempo.store(mOwnTime.tempo, std::memory_order_relaxed);
  if (frames > 0)
  {
    mOwnBeat += frames * mOwnTime.tempo / 60. / rate;
    mOwnSamples += frames;
  }
  return mOwnTime;
}

void EngineRunner::PlayOwn(int fromStep, double tempo)
{
  if (std::isfinite(tempo) && tempo > 0.) mOwnTempoShared.store(tempo, std::memory_order_relaxed);
  const uint32_t from = fromStep >= 0 && fromStep < 64 ? static_cast<uint32_t>(fromStep) : MIDISEQ_NONE;
  mOwnCommand.store(kOwnPlay | from << 8, std::memory_order_release);
}

void EngineRunner::StopOwn() { mOwnCommand.store(kOwnStop, std::memory_order_release); }

int EngineRunner::Process(const HostTime& hostTime, int frames, bool offline, MidiOut* out, int capacity)
{
  const HostTime& time = OwnTime(hostTime, frames);
  mOut = out;
  mOutCapacity = capacity < kMaxBlockEvents ? capacity : kMaxBlockEvents;
  mOutCount = 0;
  mPortCount = 0;
  mOffline = offline;
  mBlockFrames = frames;
  mStats.blocks.fetch_add(1, std::memory_order_relaxed);
  TakeControlEdits();  // the editor's, before this block's host points (#430)
  mSendMod = mSendModulationCCs.load(std::memory_order_relaxed);
  {
    const int32_t filter = mVoiceFilterWord.load(std::memory_order_acquire);
    mFilterVoice = filter < 0 ? -1 : (filter & 0xFF);
    mFilterChannel = filter < 0 ? 0 : (filter >> 8) & 0x0F;
  }
  mMarkCount = 0;
  mReleaseCount = 0;
  // The runtime-export loan (EngineRunner.h). A block that needs the engine
  // (offline, or the host playing) takes back a loan the control side hasn't
  // begun exporting, so a start never waits for OnIdle; the request stands
  // and the next stopped block lends again. Offline waits out an export in
  // progress (a bounded few microseconds on the control side, which runs on
  // its own; the host waits for an offline render anyway). In real time an
  // export in progress hides the engine for this block: nothing adopts,
  // starts, renders or stops (counted as loanDelayedBlocks). It was lent
  // stopped with no note held.
  uint32_t loan = mLoan.load(std::memory_order_acquire);
  if (loan == kLoanLent && (offline || (time.state & HostTime::kPlaying)) &&
      mLoan.compare_exchange_strong(loan, kLoanRequested, std::memory_order_acq_rel))
    loan = kLoanRequested;
  if (offline)
    while (loan == kLoanExporting)
    {
      std::this_thread::yield();
      loan = mLoan.load(std::memory_order_acquire);
    }
  const bool lent = loan == kLoanLent || loan == kLoanExporting;
  MidiseqEngine* const held = mActive;
  if (lent) mActive = nullptr;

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
    // VST3's parameter flush: the points apply now (no render to split)
    ApplyAllParams();
    if (!lent) ApplyEngineControls();
    Finish();
    mActive = held;
    return 0;
  }
  if (!lent) AdoptPending();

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
  mLastBlock.playing = mTransport.Playing();
  mLastBlock.restarted = (ev & (kTransportStarted | kTransportSeek | kTransportLoopJump)) != 0;
  mLastBlock.startBeat = plan.startBeat;
  mLastBlock.endBeat = plan.endBeat;
  // A voice output joins only a run its main starts too (SetJoinGate). The
  // tolerance is HostTransport's: within it, two positions are one.
  bool joinable = true;
  if (mJoinAtRestart.load(std::memory_order_relaxed) && mJoinGateValid && mJoinGate.playing)
  {
    const double tolerance = HostTransport::kJumpToleranceSamples * plan.beatsPerSample;
    if (std::fabs(mJoinGate.startBeat - plan.startBeat) <= tolerance)
      joinable = mJoinGate.restarted;  // the main ran this block first
    else if (std::fabs(mJoinGate.endBeat - plan.startBeat) <= tolerance)
      joinable = false;  // the main runs it next, carrying on from here
    // else out of step with the main (a host running tracks ahead): the
    // host's own start or jump stands
  }

  // Armed (#472, SetArmed): the sequence sits out the host's play, so the
  // host playing isn't sequencing and an audition may sound.
  const bool armed = mArmed.load(std::memory_order_relaxed);

  // Audition first: it ends before anything the transport does releases, so
  // its notes are its own note-offs, never counted as forced. It only plays
  // while the engine isn't sequencing (the browser starts none while playing).
  const bool transportRunning = plan.segmentCount > 0 && !armed;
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
    mPanicsApplied++;
    mQueued.store(0, std::memory_order_relaxed);
    mAllNotesOffOwed |= mUsedChannels;
    mUsedChannels = 0;
  }
  if (mAllNotesOffOwed) SendAllNotesOff(0);
  // A voice output with no live main (SetDetached, #464): its notes off now,
  // and nothing starts. Attached again mid-play it waits for a restart; at
  // a stop or in the pre-roll it plays from the next start.
  if (mDetached)
  {
    if (mStarted || mSoundingTotal > 0 || mPendingCount > 0) ReleaseAt(0, false);
    mSuspended = true;
    mWasDetached = true;
  }
  else if (mWasDetached)
  {
    mWasDetached = false;
    mSuspended = plan.segmentCount > 0 && !plan.segments[0].restart;
  }
  // Armed (#472): as detached, notes off and nothing starts. Disarmed, it
  // joins where the host is (the segment loop starts a stopped engine that
  // isn't suspended), as after a seek: a new epoch, and a restart its voice
  // outputs may join (their join gate). A voice output joins only if its
  // main rejoined on this block (joinable), else at the next restart: run
  // after its main reads the main's disarm a block late (README "Voice
  // outputs"). A panic while armed doesn't outlast the take.
  if (armed)
  {
    if (mStarted || mSoundingTotal > 0 || mPendingCount > 0) ReleaseAt(0, false);
    mSuspended = true;
    mWasArmed = true;
  }
  else if (mWasArmed)
  {
    mWasArmed = false;
    mSuspended = mDetached || (mJoinAtRestart.load(std::memory_order_relaxed) && !joinable);
    if (plan.segmentCount > 0 && !mSuspended)
    {
      mStats.epoch.fetch_add(1, std::memory_order_acq_rel);
      mLastBlock.restarted = true;
    }
  }
  // A restart in the first segment is a discontinuity at the block start,
  // even when pre-roll moved the segment's first sample later.
  const bool releaseFirst = plan.release || mReleaseOwed ||
                            (plan.segmentCount > 0 && plan.segments[0].restart);
  if (releaseFirst) ReleaseAt(0, false);
  else if (plan.segmentCount > 0) FlushPending(plan.segments[0], plan.beatsPerSample);

  // The host's time signature for paces counted in bars (#457), before this
  // block renders: it re-times a bar-paced step the change landed on. Every
  // block, so an engine adopted or restarted since has it too (an unchanged
  // meter is a no-op); start and reset keep it.
  const MeterPlan meter = mMeter.Follow(time, plan);
  mStats.meterNumerator.store(meter.numerator, std::memory_order_relaxed);
  mStats.meterDenominator.store(meter.denominator, std::memory_order_relaxed);
  mStats.meterAnchor.store(meter.anchor, std::memory_order_relaxed);
  mStats.meterBar.store(meter.bar, std::memory_order_relaxed);
  if (mActive &&
      midiseq_engine_set_host_meter(mActive, meter.numerator, meter.denominator, meter.anchor,
                                    plan.segmentCount > 0 ? plan.segments[0].beat : 0.) !=
        MIDISEQ_OK)
    mStats.engineErrors.fetch_add(1, std::memory_order_relaxed);

  uint32_t budget = offline ? 0xFFFFFFFFu : kRealtimeUnitBudget;
  for (int i = 0; i < plan.segmentCount; i++)
  {
    const TransportSegment& segment = plan.segments[i];
    if (segment.restart)
    {
      if (i > 0) ReleaseAt(segment.from, false);  // the loop wrap's sample
      // a loop wrap inside the block is the host's for every track
      mSuspended = mDetached || armed || (i == 0 && !joinable);
      if (!mSuspended) Start(segment.beat - segment.lead);
    }
    else if (!mStarted && !mSuspended)
    {
      // engine adopted mid-play, or the play head crossed beat 0
      Start(segment.beat - segment.lead);
    }
    if (i == 0)
    {
      // a queued step belongs to the epoch it was queued in
      if (const uint64_t queued = mQueued.exchange(0, std::memory_order_acquire))
      {
        if ((queued >> 8) - 1 == mStats.epoch.load(std::memory_order_relaxed) && mActive && mStarted &&
            midiseq_engine_queue(mActive, static_cast<uint8_t>(queued & 0xFF)) == MIDISEQ_OK)
        {
          mStats.queuedApplied.fetch_add(1, std::memory_order_relaxed);
          mQueuedApplied++;
          mLastQueuedStep = static_cast<uint8_t>(queued & 0xFF);
        }
        else
          mStats.queuedStale.fetch_add(1, std::memory_order_relaxed);
      }
    }
    RenderWithParams(segment, plan.beatsPerSample, budget);
  }
  // points after the last segment, or in a stopped block: at the block end
  ApplyAllParams();
  ApplyEngineControls();
  if (mAuditioning) RenderAudition(frames, plan.beatsPerSample);
  StampInputs(plan);
  Finish();
  if (lent)
  {
    // the host played while an export was running: the start waits for the
    // engine (the next block starts it from the host's position), counted
    if (plan.segmentCount > 0) mStats.loanDelayedBlocks.fetch_add(1, std::memory_order_relaxed);
    mActive = held;
  }
  else
  {
    Lend();
  }
  mClock += static_cast<uint64_t>(frames);
  return mOutCount;
}

void EngineRunner::Lend()
{
  // Only at the end of a real-time block that left the engine stopped (no
  // note held: every stop released them), with nothing waiting to be
  // adopted. Offline blocks never lend: a render must not wait for the UI.
  if (!mActive || mStarted || mOffline || mLoan.load(std::memory_order_relaxed) != kLoanRequested ||
      mPendingEngine.load(std::memory_order_acquire) || mPendingPatch.load(std::memory_order_acquire))
    return;
  mLoanEngine.store(mActive, std::memory_order_relaxed);
  mLoanGeneration.store(mRuntimeGeneration.load(std::memory_order_relaxed),
                        std::memory_order_relaxed);
  mLoan.store(kLoanLent, std::memory_order_release);
}

int EngineRunner::ReleaseForBypass(MidiOut* out, int capacity)
{
  // as in Process: a lent engine is not touched (it holds no note)
  const uint32_t loan = mLoan.load(std::memory_order_acquire);
  const bool lent = loan == kLoanLent || loan == kLoanExporting;
  MidiseqEngine* const held = mActive;
  if (lent) mActive = nullptr;
  mOut = out;
  mOutCapacity = capacity < kMaxBlockEvents ? capacity : kMaxBlockEvents;
  mOutCount = 0;
  mPortCount = 0;
  mStats.bypassedBlocks.fetch_add(1, std::memory_order_relaxed);
  // bypassed, own play ends (#473) as the host's run is forgotten
  mOwnPlaying = false;
  mOwnFrom = MIDISEQ_NONE;
  mOwnCommand.store(0, std::memory_order_relaxed);
  mStats.ownPlaying.store(false, std::memory_order_relaxed);
  if (mTransport.Playing()) mStats.epoch.fetch_add(1, std::memory_order_acq_rel);
  mTransport.Reset();
  mLastBlock = BlockPosition{};
  // bypassed, the plug-in is off: input that came with the block isn't
  // recorded, and an audition ends with the sequence's notes
  mStats.inputDiscarded.fetch_add(static_cast<uint64_t>(mInputCount), std::memory_order_relaxed);
  mInputCount = 0;
  if (mAuditioning || mAuditionReleaseOwed) EndAudition(0);
  ReleaseAt(0, false);
  mCarriedMark.step = -1;  // no StampInputs follows to carry the release
  mReleaseCount = 0;
  mSuspended = false;
  // bypassed, the host's points still set the controls (#430)
  TakeControlEdits();
  ApplyAllParams();
  ApplyEngineControls();
  Finish();
  mActive = held;
  return mOutCount;
}

void EngineRunner::Finish()
{
  // Stable insertion sort by offset (the list is nearly sorted already), in
  // place: no allocation. Within one offset a note-off also moves ahead of
  // the messages it may pass (OffMayPass, #455), so every channel's note-offs
  // on a sample go before other channels' note-ons there.
  for (int i = 1; i < mOutCount; i++)
  {
    const MidiOut item = mOut[i];
    const bool off = (item.status & 0xF0) == 0x80;
    int j = i - 1;
    while (j >= 0 && (mOut[j].offset > item.offset ||
                      (off && mOut[j].offset == item.offset && OffMayPass(item, mOut[j]))))
    {
      mOut[j + 1] = mOut[j];
      j--;
    }
    mOut[j + 1] = item;
  }
  // the same order for the ports' list
  for (int i = 1; i < mPortCount; i++)
  {
    const PortEvent item = mPortOut[i];
    const bool off = (item.message.status & 0xF0) == 0x80;
    int j = i - 1;
    while (j >= 0 && (mPortOut[j].message.offset > item.message.offset ||
                      (off && mPortOut[j].message.offset == item.message.offset &&
                       OffMayPass(item.message, mPortOut[j].message))))
    {
      mPortOut[j + 1] = mPortOut[j];
      j--;
    }
    mPortOut[j + 1] = item;
  }
  mStats.sounding.store(mSoundingTotal, std::memory_order_relaxed);
  mStats.sequencing.store(mStarted, std::memory_order_relaxed);
  mStats.step.store(mStarted ? mStep : -1, std::memory_order_relaxed);
  mStats.stepBeat.store(mStepBeat, std::memory_order_relaxed);
  const bool dots = mStarted && mDotsValid;
  mStats.voiceDots.store(dots ? mVoiceDots : 0xFFFFFFFFu, std::memory_order_relaxed);
  mStats.playingDots.store(dots ? mPlayingDots : 0xFFFFFFFFu, std::memory_order_relaxed);
  mStats.dotsValid.store(dots, std::memory_order_relaxed);
  mStats.auditioning.store(mAuditioning, std::memory_order_relaxed);
  PublishLive();
}

// === Process thread: start and release ======================================

void EngineRunner::Start(double beat)
{
  if (!mActive) return;
  // Every start is from the creation seed (EngineRunner.h, "Deterministic"):
  // reset in place first. Process-safe and allocation-free since ABI 2
  // (#442), so real time and offline (L8) reset the same way, however many
  // restarts come between two idle ticks. It keeps the patch, actions,
  // selected voice and accent, and discards a restored snapshot's runtime
  // (#429: a restart returns to the seed). Like start, it refuses while a
  // note is held; every caller released first, so a refusal is a bug,
  // counted, and the start goes ahead unseeded.
  if (midiseq_engine_reset(mActive) != MIDISEQ_OK)
    mStats.restartsUnseeded.fetch_add(1, std::memory_order_relaxed);
  // own play's first start is from the editor's step (#473); every other
  // start (the host's, a restart) from the first playable step
  const uint8_t from = mOwnFrom;
  mOwnFrom = MIDISEQ_NONE;
  if (midiseq_engine_start(mActive, beat, from) != MIDISEQ_OK)
  {
    mStats.engineErrors.fetch_add(1, std::memory_order_relaxed);
    return;
  }
  mStats.starts.fetch_add(1, std::memory_order_relaxed);
  mRuntimeGeneration.fetch_add(1, std::memory_order_relaxed);
  mStarted = true;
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
      PushPort(offset, static_cast<uint8_t>(0x80 | channel), static_cast<uint8_t>(note), 0,
               OwnerVoices(mOwners[channel][note]));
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
                                 uint32_t& budget, double endBeat)
{
  if (!mActive || !mStarted) return;
  // A segment that runs to the block's end stops just short of it, as a
  // parameter split does: what falls on the boundary renders in the next
  // block, after that block's host meter (#457). A step on a bar line
  // there then lands in the signature the host reports from it, and its
  // ratchets are spaced in the new bars, which no re-timing could move once
  // sent. It lands on the same sample (the next block's offset 0) as when
  // it was rendered here and deferred.
  const double end =
    endBeat >= 0. ? endBeat
                  : segment.beat + (segment.to - segment.from) * beatsPerSample -
                      (segment.to == mBlockFrames ? kSplitEpsilonBeats : 0.);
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
  // late: before its segment, except the lead sliver a start between two
  // samples puts on the segment's first sample (TransportSegment::lead)
  if (position < -segment.lead / beatsPerSample - kBoundaryEpsilon)
    mStats.lateEvents.fetch_add(1, std::memory_order_relaxed);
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
  // a voice output (#464): its voice's notes and its channel's CCs only
  if (mFilterVoice >= 0)
  {
    const bool note = e.kind == MIDISEQ_EVENT_NOTE_ON || e.kind == MIDISEQ_EVENT_NOTE_OFF;
    if ((note && e.voice != mFilterVoice) || (e.kind == MIDISEQ_EVENT_CC && channel != mFilterChannel))
    {
      mStats.filteredEvents.fetch_add(1, std::memory_order_relaxed);
      return true;
    }
  }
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
        PushPort(offset, static_cast<uint8_t>(0x90 | channel), note, velocity, OwnerVoices(owner));
      }
      else if (mOnSample[channel][note] == at && (owners & owner) == 0)
      {
        // two owners starting the key together: one note-on
        owners |= owner;
        mStats.dedupedNoteOns.fetch_add(1, std::memory_order_relaxed);
        // one note-on for the host, but this voice's port has heard none
        PushPort(offset, static_cast<uint8_t>(0x90 | channel), note, velocity, OwnerVoices(owner));
      }
      else
      {
        // a held key started again: note-off first, so the instrument sees
        // a new note and the key's one note-off later still matches
        if (OutFree() < 2) return false;
        // on a port, only this voice's own held key is started again
        if (OwnerVoices(owners) & OwnerVoices(owner))
          PushPort(offset, static_cast<uint8_t>(0x80 | channel), note, 0, OwnerVoices(owner));
        PushPort(offset, static_cast<uint8_t>(0x90 | channel), note, velocity, OwnerVoices(owner));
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
        // no message for the host yet, but this voice lets go on its port,
        // unless it also holds the key through an audition
        if (!(OwnerVoices(owners) & OwnerVoices(owner)))
          PushPort(offset, static_cast<uint8_t>(0x80 | channel), note, 0, OwnerVoices(owner));
        return true;
      }
      if (OutFree() <= 0) return false;
      owners = 0;
      mSoundingTotal--;
      Push(offset, static_cast<uint8_t>(0x80 | channel), note, 0);
      PushPort(offset, static_cast<uint8_t>(0x80 | channel), note, 0, OwnerVoices(owner));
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
      PushPort(offset, static_cast<uint8_t>(0xB0 | channel), number, Clamp7(e.value), VoicesOnChannel(channel));
      return true;
    }
    case MIDISEQ_EVENT_STEP:
    {
      mStep = e.number;
      mStepBeat = e.beat;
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

void EngineRunner::PushPort(int32_t offset, uint8_t status, uint8_t data1, uint8_t data2, uint8_t voices)
{
  if (!mPortEventsOn || voices == 0) return;
  if (mPortCount >= kMaxPortEvents)
  {
    mStats.portEventsDropped.fetch_add(1, std::memory_order_relaxed);
    return;
  }
  mPortOut[mPortCount++] = {{offset, status, data1, data2}, voices};
}

uint8_t EngineRunner::VoicesOnChannel(uint8_t channel) const
{
  const uint32_t channels = mVoiceChannels.load(std::memory_order_relaxed);
  uint8_t voices = 0;
  for (int v = 0; v < 4; v++)
    if (((channels >> (8 * v)) & 0xFF) == channel + 1u) voices = static_cast<uint8_t>(voices | 1u << v);
  return voices;
}

void EngineRunner::SendAllNotesOff(int32_t offset)
{
  for (int channel = 0; channel < 16 && mAllNotesOffOwed; channel++)
  {
    if (!(mAllNotesOffOwed & (1u << channel))) continue;
    if (OutFree() <= 0) return;  // the rest at the next block's start
    // straight to the list: not a use of the channel
    mOut[mOutCount++] = {offset, static_cast<uint8_t>(0xB0 | channel), 123, 0};
    PushPort(offset, static_cast<uint8_t>(0xB0 | channel), 123, 0, VoicesOnChannel(static_cast<uint8_t>(channel)));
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
        // the voices that held it only through the audition let go on their ports
        const uint8_t rest = static_cast<uint8_t>(owners & ~kAuditionOwners);
        PushPort(offset, static_cast<uint8_t>(0x80 | channel), static_cast<uint8_t>(note), 0,
                 static_cast<uint8_t>(OwnerVoices(owners) & ~OwnerVoices(rest)));
        owners = rest;
        continue;
      }
      if (OutFree() <= 0)
      {
        fitted = false;
        continue;
      }
      PushPort(offset, static_cast<uint8_t>(0x80 | channel), static_cast<uint8_t>(note), 0, OwnerVoices(owners));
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
    {
      (note ? mStats.inputNotes : mStats.inputCCs).fetch_add(1, std::memory_order_relaxed);
      if (note)
        (mTransport.Playing() ? mStats.inputNotesPlaying : mStats.inputNotesStopped)
          .fetch_add(1, std::memory_order_relaxed);
    }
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
