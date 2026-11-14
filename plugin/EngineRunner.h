// The Rust engine on the process thread (#427, and the shell side of #424):
// adopts revisions the control side prepared, follows the host transport
// (HostTransport.h) and turns engine events into MIDI at sample offsets in
// the current block.
//
// Threads and handoff (all lock-free, single producer / single consumer):
//   control side (main thread)            process thread (host callback)
//   SubmitPatch: prepare ──pending patch──▶ swap_patch at the block start
//   Service: destroy    ◀─retired ring──── the previous patch
//   SubmitRestore: create ──pending engine▶ release notes, replace the engine
//   Service: destroy    ◀─retired engine── the engine a restore replaced
//   SetLive (fields + seqlock)/QueueStep/RequestPanic/RequestReset: atomics
//   TakeHostChanges ◀─played controls──── host automation applied (#430)
//   RequestRuntimeExport ─────────────────▶ lends the engine at a stopped
//   TakeRuntimeExport: export ◀─the engine─ block end, untouched until returned
//   SubmitAudition: one shared slot ───────▶ copied at the next block (#428)
//   PopInput       ◀──input ring────────── host MIDI in, stamped (#428)
// Invariants:
// - The process thread (Process, ReleaseForBypass) allocates, frees, locks,
//   logs and does I/O never: only [process] ABI calls, fixed arrays and
//   atomics. Everything that allocates or frees (prepare, create, destroy)
//   runs in the control-side calls, and retired values wait in fixed slots
//   for Service(). A full slot defers the adoption (counted); it never frees
//   on the process thread.
// - No note is left stuck. Notes are released (stop, at the sample the
//   discontinuity falls on) before every restart, stop, seek, loop wrap,
//   panic, restore, reset and bypass; `midiseq_engine_start` is
//   refused while a note is held (#439), so a restart can't forget one.
// - Note ownership (#428) is the browser's shared-output rule
//   (app/src/services/AllOutDedupe.ts), because the host's one event output
//   is the browser's "All" port: per (channel, key) the set of owners holding
//   it (bits 0-3 the engine's voices, 4-7 the same voices auditioning) and
//   the sample its last note-on went out. A second owner starting the key on
//   the same sample adds itself and sends nothing; a retrigger at any other
//   sample (or by an owner already holding it) sends note-off then note-on;
//   the note-off goes out only when the last owner lets go. A note-off from
//   an owner that doesn't hold the key (muted, deferred and dropped) is not
//   sent. Every release force-releases what is still owned (counted; zero in
//   every test), so every note-on has its note-off on the same channel/key.
//   On one sample, note-offs go out before note-ons across channels (#455):
//   a DAW recording this output may merge channels (Live does).
// - No program changes go out: the browser sends them only to its built-in
//   synth (OutputRouter, MIDISink.takesPrograms), and the plug-in has no
//   synth and sets up no instrument (issue #428 acceptance). The engine's
//   PROGRAM events are filtered (counted).
// - Panic also sends All Notes Off (CC 123) on every channel used since the
//   last panic, after the note-offs.
// - Host MIDI input (#428) is never echoed to the output (no thru: no
//   feedback loop through track B). QueueInput keeps up to kMaxBlockInputs
//   per block; Process stamps each with the engine's step, the beats into
//   that step and the transport epoch at its sample, and hands it to the
//   control side through the input ring. Notes and CCs only; the rest is
//   counted as ignored (README "Host MIDI").
// - Audition (#428) plays events the editor computed for one step, only
//   while the engine isn't sequencing, at the host's tempo (else 120), cut
//   at its length (at most kMaxAuditionBeats): every audition note is
//   released at its end, at stopPreview, panic, reset, bypass and when the
//   transport starts. Audition needs the host to call process while stopped
//   (L6).
// - Deterministic: every start comes from the creation seed. One engine per
//   instance, reset in place on the process thread before each start
//   (midiseq_engine_reset is [process] and allocation-free since ABI 2,
//   #442; it replaced #441's spare engine swapped in at restarts). Same host
//   transport, same patch and controls => same MIDI, in real time and
//   offline (L8), whether or not the main thread ever runs. A reset the
//   engine refuses (a note still held: a bug) is counted as restartsUnseeded.
// - Mute and solo (SetLive) filter the output; the engine still runs
//   every voice. Approved deviation from the browser, which disables the
//   voice in its patch: there a muted voice draws no random numbers and
//   doesn't advance its note cursor, so muting one voice can change the
//   others' random choices and where the voice resumes. Here a mute changes
//   nothing but what is heard (the prepared engine patch can't be edited
//   natively without a new ABI). Note-offs of notes already sounding still
//   go out, and CCs aren't per voice (same as the browser). Host automation
//   drives the very same fields (#430).
// - Host parameters (#430, HostParams.h): the process thread owns the
//   controls as played (mLive). Two writers reach it, in arrival order: the
//   editor's field sets (SetLive, taken at a block start; only the fields
//   the editor changed) and the host's parameter queue (QueueParam, every
//   point applied at its own sample: the render is split there, so the
//   granularity is the sample, bounded by kMaxBlockParams points a block).
//   What the host changed is published back (TakeHostChanges) for the
//   editor and the saved state; nothing published goes back to the host,
//   so automation can't loop. An action/accent change reaches the engine
//   with midiseq_engine_set_controls between the two renders; an event
//   exactly at the split sample is rendered after the change.
// - Bounded per block: at most kMaxBlockEvents messages out (iPlug2's VST3
//   MIDI queue holds 512 without growing), kRealtimeUnitBudget work units in
//   real time (offline: no budget; the host waits), and kPendingEvents
//   deferred. Overload defers events to later blocks (counted as late), never
//   drops one; kReleaseReserve slots are always left for note-offs.
// - Voice outputs (#464, VoiceLinks.h): the same class runs a voice
//   output's copy of its main's engine. SetVoiceFilter keeps one voice's
//   notes and its channel's CCs (in Emit, before ownership); MirrorLive
//   takes the main's controls as played; SetDetached and SetJoinAtRestart
//   keep it silent, holding nothing, until it can start where the main's
//   run started. A main's runner hands out PlayedLive, PanicsApplied and
//   QueuedApplied for its outputs; none of it changes what a main plays.
// - Own play (#473, PlayOwn): while the host is stopped the runner may play
//   a clock of its own, a synthesized HostTime (OwnTime) from beat 0, so
//   there is one transport path. The host starting always wins: a fresh
//   start at the host's position, never a continuation of the own run.
// - Ack semantics: a patch handed over here is in effect from the start of
//   the process thread's next block (as panic is, EditorBridge.h).
// - The saved runtime (#429's RUNT) is exported by the control side from
//   the engine the process thread lends it: midiseq_engine_snapshot_export
//   allocates, so it can't run on the process thread, and must not overlap a
//   process call on the same engine. On request, the process thread lends
//   the engine at the end of a real-time block that left it stopped (no
//   note held, nothing pending). The loan is a state machine on mLoan:
//   none -> requested (control) -> lent (process) -> exporting (control,
//   TakeRuntimeExport) -> none (control). Until the control side moves it to
//   exporting, a block that needs the engine (offline, or the host playing)
//   takes it back (lent -> requested), so a start never waits for OnIdle and
//   keeps its downbeat. Once exporting, the process thread touches the
//   engine no more until it is returned: an offline block waits for that
//   (a few microseconds), a real-time start waits a block and is counted
//   (loanDelayedBlocks). Offline blocks never lend. A loan of an engine a
//   restore has replaced is returned unexported. So the export is always
//   the last stopped state of the current project; while the host plays,
//   nothing new is exported.
#pragma once

#include "HostParams.h"
#include "HostTransport.h"
#include "midiseq_engine.h"

#include <atomic>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <vector>

namespace puncher {

/** One MIDI message for the host's event output, in the current block. */
struct MidiOut
{
  int32_t offset;  // 0 <= offset < frames
  uint8_t status;  // channel in the low nibble
  uint8_t data1;
  uint8_t data2;
};

/**
 * One message of the voices' own streams, for ports (#516, VoicePorts.h). The
 * host's list is the all-voices output, deduped by key; these aren't: a voice
 * sharing a key with another still has its own note-on and note-off here.
 */
struct PortEvent
{
  MidiOut message;
  uint8_t voices;  // bit v = voice v; a CC, every voice on its channel
};

/**
 * One host MIDI input message, stamped on the process thread at its sample
 * (#428). What the browser's MIDIRecorder reads from its player at the
 * moment a message arrives (SequencerPlayer.stepProgress) is fixed here
 * instead, so the editor records it against the host's timeline however
 * late the message reaches the webview.
 */
struct InputEvent
{
  uint8_t status;     // 0x80/0x90/0xB0 with the channel in the low nibble
  uint8_t data1;
  uint8_t data2;
  bool sequencing;    // the engine was playing a step at that sample
  int8_t step;        // that step, -1 when not sequencing
  double beatInStep;  // host beats since that step began (past its length while Hold keeps it)
  double beat;        // the host's beat (PPQ) at that sample; 0 when stopped
  uint64_t epoch;     // the transport epoch at that sample
};

/**
 * Performance controls as the process thread plays them (#430): what the
 * editor sets (EditorBridge's BridgeControls) and the host automates
 * (HostParams.h). Fields are addressed by a mask: host parameter ID i is bit
 * i (Hold..Transpose 0-3, Mute 1-4 4-7, Solo 8, Accent 9), the selected
 * voice, which has no parameter, is kFieldSelectedVoice.
 */
struct LiveControls
{
  uint8_t actions = 0;        // MIDISEQ_ACTION_* bits that are on (bit i = parameter i)
  uint8_t mutedMask = 0;      // bit v = voice v muted
  int8_t solo = -1;           // -1 none, else 0..3
  uint8_t selectedVoice = 0;  // 0..3
  double accentAmount = 20.;  // 1..64 (HostParams.h), whole steps when the host set it
};
constexpr uint32_t kFieldSelectedVoice = 1u << 10;
constexpr uint32_t kParamFields = (1u << kLiveParamCount) - 1u;
constexpr uint32_t kAllLiveFields = kParamFields | kFieldSelectedVoice;

/** Where one block played (#464): a main's, which its voice outputs read
 *  to join only a run it starts too (EngineRunner::SetJoinGate). */
struct BlockPosition
{
  bool playing = false;
  bool restarted = false;  // a start, seek or loop jump at the first sample
  double startBeat = 0.;   // TransportPlan::startBeat
  double endBeat = 0.;     // TransportPlan::endBeat
};

/** The controls but the accent as one word (the seqlocks here and in
 *  VoiceLinks.h): actions | muted << 4 | (solo + 1) << 8 | voice << 11. */
uint32_t PackLive(const LiveControls& c);
LiveControls UnpackLive(uint32_t word, double accent);

/** Parameter `id`'s plain value in `c` (HostParams.h ranges). */
inline int LivePlain(const LiveControls& c, uint32_t id)
{
  if (id <= kParamTranspose) return (c.actions >> id) & 1;
  if (id < kParamSolo) return (c.mutedMask >> (id - kParamMute1)) & 1;
  if (id == kParamSolo) return c.solo + 1;
  return static_cast<int>(std::lround(c.accentAmount));
}

/** Sets parameter `id` of `c` to `plain` (already in range). */
inline void SetLivePlain(LiveControls& c, uint32_t id, int plain)
{
  if (id <= kParamTranspose)
    c.actions = static_cast<uint8_t>(plain ? c.actions | (1u << id) : c.actions & ~(1u << id));
  else if (id < kParamSolo)
  {
    const uint32_t bit = 1u << (id - kParamMute1);
    c.mutedMask = static_cast<uint8_t>(plain ? c.mutedMask | bit : c.mutedMask & ~bit);
  }
  else if (id == kParamSolo)
    c.solo = static_cast<int8_t>(plain - 1);
  else
    c.accentAmount = plain;
}

/** Written by the process thread, read anywhere (diagnostics, report, probe). */
struct RunnerStats
{
  std::atomic<uint64_t> blocks{0};
  std::atomic<uint64_t> starts{0};
  std::atomic<uint64_t> restartsUnseeded{0};  // the in-place reset refused (a bug): not from the seed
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
  std::atomic<uint64_t> filteredEvents{0};    // muted voices, modulation CCs off, programs
  std::atomic<uint64_t> dedupedNoteOns{0};    // a second owner on the same key and sample
  std::atomic<uint64_t> retriggers{0};        // a held key started again: note-off, note-on
  std::atomic<uint64_t> allNotesOffSent{0};   // CC 123 at a panic, one per used channel
  std::atomic<uint64_t> inputNotes{0};        // host MIDI in, handed to the editor
  std::atomic<uint64_t> inputCCs{0};
  // #472: inputNotes split by the host transport at the note's block, so a
  // host report shows whether stopped input arrived at all
  std::atomic<uint64_t> inputNotesStopped{0};
  std::atomic<uint64_t> inputNotesPlaying{0};
  std::atomic<uint64_t> inputIgnored{0};      // pitch bend, aftertouch, program, other
  std::atomic<uint64_t> inputOverflow{0};     // over kMaxBlockInputs, or the ring full
  std::atomic<uint64_t> inputDiscarded{0};    // arrived in a bypassed block
  std::atomic<uint64_t> auditionsStarted{0};
  std::atomic<uint64_t> auditionsRefused{0};  // asked while the engine was sequencing
  std::atomic<uint64_t> auditionsEnded{0};    // ran out, stopped, or cut by the transport
  std::atomic<uint32_t> ccNumbersSent[4] = {}; // bit n = CC n went out at least once
  // the editor's dots (SequencerPlayer.voiceDots/playingDots): byte v = voice
  // v's dot, 0xFF none; valid only while sequencing
  std::atomic<uint32_t> voiceDots{0xFFFFFFFFu};
  std::atomic<uint32_t> playingDots{0xFFFFFFFFu};
  std::atomic<bool> dotsValid{false};
  std::atomic<bool> auditioning{false};
  std::atomic<uint64_t> orphanNoteOffs{0};    // note-offs for notes never sent: not sent
  std::atomic<uint64_t> forcedNoteOffs{0};    // sent for notes the engine had lost track of
  std::atomic<uint64_t> portEventsDropped{0};  // kMaxPortEvents was full (#516)
  std::atomic<uint64_t> patchesAdopted{0};
  std::atomic<uint64_t> adoptionsDeferred{0};
  std::atomic<uint64_t> restoresAdopted{0};   // engines a restore replaced (#429)
  std::atomic<uint64_t> runtimeExports{0};    // saved runtimes exported from a lent engine
  std::atomic<uint64_t> loanDelayedBlocks{0}; // the host played while the engine was lent
  std::atomic<uint64_t> queuedApplied{0};
  std::atomic<uint64_t> queuedStale{0};
  std::atomic<uint64_t> paramChanges{0};      // host parameter points applied (#430)
  std::atomic<uint64_t> paramSplits{0};       // renders split at a point inside a block
  std::atomic<uint64_t> paramLate{0};         // over kMaxBlockParams: applied at the block end
  std::atomic<uint64_t> controlEdits{0};      // editor/restore field sets adopted
  std::atomic<uint64_t> engineErrors{0};      // an ABI call failed; should stay 0
  std::atomic<uint64_t> epoch{0};             // +1 on every transport discontinuity
  std::atomic<uint32_t> sounding{0};          // keys owned: sent and not yet released
  std::atomic<int32_t> step{-1};              // the engine's step, -1 while not sequencing
  // The beat (the host's PPQ: the engine's beat IS the host's) the step above
  // began on, for the editor's step arc (#458). Published beside `step` with
  // separate relaxed stores, so a snapshot can pair a new step with the
  // previous step's beat for one read; the arc clamps, and the next snapshot
  // is right.
  std::atomic<double> stepBeat{0.};
  std::atomic<bool> sequencing{false};
  // The host's time signature as the engine follows it (#457,
  // HostMeterFollower): numerator 0 while the patch's own play. Separate
  // relaxed stores like stepBeat: a snapshot torn across a change is right
  // by the next one.
  // Own play (#473): the runner's own clock while the host is stopped
  std::atomic<bool> ownPlaying{false};
  std::atomic<double> ownTempo{0.};           // the tempo it plays at, BPM
  std::atomic<uint64_t> ownStarts{0};
  std::atomic<uint64_t> ownRefused{0};        // asked while the host played, armed, at a panic/reset
  std::atomic<uint64_t> ownTakeovers{0};      // the host started while it played
  std::atomic<uint32_t> meterNumerator{0};
  std::atomic<uint32_t> meterDenominator{0};
  std::atomic<double> meterAnchor{0.};
  std::atomic<double> meterBar{1.};
};

class EngineRunner
{
public:
  static constexpr int kMaxBlockEvents = 512;
  // A port event per host message and more where voices share a key (#516);
  // one that doesn't fit is dropped and counted (portEventsDropped).
  static constexpr int kMaxPortEvents = 1024;
  static constexpr uint32_t kEngineEvents = 4096;  // engine reservation and render scratch
  static constexpr int kPendingEvents = 4096;
  static constexpr int kReleaseReserve = 64;       // out slots kept for note-offs
  static constexpr uint32_t kRealtimeUnitBudget = 4096;
  static constexpr uint32_t kSeed = 1;             // the browser's default seed
  static constexpr int kMaxBlockInputs = 256;      // host MIDI in kept per block
  static constexpr int kInputRing = 2048;          // stamped input waiting for the control side
  static constexpr int kMaxAuditionEvents = 512;   // one step's events (EditorBridge caps the wire)
  static constexpr double kMaxAuditionBeats = 64.; // the longest audition, whatever the step says
  static constexpr uint8_t kAuditionOwners = 0xF0; // owner bits 4-7: voices 0-3 auditioning

  EngineRunner();
  /** Control side, with the process thread stopped (host teardown). */
  ~EngineRunner();
  EngineRunner(const EngineRunner&) = delete;
  EngineRunner& operator=(const EngineRunner&) = delete;

  // === Control side =========================================================

  /**
   * Prepares an MSQB patch message and hands it to the process thread. The
   * first one creates the engine. Returns the prepare result;
   * on an error nothing changes and `error` (optional) says why.
   */
  MidiseqResult SubmitPatch(const uint8_t* bytes, size_t length, MidiseqError* error);
  /** As SubmitPatch for an engine patch already prepared (#429: the patch
   *  derived from a document). Takes `patch` (set to NULL) on MIDISEQ_OK. */
  MidiseqResult SubmitPrepared(MidiseqPatch*& patch);
  /** The engine's creation seed, the state a restart returns to: kSeed, or
   *  the last restore's. Control side. */
  uint32_t Seed() const { return mSeed; }
  /**
   * A restored project (#429): a new engine at `seed` with `patch` and, if
   * given, the saved runtime `snapshot` (EditorBridge::Restore). The process
   * thread adopts it whole at its next block start, after releasing every
   * held note, and retires the engine it replaces. Whatever the snapshot
   * holds, the next start resets to `seed` (Start), so a restored project
   * plays what a fresh instance given the same document plays. Takes both
   * handles (set to NULL) on MIDISEQ_OK; an edit not yet adopted is
   * dropped. Works before the first patch (an editor never opened).
   */
  MidiseqResult SubmitRestore(MidiseqPatch*& patch, MidiseqSnapshot*& snapshot, uint32_t seed);
  /**
   * The editor's (or a restore's) performance controls (#430): only the
   * `fields` named take effect, at the process thread's next block start, so
   * a host automation value the control side hasn't seen yet is never
   * overwritten by a field the editor didn't change. Masks accumulate until
   * the process thread takes them. Mute and solo silence note-ons (not the
   * browser's mechanism; see the invariants above).
   */
  void SetLive(const LiveControls& values, uint32_t fields);
  /**
   * Host parameter changes the process thread applied since the last call
   * (#430): `fields` gets their mask bits (parameter ID i = bit i) and
   * `values` the controls as played after the last block. False when none.
   * Control side (PuncherDev::OnIdle), lock-free.
   */
  bool TakeHostChanges(LiveControls& values, uint32_t& fields);
  void SetSendModulationCCs(bool send);
  /**
   * A voice output's runner (#464, VoiceLinks.h): from the next block, only
   * `voice`'s (0..3) note-ons and note-offs go out, and the CCs on `channel`
   * (1..16, that voice's MIDI channel: the engine's CCs belong to no voice).
   * `voice` -1 lets everything through (a main). Lock-free, any thread.
   */
  void SetVoiceFilter(int voice, int channel);
  /**
   * A voice output's runner (#464): an engine adopted while the host plays
   * waits, silent, for the next start, seek or loop rather than starting
   * where the host is, since the main started its run earlier and a start
   * at another beat would play other notes. Set once, before the first patch.
   */
  void SetJoinAtRestart(bool join) { mJoinAtRestart.store(join, std::memory_order_relaxed); }
  /** Queues `step` if the transport is still at `epoch` at the next block. */
  void QueueStep(uint8_t step, uint64_t epoch);
  void RequestPanic();
  /** Activation, sample-rate change: release notes at the next block, forget
   *  the transport's history (the next playing block is a fresh start). */
  void RequestReset(double sampleRate);
  /** Main-thread housekeeping (OnIdle): frees retired patches, snapshots
   *  and engines. Playback never depends on it running. */
  void Service();
  /**
   * Auditions one step: `events` (NOTE_ON, NOTE_OFF or CC MidiseqEvents,
   * `beat` from the step's start, any order) played from the process
   * thread's next block for `lengthBeats` (capped at kMaxAuditionBeats), only
   * if the engine isn't sequencing then. Replaces an audition still playing.
   * False (nothing changes) when `count` is over kMaxAuditionEvents.
   */
  bool SubmitAudition(const MidiseqEvent* events, int count, double lengthBeats);
  /** Ends the audition at the next block, every audition note released. */
  void StopAudition();
  /** Asks the process thread to lend the engine at its next stopped
   *  real-time block end (the invariants above). Idempotent. */
  void RequestRuntimeExport();
  /**
   * If the engine is lent: exports its stopped runtime (an MSQB restore
   * message, midiseq_engine_snapshot_export) into `out`, sets `generation`
   * to RuntimeGeneration() as it was when lent, returns the engine. False
   * when not lent (never lent, or taken back by the process thread), when
   * the lent engine is one a restore has replaced, or when the export
   * failed; the loan ends in every case it was lent.
   */
  bool TakeRuntimeExport(std::vector<uint8_t>& out, uint64_t& generation);
  /** +1 whenever the process thread changes what an export would hold
   *  (start, patch or engine adoption, controls). */
  uint64_t RuntimeGeneration() const { return mRuntimeGeneration.load(std::memory_order_relaxed); }
  /** The next stamped host MIDI input message, oldest first. */
  bool PopInput(InputEvent& event) { return mInputRing.Pop(event); }
  bool HasEngine() const { return mCreated; }

  // === Either side ==========================================================
  const RunnerStats& Stats() const { return mStats; }
  uint64_t Epoch() const { return mStats.epoch.load(std::memory_order_acquire); }

  // === Process thread =======================================================

  /**
   * One host MIDI input message at `offset` in the block about to be
   * processed (iPlug2 calls ProcessMidiMsg before ProcessBlock). Kept until
   * the next Process with frames > 0, which stamps and forwards it.
   */
  void QueueInput(int32_t offset, uint8_t status, uint8_t data1, uint8_t data2);
  /**
   * One point of the host's parameter queue (#430) for the block about to
   * be processed: parameter `id` (HostParams.h) takes `normalized` at
   * `offset`. Every point is kept (up to kMaxBlockParams per block), and the
   * next Process applies each at its sample: the render is split there, so
   * events from that sample on see the new value. A 0-sample block (VST3's
   * parameter flush) or a bypassed block applies them at once. Unknown ids
   * are ignored. No allocation, no lock.
   */
  void QueueParam(int32_t offset, uint32_t id, double normalized);
  /** A process call with no Process (0 samples, bypass with no event list):
   *  applies the queued points and editor fields now and publishes them. */
  void FlushParams();

  /**
   * One block of `frames` samples. Writes at most min(capacity,
   * kMaxBlockEvents) messages to `out`, sorted by offset (stable: engine
   * order within an offset, so a note-off precedes a retrigger), except that
   * within an offset note-offs go ahead of other channels' note-ons and
   * other keys' (#455, OffMayPass in the .cpp). Returns the count.
   */
  int Process(const HostTime& hostTime, int frames, bool offline, MidiOut* out, int capacity);
  /** A block the host processed bypassed (ProcessBlock not called): releases
   *  every note at offset 0 and forgets the transport. */
  int ReleaseForBypass(MidiOut* out, int capacity);
  bool HasActiveEngine() const { return mActive != nullptr; }

  // --- Voices' own streams, for ports (#516) --------------------------------
  /** A main's runner keeps PortEvents; a voice output's has no ports. Before
   *  the first block. */
  void EnablePortEvents() { mPortEventsOn = true; }
  /** Each voice's MIDI channel (1..16; byte v = voice v, 0 unknown): the
   *  engine's CCs belong to no voice, so they go to the voices on their
   *  channel, as SetVoiceFilter's do. Lock-free, any thread. */
  void SetVoiceChannels(uint32_t channels) { mVoiceChannels.store(channels, std::memory_order_relaxed); }
  /** The last Process or ReleaseForBypass's port events, in the host list's
   *  order; valid until the next. Process thread. */
  int PortEvents(const PortEvent*& events) const
  {
    events = mPortOut;
    return mPortCount;
  }

  // --- What a main hands its voice outputs (#464, VoiceLinks.h) -------------
  /** The controls as played at the end of the last block. */
  const LiveControls& PlayedLive() const { return mLive; }
  bool SendsModulation() const { return mSendMod; }
  /** +1 for every panic a block applied. */
  uint64_t PanicsApplied() const { return mPanicsApplied; }
  /** +1 for every queued step the engine took; the last one's step. */
  uint64_t QueuedApplied() const { return mQueuedApplied; }
  uint8_t LastQueuedStep() const { return mLastQueuedStep; }
  /** Where the last block played (stopped: `playing` false). */
  const BlockPosition& LastBlock() const { return mLastBlock; }
  /**
   * A voice output's runner (#464), before each Process: where its main's
   * last block played (`valid` false: no main). A start, seek or loop at
   * this block's first sample starts the engine only if the main makes it
   * too; otherwise it stays silent until the next one. Its own transport
   * reports a start or a jump the main never saw when it wasn't following
   * the host (new, a main until now, or not processed for a while), and
   * starting there would play other notes than the main's run. Order-free:
   * a main that ran this block first restarted here or not; one that runs
   * it next continues here only if its last block ended where this starts.
   */
  void SetJoinGate(const BlockPosition& main, bool valid)
  {
    mJoinGate = main;
    mJoinGateValid = valid;
  }
  /**
   * A voice output's runner: the main's controls as played, in place of
   * its own, from this block on (call before Process). Mute and solo filter
   * as they do in the main; actions, voice and accent reach the engine.
   */
  void MirrorLive(const LiveControls& live);
  /**
   * A voice output's runner (#464), before each Process: `detached` while
   * it has no live main (none linked, missing, bypassed, or not yet fed).
   * Detached, a block releases every held note at its start and plays
   * nothing, starts included, while still following the transport.
   * Attached again while the host plays, it stays silent until the next
   * start, seek or loop (as SetJoinAtRestart); while stopped, it plays from
   * the next start.
   */
  void SetDetached(bool detached) { mDetached = detached; }

  /**
   * Record armed (#472), from the editor's `recording` messages (a main) or
   * its main's (a voice output). Armed, the sequence doesn't play whatever
   * the host does: its notes off at once, nothing starts, and input is
   * stamped with no step, so the editor records into its target. Auditions
   * still sound. Disarmed while the host plays, it joins at the host's
   * position, as after a seek (a new epoch), with nothing left sounding.
   * Any thread; read once at each block start.
   */
  void SetArmed(bool armed) { mArmed.store(armed, std::memory_order_relaxed); }
  bool Armed() const { return mArmed.load(std::memory_order_relaxed); }

  /**
   * Own play (#473): the editor's Play while the host is stopped. From the
   * next block the runner plays a clock of its own, fed to HostTransport as
   * a host playing from beat 0 at the host's tempo (else `tempo`, the
   * patch's) and signature, so everything host-follow does holds; its first
   * start is from `fromStep` (-1: the first playable step). Refused
   * (counted) while the host plays, record is armed, or a panic or reset is
   * pending. Ends at StopOwn, the host starting (notes off, then the host's
   * run from the host's position as a fresh start), arming, a panic, a reset
   * or a bypassed block; the host stopping never restarts it. Lock-free, any
   * thread; the last call before a block wins.
   */
  void PlayOwn(int fromStep, double tempo);
  void StopOwn();
  /** Process thread, for a main's voice outputs: +1 at every own start,
   *  whether it plays, the run's first step and tempo. */
  uint64_t OwnRuns() const { return mOwnRuns; }
  bool OwnPlaying() const { return mOwnPlaying; }
  int OwnFrom() const { return mOwnFromRun == MIDISEQ_NONE ? -1 : mOwnFromRun; }
  double OwnTempo() const { return mOwnTempo; }

private:
  struct Pending
  {
    MidiseqEvent event;
    bool immediate;  // a note-off from a release that didn't fit: offset 0 next block
  };
  /** One host parameter point this block (QueueParam, #430). */
  struct ParamPoint
  {
    int32_t offset;
    uint32_t id;
    int plain;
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
  /** The time this block plays: the host's, or own play's (#473). */
  const HostTime& OwnTime(const HostTime& host, int frames);
  void AdoptPending();
  /** Takes the editor's field sets into mLive (block start, flush blocks). */
  void TakeControlEdits();
  /** One host point into mLive. */
  void ApplyParam(const ParamPoint& point);
  /** Every queued point (no render to split: flush, bypass, stopped). */
  void ApplyAllParams();
  /** Gives mLive's actions/voice/accent to the engine if they changed. */
  void ApplyEngineControls();
  void UpdateSilenced();
  /** RenderSegment, split at each host point inside the segment (#430). */
  void RenderWithParams(const TransportSegment& segment, double beatsPerSample, uint32_t& budget);
  void PublishLive();
  void Start(double beat);
  void ReleaseAt(int32_t offset, bool panic);
  void FlushPending(const TransportSegment& segment, double beatsPerSample);
  /** `endBeat` < 0: the segment's end. Else render to that beat (a split). */
  void RenderSegment(const TransportSegment& segment, double beatsPerSample, uint32_t& budget,
                     double endBeat = -1.);
  void Place(const MidiseqEvent& event, const TransportSegment& segment, double beatsPerSample);
  /** `owner` 0 = the engine's own bit for the event's voice. */
  bool Emit(const MidiseqEvent& event, int32_t offset, uint8_t owner = 0);
  void Push(int32_t offset, uint8_t status, uint8_t data1, uint8_t data2);
  /** One message for the ports of `voices` (#516); nothing when kept off. */
  void PushPort(int32_t offset, uint8_t status, uint8_t data1, uint8_t data2, uint8_t voices);
  /** The voices on MIDI channel `channel` (0..15), as a PortEvent's bits. */
  uint8_t VoicesOnChannel(uint8_t channel) const;
  void SendAllNotesOff(int32_t offset);
  void TakeAudition(bool sequencing);
  void RenderAudition(int frames, double beatsPerSample);
  void EndAudition(int32_t offset);
  void StampInputs(const TransportPlan& plan);
  void Lend();
  bool Defer(const MidiseqEvent& event, bool immediate);
  int OutFree() const { return mOutCapacity - mOutCount; }
  void Finish();

  // control side
  MidiseqEngine* CreateEngine(MidiseqPatch** patch, uint32_t seed);

  RunnerStats mStats;

  // handoff slots (written by one side, taken by the other with exchange)
  std::atomic<MidiseqEngine*> mPendingEngine{nullptr};
  std::atomic<MidiseqPatch*> mPendingPatch{nullptr};
  std::atomic<MidiseqEngine*> mRetiredEngine{nullptr};
  Ring<MidiseqPatch*, 16> mRetiredPatches;

  // control -> process: the editor's controls (SetLive). A seqlock over the
  // values, and the fields to take from them, OR-ed until taken.
  std::atomic<uint32_t> mControlsGeneration{0};  // seqlock: odd while writing
  std::atomic<uint32_t> mControlsWord{0};        // PackLive
  std::atomic<double> mControlsAccent{20.};
  std::atomic<uint32_t> mControlFields{0};
  // process -> control: the controls as played, and the fields the host
  // changed since TakeHostChanges (same seqlock shape, one writer each way)
  std::atomic<uint32_t> mPlayedGeneration{0};
  std::atomic<uint32_t> mPlayedWord{0};
  std::atomic<double> mPlayedAccent{20.};
  std::atomic<uint32_t> mHostFields{0};
  std::atomic<bool> mSendModulationCCs{false};
  // voice outputs (#464): voice | (channel - 1) << 8, -1 none; join at restart
  std::atomic<int32_t> mVoiceFilterWord{-1};
  std::atomic<bool> mJoinAtRestart{false};
  // own play (#473): 0 none, kOwnStop, or kOwnPlay | from step << 8
  static constexpr uint32_t kOwnStop = 1, kOwnPlay = 2;
  std::atomic<uint32_t> mOwnCommand{0};
  std::atomic<double> mOwnTempoShared{120.};
  std::atomic<uint64_t> mQueued{0};              // 0 none, else (epoch + 1) << 8 | step
  std::atomic<bool> mPanicRequested{false};
  std::atomic<bool> mResetRequested{false};
  std::atomic<double> mSampleRate{44100.};

  // the audition handoff: one slot. State 0 empty, 1 ready, 2 the control
  // side writing, 3 the process thread copying. The process thread never
  // waits (it takes only a ready slot); the control side waits out a copy,
  // a bounded memcpy.
  std::atomic<uint32_t> mAuditionSlot{0};
  std::atomic<bool> mAuditionStop{false};
  MidiseqEvent mAuditionShared[kMaxAuditionEvents] = {};
  int mAuditionSharedCount = 0;
  double mAuditionSharedLength = 0.;

  // process -> control: stamped host MIDI input
  Ring<InputEvent, kInputRing> mInputRing;

  // the runtime-export loan: control requests, process lends, control returns
  static constexpr uint32_t kLoanNone = 0, kLoanRequested = 1, kLoanLent = 2, kLoanExporting = 3;
  std::atomic<uint32_t> mLoan{kLoanNone};
  std::atomic<MidiseqEngine*> mLoanEngine{nullptr};
  std::atomic<uint64_t> mLoanGeneration{0};
  std::atomic<uint64_t> mRuntimeGeneration{0};

  // control side only
  bool mCreated = false;
  uint32_t mSeed = kSeed;
  MidiseqEngine* mLatestEngine = nullptr;  // the engine last handed over: active, or pending
  double mCreateAccent = 20.;  // the last accent SetLive sent: a new engine's config

  // process thread only
  MidiseqEngine* mActive = nullptr;
  bool mStarted = false;           // started by us in this transport run
  bool mSuspended = false;         // panicked: wait for the next restart
  bool mReleaseOwed = false;       // a release that didn't fit, or one requested
  bool mOffline = false;           // this block is kOffline (the host waits)
  int32_t mBlockFrames = 0;        // this block's length, samples
  LiveControls mLive;                // the controls as played (#430)
  bool mEngineControlsDirty = true;  // actions/voice/accent not yet given to mActive
  // this block's host parameter points, sorted by offset (QueueParam)
  static constexpr int kMaxBlockParams = 256;
  ParamPoint mParams[kMaxBlockParams] = {};
  int mParamCount = 0;
  int mParamNext = 0;
  int mLateParams[kLiveParamCount] = {};  // past kMaxBlockParams: the last value per id
  uint32_t mLateParamMask = 0;
  uint32_t mHostChangedFields = 0;   // published at the block end
  HostTransport mTransport;
  HostMeterFollower mMeter;          // the host's time signature (#457)
  MidiOut* mOut = nullptr;
  int mOutCapacity = 0;
  int mOutCount = 0;
  int32_t mStep = -1;
  double mStepBeat = 0.;             // the beat mStep began on
  uint8_t mSilenced = 0;             // from mLive: muted voices, all but the solo
  bool mSendMod = false;
  bool mDetached = false;            // SetDetached (#464)
  bool mWasDetached = false;
  std::atomic<bool> mArmed{false};   // SetArmed (#472)
  bool mWasArmed = false;            // the last block was armed
  // own play (#473, OwnTime)
  bool mOwnPlaying = false;
  double mOwnBeat = 0.;              // the next block's first beat
  int64_t mOwnSamples = 0;
  double mOwnTempo = 120.;           // the patch's, taken at the start
  uint8_t mOwnFrom = MIDISEQ_NONE;   // the next Start's step, then none
  uint8_t mOwnFromRun = MIDISEQ_NONE; // this run's step, for voice outputs
  uint64_t mOwnRuns = 0;
  HostTime mOwnTime;
  int mFilterVoice = -1;             // SetVoiceFilter, taken at the block start
  int mFilterChannel = 0;            // 0-based
  uint64_t mPanicsApplied = 0;
  uint64_t mQueuedApplied = 0;
  uint8_t mLastQueuedStep = 0;
  BlockPosition mLastBlock;          // a main's, for its outputs' join gate
  BlockPosition mJoinGate;           // an output's: its main's (SetJoinGate)
  bool mJoinGateValid = false;
  // note ownership (the AllOutDedupe port, see the invariants)
  uint32_t mSoundingTotal = 0;          // keys with an owner
  uint8_t mOwners[16][128] = {};        // owner bits per (channel, key)
  uint64_t mOnSample[16][128] = {};     // where its last note-on went, on mClock
  uint64_t mClock = 0;                  // samples processed: this block's offset 0
  uint16_t mUsedChannels = 0;           // channels sent on since the last panic
  uint16_t mAllNotesOffOwed = 0;        // channels whose panic CC 123 didn't fit yet
  // the voices' own streams (#516): off for a voice output's runner
  bool mPortEventsOn = false;
  std::atomic<uint32_t> mVoiceChannels{0};
  PortEvent mPortOut[kMaxPortEvents] = {};
  int mPortCount = 0;
  uint32_t mVoiceDots = 0xFFFFFFFFu;
  uint32_t mPlayingDots = 0xFFFFFFFFu;
  bool mDotsValid = false;
  // audition (process thread's copy)
  MidiseqEvent mAudition[kMaxAuditionEvents] = {};
  int mAuditionCount = 0;
  int mAuditionNext = 0;
  double mAuditionBeat = 0.;            // beats played so far
  double mAuditionLength = 0.;
  bool mAuditioning = false;
  bool mAuditionReleaseOwed = false;    // its note-offs didn't all fit
  // host MIDI input this block, and the step marks to stamp it with
  MidiOut mInput[kMaxBlockInputs] = {};
  int mInputCount = 0;
  struct StepMark
  {
    int32_t offset;
    int32_t step;   // -1: none (not sequencing)
    double beat;
  };
  static constexpr int kMaxMarks = 64;
  StepMark mMarks[kMaxMarks] = {};
  int mMarkCount = 0;
  StepMark mCarriedMark = {0, -1, 0.};  // the last mark of earlier blocks
  // offsets of this block's ReleaseAt calls: at most one at the block start
  // and one at a loop wrap (HostTransport plans 2 segments), so 4 is spare
  static constexpr int kMaxReleases = 4;
  int32_t mReleases[kMaxReleases] = {};
  int mReleaseCount = 0;
  Pending mPending[kPendingEvents];
  int mPendingCount = 0;
  MidiseqEvent mScratch[kEngineEvents];
};

}  // namespace puncher
