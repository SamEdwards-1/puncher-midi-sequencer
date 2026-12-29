import {
  CLOCKS_PER_BEAT,
  clockBytes,
  createActions,
  createRng,
  DEFAULT_ACCENT_AMOUNT,
  EngineActions,
  EngineEvent,
  EngineSnapshot,
  type HostMeterInfo,
  jumpPasses,
  ModulatedSetting,
  modulatedSettings,
  NoteOffEvent,
  NoteOnEvent,
  PatchJSON,
  patchPaceLength,
  previewsAlike,
  RENDER_BUDGET,
  StepIndex,
  sameModulationValue,
  sameTarget,
  stepEvents,
  stepPace,
  VoiceIndex,
} from "@midiseq/core"
import { action, makeObservable, observable, runInAction } from "mobx"
import { OutputAssignment, OutputRouter } from "./OutputRouter"
import {
  createPlaybackWorker,
  type PlaybackWorkerMetrics,
} from "./PlaybackWorker"
import type {
  PlaybackBatch,
  PlaybackCommand,
  PlaybackEngineClient,
} from "./playbackProtocol"
import type { PreparedNotes } from "./previewResult"
import {
  CreateRoundPreviewer,
  createWorkerRoundPreviewer,
  PlayedRound,
  RoundJob,
  RoundPreviewer,
} from "./RoundPreviewer"
import { RoundStats } from "./RoundStats"
import { SchedulerStats } from "./SchedulerStats"
import { createWorkerTicker, OwnedTicker, Ticker } from "./Ticker"

export interface SequencerPlayerOptions {
  playbackWorker?: typeof createPlaybackWorker
  now?: () => number
  ticker?: Ticker
  roundPreviewer?: CreateRoundPreviewer
  lookaheadMs?: number
  startDelayMs?: number
  seed?: number
  // how much of the worker engine's work one window does at most
  renderBudget?: number
  prepareStepEvents?: (
    patch: PatchJSON,
    step: StepIndex,
    accentAmount: number,
  ) => Promise<EngineEvent[] | null>
}

/**
 * Where a step landed. `step` is the stored step it plays, the one the grid
 * shows playing, Flip or not; `beat` and `lengthBeats` are what the engine
 * measures that step's envelopes against.
 */
interface ClockAnchor {
  beat: number
  time: number
  tempo: number
}

interface StepMark {
  time: number
  beat: number
  lengthBeats: number
  step: StepIndex
  voiceDots: number[]
}

/** How far through the sounding step the sequence is, 0 to 1. */
export interface StepProgress {
  step: StepIndex
  time: number
  lengthBeats: number
}

interface JumpCue {
  from: StepIndex
  to: StepIndex
}

// A normal advance can land on the very same target. Replay the first
// roll of advance on a private copy of the pre-landing random stream.
function jumpCue(
  patch: PatchJSON,
  { runtime, rng }: EngineSnapshot,
  to: StepIndex | null,
): JumpCue | null {
  const from = runtime.envelope?.step
  if (
    from === undefined ||
    to === null ||
    runtime.pendingFirstStep ||
    runtime.queued !== null
  )
    return null
  const jump = patch.steps[from]?.jump
  if (
    jump?.dest !== to ||
    !jumpPasses(jump, runtime.jumpCounts[runtime.position] ?? 0, createRng(rng))
  )
    return null
  return { from, to }
}

/**
 * A round of the sequencer on its way or sounding: when it lands, the step
 * it lands on — or null where Hold keeps the one it was on — and the engine
 * as it was just before it, to play it ahead from for its notes, and again
 * should the patch change.
 */
interface Round {
  jump: JumpCue | null
  id: number
  beat: number
  time: number
  step: StepIndex | null
  from: EngineSnapshot
  // as played at `notesRevision` of the patch; null until played
  picture: PreparedNotes | null
  notesRevision: number
  // the latest revision it has been handed out to be played at
  askedRevision: number
}

/** The notes the sounding step plays, as the sequence plays it this time. */
export interface RoundNotes extends PreparedNotes {
  step: StepIndex
  id: number
  revision: number
}

/**
 * A clicked step sounding on its own: when it started, how long a beat and
 * the step last, and when it ends.
 */
export interface StepPreview {
  /** Stable across timing corrections, distinct even on a repeat of the same step. */
  request: number
  step: StepIndex
  time: number
  msPerBeat: number
  lengthBeats: number
  end: number
}

const sameSettings = (
  a: ModulatedSetting[] | null,
  b: ModulatedSetting[] | null,
) =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.length === b.length &&
    a.every(
      (each, index) =>
        sameTarget(each.target, b[index].target) &&
        each.cc === b[index].cc &&
        each.ccValue === b[index].ccValue &&
        sameModulationValue(each.value, b[index].value),
    ))

const TICK_MS = 25
const LOOKAHEAD_MS = 100
// gives the first events time to be scheduled before they are due
const START_DELAY_MS = 50
// how late events may go out before a stall pauses the sequence instead
const STALL_TOLERANCE_MS = 20
// A tick's share of the engine's work: many times what the fastest steps
// and voices at the fastest tempo ask of a tick's lookahead, but no more
// than a small part of the tick.
const TICK_RENDER_BUDGET = RENDER_BUDGET / 4

/**
 * Requests bounded lookahead windows from the live engine's worker, converts
 * returned beats to performance.now() timestamps, and hands the
 * events to the router so the browser can send them precisely on time.
 */
export class SequencerPlayer {
  // true from Play until Stop, paused or not
  isPlaying = false
  // held where it was by Pause, until Play picks it up again
  isPaused = false
  // the stored step sounding, null when stopped: the one the grid lights and
  // the step editor follows. Flip changes the order steps come in, never
  // which step is shown for the one sounding.
  upcomingJump: JumpCue | null = null
  landedJump: JumpCue | null = null
  step: StepIndex | null = null
  // the clicked step sounding on its own, until another is clicked or the
  // sound is stopped; it may have finished
  preview: StepPreview | null = null
  // the dot each voice plays first on the sounding step, null when stopped
  voiceDots: number[] | null = null
  // the dot each voice is on right now; null for a voice yet to reach one,
  // or for all of them when stopped
  playingDots: (number | null)[] | null = null
  // the settings the sounding step modulates, as its envelopes have them
  // right now; null when stopped
  modulated: ModulatedSetting[] | null = null
  // what the sounding step plays this time round, which differs from one
  // time to the next where the voices come to it partway through their
  // patterns; null when stopped
  roundNotes: RoundNotes | null = null
  actions: EngineActions = createActions()
  // A listening control only: never written into the saved patch or its history.
  soloVoice: VoiceIndex | null = null
  mutedVoices: readonly VoiceIndex[] = []
  // a host's time signature, which plays in the patch's place (#457):
  // never here, where the patch's own play; BridgePlayer has one
  readonly hostMeter: HostMeterInfo | null = null
  // likewise a host's tempo (#468): the patch's own plays here
  readonly hostTempo: number | null = null
  // and a host's transport (#473): none here
  readonly hostPlaying: boolean = false
  // how the scheduling keeps up, and playing the rounds ahead, for reading
  // from the console
  readonly stats = new SchedulerStats()
  readonly roundStats = new RoundStats()

  private engine: PlaybackEngineClient | null = null
  readonly workerMetrics: PlaybackWorkerMetrics = {
    backend: "initializing",
    initializationMs: 0,
    batches: 0,
    workerMs: 0,
    roundTripMs: 0,
    maxRoundTripMs: 0,
    dropped: 0,
    failures: 0,
  }
  workerError: string | null = null
  private rendering = false
  private readonly seed: number
  private readonly makePlaybackWorker: typeof createPlaybackWorker
  private selectedVoice: VoiceIndex = 0
  private readonly now: () => number
  private readonly ticker: Ticker
  // the ticker it made itself, to end when it is disposed; one handed in
  // belongs to whoever made it
  private readonly ownTicker: OwnedTicker | null
  private readonly previewer: RoundPreviewer
  private readonly lookaheadMs: number
  private readonly startDelayMs: number
  private readonly renderBudget: number
  private patch: PatchJSON
  private sourcePatch: PatchJSON
  // the patch the rounds are played ahead with: the latest edit they hear,
  // which plays them just as `patch` does (see previewsAlike)
  private roundPatch: PatchJSON
  private tempo: number
  private anchorTime = 0
  private anchorBeat = 0
  // Earlier clock segments remain valid until a delayed output reaches its
  // pivot. Invariant: when non-empty, its last entry is the anchor, and
  // beatAt/timeAt read it before the anchor, so every anchor move goes
  // through setClock, which either pivots (pushes) or clears it (#375).
  private clockHistory: ClockAnchor[] = []
  private transportFrom = 0
  // rendered events not yet due for scheduling, in beat order
  private pending: EngineEvent[] = []
  // events handed to the router and not yet due, in beat order, to send
  // again should a pause cut them off
  private sent: { event: EngineEvent; time: number }[] = []
  // when Pause was pressed and the beat it held the sequence at, and when
  // the silencing it sent is over, which playing on waits for
  private pausedAt: number | null = null
  private pausedBeat = 0
  private silencedUntil = 0
  // when a paused sequence starts moving again, Play having been pressed;
  // it shows where it was held until then
  private heldUntil = 0
  // how far ahead the sequence has been scheduled
  private scheduledUntil = 0
  private scheduledBeat = 0
  // where the last tick's render got to, if it ran out of budget short of
  // `scheduledUntil`
  private behindAt: number | null = null
  private stepMarks: StepMark[] = []
  // the last step that has sounded, for recording onto it
  private landed: StepMark | null = null
  private dotMarks: {
    time: number
    beat: number
    voice: number
    dot: number
  }[] = []
  // the rounds rendered ahead and not yet reached, and the one sounding
  private rounds: Round[] = []
  private round: Round | null = null
  private roundCount = 0
  // counts the edits the rounds hear: to the patch, and the accent amount
  private revision = 0
  // the clicked step's events not yet handed to the router, in time order;
  // the notes it has started and not yet ended; its latest sent; and how
  // far ahead it has been sent
  private previewPending: { time: number; event: EngineEvent }[] = []
  private previewSounding = new Map<string, NoteOnEvent>()
  private previewScheduled = 0
  private previewUntil = 0
  // what is sounding came from a patch given to previewStep
  private previewOfCandidate = false
  private lastScheduledTime = 0
  private sendClock = false
  private sendTransport = false
  private sendPosition = false
  private externalSync = false
  // whether the envelopes whose CC drives a setting go out as well
  private sendModulationCCs = true
  private accentAmount = DEFAULT_ACCENT_AMOUNT
  // the last clock tick handed to the router, counted from the start
  private clockSent = -1
  private disposed = false
  private previewRequest = 0
  private readonly prepareStepEvents?: SequencerPlayerOptions["prepareStepEvents"]

  constructor(
    patch: PatchJSON,
    private readonly router: OutputRouter,
    options: SequencerPlayerOptions = {},
  ) {
    this.patch = patch
    this.sourcePatch = patch
    this.roundPatch = patch
    this.tempo = patch.tempo
    this.now = options.now ?? (() => performance.now())
    if (options.ticker === undefined) {
      this.ownTicker = createWorkerTicker(TICK_MS)
      this.ticker = this.ownTicker
    } else {
      this.ownTicker = null
      this.ticker = options.ticker
    }
    this.previewer = (options.roundPreviewer ?? createWorkerRoundPreviewer)(
      {
        next: this.nextRoundJob,
        played: this.roundPlayed,
        lost: this.roundLost,
      },
      this.roundStats,
    )
    this.lookaheadMs = options.lookaheadMs ?? LOOKAHEAD_MS
    this.startDelayMs = options.startDelayMs ?? START_DELAY_MS
    this.renderBudget = options.renderBudget ?? TICK_RENDER_BUDGET
    this.prepareStepEvents = options.prepareStepEvents
    this.seed = options.seed ?? Math.floor(Math.random() * 2 ** 32)
    this.makePlaybackWorker = options.playbackWorker ?? createPlaybackWorker

    makeObservable(this, {
      isPlaying: observable,
      isPaused: observable,
      step: observable,
      upcomingJump: observable.ref,
      landedJump: observable.ref,
      preview: observable.ref,
      voiceDots: observable.ref,
      playingDots: observable.ref,
      modulated: observable.ref,
      roundNotes: observable.ref,
      actions: observable.ref,
      soloVoice: observable,
      mutedVoices: observable.ref,
      setVoiceMuted: action,
      setSoloVoice: action,
      workerError: observable,
      // each publishes what it changes at once, so whatever reads several
      // of them hears of them together
      play: action,
      startSynced: action,
      pause: action,
      stop: action,
      stopPreview: action,
      panic: action,
      tick: action,
    })
  }

  // === Settings: patch, actions, outputs, step ===
  /**
   * The sequence plays every edit, but the rounds are played again only for
   * one they hear. The name, the tempo — a round's notes are measured in
   * beats — or a CC that drives nothing leave what they play as it was.
   */
  setPatch(patch: PatchJSON) {
    this.sourcePatch = patch
    patch = this.listenedTo(patch)
    this.patch = patch
    this.command({ kind: "patch", patch })
    const heard = !previewsAlike(this.roundPatch, patch)
    this.roundStats.edited(heard)
    if (heard) {
      this.roundPatch = patch
      this.replayRounds()
    }
  }

  // A patch with Solo and Mute applied, which only change what is heard.
  private listenedTo(patch: PatchJSON): PatchJSON {
    if (this.soloVoice === null && this.mutedVoices.length === 0) return patch
    const solo = this.soloVoice
    const audible = (voice: number) =>
      (solo === null || voice === solo) &&
      !this.mutedVoices.includes(voice as VoiceIndex)
    return {
      ...patch,
      voices: patch.voices.map((voice, index) =>
        audible(index) || !voice.enabled ? voice : { ...voice, enabled: false },
      ),
      // Enable automation still controls the soloed voice, but cannot
      // bring another voice through the temporary listening isolation.
      modulations: patch.modulations.filter(
        ({ target }) =>
          target.kind !== "voice" ||
          target.setting !== "enabled" ||
          audible(target.voice),
      ),
    }
  }

  // The step a click has sounding now, to hear again as Solo or Mute changes
  // who plays. `preview` outlives the sound, until the next click or Stop, so
  // going by it alone would play a step that finished long ago. Never a
  // candidate's: that step number on the real patch holds something else.
  private previewSoundingStep = (): number | undefined =>
    !this.previewOfCandidate &&
    this.preview !== null &&
    this.now() < this.preview.end
      ? this.preview.step
      : undefined

  setSoloVoice = (voice: VoiceIndex | null) => {
    if (voice === this.soloVoice) return
    const preview = this.previewSoundingStep()
    this.stopPreview()
    this.soloVoice = voice
    this.setPatch(this.sourcePatch)
    if (preview !== undefined && !this.isPlaying) this.previewStep(preview)
  }

  setVoiceMuted = (voice: VoiceIndex, muted: boolean) => {
    if (this.mutedVoices.includes(voice) === muted) return
    const preview = this.previewSoundingStep()
    this.stopPreview()
    this.mutedVoices = muted
      ? [...this.mutedVoices, voice]
      : this.mutedVoices.filter((each) => each !== voice)
    this.setPatch(this.sourcePatch)
    if (preview !== undefined && !this.isPlaying) this.previewStep(preview)
  }

  setActions(actions: Partial<EngineActions>) {
    this.actions = { ...this.actions, ...actions }
    this.command({ kind: "actions", actions })
  }

  // The voice Sync keeps to the sequencer's pace: the one the UI has
  // selected.
  setSelectedVoice = (voice: VoiceIndex) => {
    this.selectedVoice = voice
    this.command({ kind: "selectedVoice", voice })
  }

  // Hold, Sync, Flip and Transpose, held or latched from the UI.
  setAction = (action: keyof EngineActions, held: boolean) => {
    this.setActions({ [action]: held })
  }

  setOutputs(assignment: OutputAssignment) {
    this.router.setAssignment(assignment, this.now())
  }

  // The sequencer moves to this step the next time it advances.
  queueStep = (step: number) => {
    // Starting resets a queued step; only a running sequence can hear it.
    if (!this.isPlaying) return
    this.command({ kind: "queue", step })
  }

  /**
   * Sounds one step all the way through, as the step editor shows it: the
   * voices play it at their own paces, patterns and rules, from wherever
   * they have come round to when the sequence first reaches it. It goes out
   * a little ahead at a time, as the sequence does, so clicking another
   * step or stopping cuts it short however long the step is. `candidate` is a
   * patch to hear the step from instead of the real one, which stays as it is.
   */
  previewStep = (step: number, candidate?: PatchJSON) => {
    const patch =
      candidate === undefined ? this.patch : this.listenedTo(candidate)
    if (patch.steps[step] === undefined || this.disposed) {
      return
    }

    this.endPreview(this.now())
    const request = ++this.previewRequest
    // Guard: a patch that isn't the real one never goes to the step worker.
    // Its engine keeps the patch it was last sent as its resident one, and a
    // one-off there would be what later requests are measured against. So a
    // candidate takes the synchronous route, which holds on to nothing.
    if (candidate !== undefined) {
      this.startStepPreview(
        step,
        patch,
        stepEvents(patch, step, { accentAmount: this.accentAmount }),
      )
      this.previewOfCandidate = true
      return
    }
    if (this.prepareStepEvents !== undefined) {
      void this.prepareStepEvents(patch, step, this.accentAmount).then(
        (events) => {
          if (
            events === null ||
            this.disposed ||
            this.isPlaying ||
            request !== this.previewRequest ||
            this.patch !== patch
          )
            return
          this.startStepPreview(step, patch, events)
        },
        () => {},
      )
      return
    }
    this.startStepPreview(
      step,
      patch,
      stepEvents(patch, step, { accentAmount: this.accentAmount }),
    )
  }

  /** Cuts a step sounding from a click short, and one still on its way. */
  stopPreview = () => {
    this.previewRequest++
    this.endPreview(this.now())
  }

  // === Step preview ===
  private startStepPreview(
    step: number,
    patch: PatchJSON,
    prepared: EngineEvent[],
  ) {
    const msPerBeat = 60000 / patch.tempo
    const lengthBeats = patchPaceLength(patch, stepPace(patch, step))
    // Anchor time only after preparation, so the playhead follows the sound.
    const events = prepared.filter((event) => this.sends(event))
    const now = this.now()
    const start = now + this.router.minimumLeadMs(now)
    this.preview = {
      request: this.previewRequest,
      step,
      time: start,
      msPerBeat,
      lengthBeats,
      end: start + lengthBeats * msPerBeat,
    }
    this.previewPending = events
      .map((event) => ({ time: start + event.beat * msPerBeat, event }))
      .sort((a, b) => a.time - b.time)
    this.previewUntil = now
    this.sendPreview(now)
    if (!this.isPlaying) {
      this.ticker.start(this.tick)
    }
  }

  // Hands the clicked step's events due within the lookahead to the router.
  private sendPreview(now: number) {
    // a stall pauses it, as it does the sequence
    const overdue = now - this.previewUntil
    if (
      this.preview !== null &&
      this.previewPending.length > 0 &&
      overdue > STALL_TOLERANCE_MS
    ) {
      this.previewPending = this.previewPending.map(({ time, event }) => ({
        time: time + overdue,
        event,
      }))
      this.preview = {
        ...this.preview,
        time: this.preview.time + overdue,
        end: this.preview.end + overdue,
      }
      this.stats.stall(overdue)
    }

    const until = now + this.lookahead(now)
    let due = 0
    while (
      due < this.previewPending.length &&
      this.previewPending[due].time <= until
    ) {
      const { time: at, event } = this.previewPending[due++]
      const time = this.sendTime(at, now)
      if (event.type === "noteOn") {
        this.previewSounding.set(noteKey(event), event)
      } else if (event.type === "noteOff") {
        this.previewSounding.delete(noteKey(event))
      }
      this.router.route(event, time)
      this.previewScheduled = Math.max(this.previewScheduled, time)
      this.lastScheduledTime = Math.max(this.lastScheduledTime, time)
    }
    this.previewPending = this.previewPending.slice(due)
    this.previewUntil = until
  }

  // Cuts the clicked step short: what it has yet to send is dropped, and
  // the notes it has started end after the last thing it sent.
  private endPreview(now: number) {
    const time = Math.max(now, this.previewScheduled)
    for (const on of this.previewSounding.values()) {
      this.router.route({ ...on, type: "noteOff" }, time)
    }
    this.dropPreview()
  }

  // Forgets the clicked step, once its notes are ended or silenced.
  private dropPreview() {
    this.previewPending = []
    this.previewSounding.clear()
    this.preview = null
    this.previewOfCandidate = false
  }

  // === Rounds ===
  // The rounds on their way, and the one sounding, played again from where
  // each began, so what they show follows an edit made while they sound.
  private replayRounds() {
    this.revision++
    this.previewer.wake()
  }

  // The next round to play ahead for its notes, as the patch is now: the
  // one sounding, then those on their way, soonest first.
  private nextRoundJob = (): RoundJob | null => {
    const round = [this.round, ...this.rounds].find(
      (each): each is Round =>
        each !== null && each.askedRevision < this.revision,
    )
    if (round === undefined) {
      return null
    }
    round.askedRevision = this.revision
    this.roundStats.requested()
    return {
      id: round.id,
      revision: this.revision,
      from: round.from,
      patch: this.roundPatch,
      accentAmount: this.accentAmount,
    }
  }

  /**
   * A round's notes, played ahead. A round shows the latest played for it,
   * even ones played before an edit since, while its replay after that edit
   * is on its way: they are nearer the mark than what it showed before. Were
   * only the latest edit's shown, a run of edits coming quicker than a round
   * can be played would hold it at what it showed before the run for as
   * long as the run lasted. Notes for a round gone by are dropped, as are
   * any older than those a round already shows, so it never goes back.
   */
  private roundPlayed = ({
    id,
    revision,
    notes,
    collisions,
    dots,
  }: PlayedRound) => {
    const round = this.roundWithId(id)
    if (round === undefined || revision <= round.notesRevision) {
      this.roundStats.dropped()
      return
    }
    this.roundStats.shown(revision < this.revision)
    round.picture = { notes, collisions, dots }
    round.notesRevision = revision
    if (round === this.round) {
      this.roundNotes = this.notesOf(round)
    }
  }

  // A round handed out to be played that never was, its worker lost: it is
  // handed out again, as wanting the notes it has yet to have.
  private roundLost = ({ id, revision }: RoundJob) => {
    this.roundStats.lost()
    const round = this.roundWithId(id)
    if (round !== undefined && round.askedRevision === revision) {
      round.askedRevision = round.notesRevision
    }
  }

  // the round sounding or on its way with this id, or none once gone by
  private roundWithId(id: number): Round | undefined {
    return [this.round, ...this.rounds].find(
      (each): each is Round => each?.id === id,
    )
  }

  // What a round plays, once played ahead; a round Hold keeps goes on with
  // the step it was on.
  private notesOf(round: Round | null): RoundNotes | null {
    const step = round?.step ?? this.step
    return round === null || round.picture === null || step === null
      ? null
      : { step, id: round.id, revision: round.notesRevision, ...round.picture }
  }

  setSendClock = (send: boolean) => {
    if (send && !this.sendClock && this.isPlaying) {
      this.clockSent = Math.floor(
        Math.max(0, this.beatAt(this.now())) * CLOCKS_PER_BEAT,
      )
    }
    this.sendClock = send
    this.sendTransport = send
  }

  /** The sounding transport beat, independent of step loops and lookahead. */
  transportBeat = (): number => {
    if (!this.isPlaying) {
      const preview = this.preview
      return preview === null
        ? 0
        : Math.max(
            0,
            (Math.min(this.now(), preview.end) - preview.time) /
              preview.msPerBeat,
          )
    }
    return Math.max(
      this.transportFrom,
      this.isPaused
        ? this.pausedBeat
        : this.beatAt(this.audibleNow(this.now())),
    )
  }

  setSendTransport = (send: boolean, position: boolean) => {
    this.sendTransport = send
    this.sendPosition = position
  }

  setExternalSync = (enabled: boolean) => {
    if (enabled !== this.externalSync && this.isPlaying) this.stop()
    this.externalSync = enabled
  }

  startSynced = (beat: number, time: number, offsetMs: number) => {
    if (this.isPaused) {
      this.resume(beat, time, offsetMs)
      return
    }
    this.stop()
    this.play(null, beat, time + offsetMs)
  }

  // Correct phase as well as tempo. Keep queued notes intact and bend future
  // scheduling gently (at most 2 ms per pulse) to reject arrival jitter.
  syncClock = (
    beat: number,
    time: number,
    bpm: number | null,
    offsetMs: number,
  ) => {
    if (!this.externalSync || !this.isPlaying || this.isPaused) return
    const target = Math.max(
      time + this.router.minimumLeadMs(time),
      time + this.startDelay(time) + offsetMs,
    )
    const error = target - this.timeAt(beat)
    const correction = Math.max(-2, Math.min(2, error * 0.2))
    this.setClock(this.beatAt(time), time + correction, bpm ?? this.tempo, {
      pivot: false,
    })
  }

  private transportMessage(
    message: "start" | "continue" | "stop",
    time: number,
  ) {
    if (this.sendTransport && !this.externalSync)
      this.router.clock(clockBytes(message), time)
  }

  // === Scheduling: lookahead, resume, receive, publish ===
  private positionMessage(beat: number, time: number) {
    if (!this.sendTransport || !this.sendPosition || this.externalSync) return
    const position = Math.min(16383, Math.max(0, Math.floor(beat * 4)))
    this.router.clock([0xf2, position & 0x7f, (position >> 7) & 0x7f], time)
  }

  // A modulation's CC still drives its setting either way; this is only
  // whether it goes out too.
  setSendModulationCCs = (send: boolean) => {
    this.sendModulationCCs = send
  }

  // How far an accent moves a velocity; the next note played hears it.
  setAccentAmount = (amount: number) => {
    if (amount === this.accentAmount) {
      return
    }
    this.previewRequest++
    this.accentAmount = amount
    this.command({ kind: "accent", amount })
    this.replayRounds()
  }

  /**
   * The step sounding now and how far through it, measured the way the
   * engine reads that step's envelopes — so a point recorded here plays
   * back at the moment it was played. A step whose mark is due but not yet
   * taken off by a tick counts as sounding, which keeps a recording exact
   * right at a step's edge. Null when stopped or paused, or before the
   * first step.
   */
  stepProgress = (): StepProgress | null => {
    // a paused sequence isn't moving through a step to record onto
    if (this.isPaused) {
      return null
    }
    const sounded = this.stepSounded()
    if (sounded === null) {
      return null
    }
    return {
      step: sounded.mark.step,
      time: Math.min(1, Math.max(0, sounded.along)),
      lengthBeats: sounded.mark.lengthBeats,
    }
  }

  // The step sounding now and how many times through it, which goes past 1
  // while Hold keeps it round after round; while paused, where it was held.
  private stepSounded = (): { mark: StepMark; along: number } | null => {
    if (!this.isPlaying) {
      return null
    }
    const now = this.pausedAt ?? this.audibleNow(this.now())
    let current = this.landed
    for (const mark of this.stepMarks) {
      if (mark.time > now) {
        break
      }
      current = mark
    }
    if (current === null) {
      return null
    }
    return {
      mark: current,
      along: (this.beatAt(now) - current.beat) / current.lengthBeats,
    }
  }

  /**
   * How far through `step` the playhead is, 0 to 1: as the sequence plays
   * it — starting over each time round while Hold keeps it — or else as a
   * click on it sounds it. Null while it isn't sounding.
   */
  playhead = (step: StepIndex): number | null => {
    const sounded = this.stepSounded()
    if (sounded !== null && sounded.mark.step === step) {
      return Math.max(0, sounded.along) % 1
    }
    const preview = this.preview
    if (preview === null || preview.step !== step) {
      return null
    }
    const now = this.now()
    if (now < preview.time || now >= preview.end) {
      return null
    }
    return (now - preview.time) / preview.msPerBeat / preview.lengthBeats
  }

  // Whether anything is sounding for a playhead to follow, which includes a
  // paused sequence: its playhead stays where it was held.
  sounding = (): boolean =>
    this.isPlaying || (this.preview !== null && this.now() < this.preview.end)

  // Allow enough lookahead for the slowest assigned output, including the
  // built-in audio device's buffering, and one worker ticker interval.
  private lookahead(now: number): number {
    return Math.max(this.lookaheadMs, this.router.minimumLeadMs(now) + TICK_MS)
  }

  // How long after Play the first beat lands: time for the first events to
  // be scheduled, and for the slowest output.
  private startDelay(now: number): number {
    return Math.max(this.startDelayMs, this.router.minimumLeadMs(now))
  }

  // Starts the sequence from `from` (its start when that is null or a step
  // it doesn't play), or plays a paused one on.
  play = (from: StepIndex | null = null, beat = 0, syncTime?: number) => {
    if (this.externalSync && syncTime === undefined) return
    if (this.isPaused) {
      this.resume()
      return
    }
    if (this.isPlaying || this.disposed) {
      return
    }
    this.previewRequest++
    const now = this.now()
    this.setClock(
      beat,
      Math.max(
        now + this.router.minimumLeadMs(now),
        (syncTime ?? now) + this.startDelay(now),
      ),
      this.patch.tempo,
      { pivot: false },
    )
    this.transportFrom = beat
    this.heldUntil = 0
    this.pending = []
    this.sent = []
    this.scheduledUntil = now
    this.scheduledBeat = beat
    this.behindAt = null
    this.stepMarks = []
    this.landed = null
    this.dotMarks = []
    this.rounds = []
    this.round = null
    this.lastScheduledTime = now
    this.clockSent = Math.ceil(beat * CLOCKS_PER_BEAT) - 1
    this.isPlaying = true
    this.ensureEngine()
    if (!this.isPlaying) return
    this.command({ kind: "start", from, beat })
    this.positionMessage(beat, now)
    this.transportMessage(beat === 0 ? "start" : "continue", this.anchorTime)
    this.ticker.start(this.tick)
    this.tick()
  }

  /**
   * Holds the sequence where it is: its step and playhead stay put and what
   * is sounding is silenced. What was sent ahead of the pause goes back to
   * be sent again, so Play plays on from that very beat.
   */
  pause = () => {
    if (!this.isPlaying || this.isPaused) {
      return
    }
    // the steps brought up to now, so they show where the sequence is held
    this.tick()
    if (!this.isPlaying) return
    this.ticker.stop()
    this.stats.idle()
    const now = this.now()
    // An outstanding worker reply may have left the dispatched horizon behind.
    this.recoverFromStall(now)
    this.pausedAt = now
    this.pausedBeat = this.beatAt(now)
    const ahead = this.sent.findIndex(({ time }) => time > now)
    this.pending = [
      ...(ahead === -1 ? [] : this.sent.slice(ahead).map(({ event }) => event)),
      ...this.pending,
    ]
    this.sent = []
    // and the clock's ticks after it
    this.clockSent = Math.max(
      -1,
      Math.min(this.clockSent, Math.floor(this.pausedBeat * CLOCKS_PER_BEAT)),
    )
    this.silencedUntil = this.horizon(now)
    // the notes yet to end, which include those sounding
    const ending = this.pending.filter(
      (event): event is NoteOffEvent => event.type === "noteOff",
    )
    this.router.panic(now, this.silencedUntil, ending)
    this.transportMessage("stop", now)
    this.isPaused = true
    this.command({ kind: "pause" })
  }

  /**
   * Plays on from the beat the pause held the sequence at, once the
   * silencing it sent is over: all that was to come lands as much later as
   * the pause lasted.
   */
  private resume(syncBeat?: number, syncTime?: number, offsetMs = 0) {
    const now = this.now()
    const pausedAt = this.pausedAt ?? now
    const resumeAt = Math.max(
      now + this.router.minimumLeadMs(now),
      (syncTime ?? now) + this.startDelay(now) + offsetMs,
      this.silencedUntil,
    )
    const futureMarks = [
      ...this.stepMarks,
      ...this.dotMarks,
      ...this.rounds,
    ].filter((mark) => mark.time > pausedAt)
    this.setClock(syncBeat ?? this.pausedBeat, resumeAt, this.patch.tempo, {
      pivot: false,
    })
    // Pause cancels queued notes. Resume remaps their visual marks onto the
    // same new beat clock as the replayed events; a hold is not wall time.
    for (const mark of futureMarks) mark.time = this.timeAt(mark.beat)
    if (syncBeat !== undefined) {
      this.pending = this.pending.filter(
        (event) => event.type !== "noteOn" || event.beat >= syncBeat,
      )
    }
    this.heldUntil = resumeAt
    this.scheduledUntil = now
    this.behindAt = null
    this.lastScheduledTime = Math.max(this.lastScheduledTime, now)
    this.pausedAt = null
    this.isPaused = false
    this.command({ kind: "resume" })
    this.positionMessage(this.pausedBeat, now)
    this.transportMessage("continue", resumeAt)
    this.ticker.start(this.tick)
    this.tick()
  }

  stop = () => {
    this.previewRequest++
    if (!this.isPlaying) {
      this.endPreview(this.now())
      this.ticker.stop()
      this.stats.idle()
      return
    }
    this.ticker.stop()
    this.stats.idle()
    const now = this.now()
    if (this.engine?.cancel() === true) this.engine = null
    this.rendering = false
    this.command({ kind: "stop", beat: Math.max(0, this.beatAt(now)) })
    const sounding = this.pending.filter(
      (event): event is NoteOffEvent => event.type === "noteOff",
    )
    this.router.panic(now, this.horizon(now), sounding)
    // a paused sequence sent its stop when it paused
    if (!this.isPaused) this.transportMessage("stop", now)
    this.pending = []
    this.sent = []
    this.pausedAt = null
    this.isPaused = false
    this.stepMarks = []
    this.landed = null
    this.dotMarks = []
    this.rounds = []
    this.round = null
    this.isPlaying = false
    this.upcomingJump = null
    this.landedJump = null
    this.step = null
    // the panic above silenced it
    this.dropPreview()
    this.voiceDots = null
    this.playingDots = null
    this.modulated = null
    this.roundNotes = null
  }

  panic = () => {
    this.previewRequest++
    if (this.isPlaying) {
      this.stop()
      return
    }
    this.ticker.stop()
    this.stats.idle()
    const now = this.now()
    this.router.panic(now, this.horizon(now))
    this.dropPreview()
  }

  /**
   * Ends the player for good: whatever is sounding, the sequence or a
   * clicked step, is silenced on the outputs, and the ticker and worker it
   * made are ended. Playing or previewing afterwards does nothing; disposing
   * again does nothing either.
   */
  dispose = () => {
    if (this.disposed) {
      return
    }
    this.previewRequest++
    // the ticker only runs while one of them is sounding; the panic stops it
    if (this.isPlaying || this.preview !== null) {
      this.panic()
    }
    this.ownTicker?.dispose()
    this.previewer.dispose()
    this.engine?.dispose()
    this.engine = null
    this.disposed = true
  }

  /**
   * Schedules what falls due within the lookahead, then shows where the
   * sequence has got to. What is due goes out first: the notes of the
   * rounds it comes to are played ahead after that, being only for show.
   */
  tick = () => {
    const now = this.now()
    this.sendPreview(now)
    if (this.isPaused) {
      return
    }
    if (!this.isPlaying) {
      this.stats.tick(now, this.now())
      if (this.previewPending.length === 0) {
        this.ticker.stop()
        this.stats.idle()
      }
      return
    }

    // what was sent and has come due is out of a pause's reach
    const ahead = this.sent.findIndex(({ time }) => time > now)
    this.sent = ahead === -1 ? [] : this.sent.slice(ahead)

    this.pruneClockHistory()
    if (this.rendering) {
      this.publish(now)
      return
    }
    this.recoverFromStall(now)
    // a tempo change keeps the current beat and bends time from here on
    if (!this.externalSync && this.patch.tempo !== this.tempo) {
      if (this.router.minimumLeadMs(now) > 0) {
        // Keep the tempo of everything already queued; the edit begins at
        // its settled horizon, including a hold's fixed release deadline.
        const beat = this.dispatchedBeat()
        this.setClock(beat, this.timeAt(beat), this.patch.tempo, {
          pivot: true,
        })
      } else {
        this.setClock(this.beatAt(now), now, this.patch.tempo, {
          pivot: false,
        })
      }
    }

    const lookahead = this.lookahead(now)
    this.rendering = true
    this.engine?.render(
      {
        now,
        anchorTime: this.anchorTime,
        anchorBeat: this.anchorBeat,
        tempo: this.tempo,
        lookaheadMs: lookahead,
        budget: this.renderBudget,
      },
      (rendered) =>
        runInAction(() => {
          this.rendering = false
          if (this.disposed || !this.isPlaying) return
          const profile = this.workerMetrics.profile
          if (profile === undefined) {
            this.receive(rendered, now)
            return
          }
          const dispatchAt = performance.now()
          try {
            this.receive(rendered, now)
          } finally {
            const elapsed = performance.now() - dispatchAt
            profile.dispatchMs += elapsed
            profile.maxDispatchMs = Math.max(profile.maxDispatchMs, elapsed)
          }
        }),
    )
  }

  private receive(rendered: PlaybackBatch, requestedAt: number) {
    const now = this.now()
    const deliveryStall = now - Math.max(requestedAt, this.scheduledUntil)
    if (
      !this.externalSync &&
      !this.isPaused &&
      deliveryStall > (this.behindAt === null ? STALL_TOLERANCE_MS : 0)
    ) {
      if (this.router.minimumLeadMs(now) > 0) {
        this.holdClock(this.dispatchedBeat(), deliveryStall)
      } else {
        this.setClock(
          this.anchorBeat,
          this.anchorTime + deliveryStall,
          this.tempo,
          { pivot: false },
        )
      }
      this.stats.stall(deliveryStall)
    }
    const toBeat = rendered.toBeat
    if (!this.externalSync && !this.isPaused) {
      let firstBeat = Infinity
      for (const events of [this.pending, rendered.events]) {
        for (const event of events) {
          const settled = rendered.done
            ? event.beat <= toBeat
            : event.beat < rendered.beat
          if (
            settled &&
            event.type !== "step" &&
            event.type !== "dot" &&
            this.sends(event)
          ) {
            firstBeat = Math.min(firstBeat, event.beat)
          }
        }
      }
      if (firstBeat !== Infinity) {
        const delay =
          now + this.router.minimumLeadMs(now) - this.timeAt(firstBeat)
        if (delay > 0 && this.router.minimumLeadMs(now) > 0) {
          this.holdClock(this.dispatchedBeat(), delay)
          this.stats.stall(delay)
        }
      }
    }
    const queued = this.rounds.length
    for (const round of rendered.rounds) {
      this.rounds.push({
        id: this.roundCount++,
        beat: round.beat,
        time: this.isPaused
          ? this.timeAt(round.beat)
          : Math.max(this.timeAt(round.beat), now),
        step: round.step,
        jump: jumpCue(this.patch, round.from, round.step),
        from: round.from,
        picture: null,
        notesRevision: -1,
        askedRevision: -1,
      })
    }
    for (const event of rendered.events) this.pending.push(event)
    this.pending.sort((a, b) => a.beat - b.beat)
    // A pause may overtake this reply. Keep the rendered continuation for
    // resume, but hand no notes or clock ticks to an output while paused.
    if (this.isPaused) {
      if (this.rounds.length > queued) this.previewer.wake()
      return
    }
    // What the render got through goes out: the whole lookahead, or where
    // the budget ran out, the rest waiting for the ticks after. Should they
    // fall behind, the sequence pauses for them, as for a stall.
    const settled = (beat: number) =>
      rendered.done ? beat <= toBeat : beat < rendered.beat
    const settledBeat = rendered.done ? toBeat : rendered.beat
    // A held/future clock can make a newer request end before music the
    // engine already settled. An empty reply cannot revoke that coverage
    // or clear an outstanding partial-budget barrier.
    if (this.externalSync || settledBeat >= this.scheduledBeat) {
      this.behindAt = rendered.done ? null : rendered.beat
    }
    if (this.behindAt !== null) {
      this.stats.fellBehind()
    }
    this.emitClock(rendered.beat, now)

    let due = 0
    while (due < this.pending.length && settled(this.pending[due].beat)) {
      const event = this.pending[due++]
      const at = this.timeAt(event.beat)
      const time = Math.max(at, now)
      if (event.type === "step") {
        this.stepMarks.push({
          time,
          beat: event.beat,
          lengthBeats: patchPaceLength(
            this.patch,
            stepPace(this.patch, event.step),
            event.beat,
          ),
          step: event.step,
          voiceDots: event.voiceDots,
        })
      } else if (event.type === "dot") {
        this.dotMarks.push({
          time,
          beat: event.beat,
          voice: event.voice,
          dot: event.dot,
        })
      } else if (this.sends(event)) {
        // An external timeline keeps moving during a scheduling stall. Skip
        // missed attacks instead of playing a backlog as a chord; releases
        // still go out so notes already sounding cannot get stuck.
        if (
          this.externalSync &&
          event.type === "noteOn" &&
          at < now - STALL_TOLERANCE_MS
        )
          continue
        const sentAt = this.sendTime(at, now)
        this.router.route(event, sentAt)
        this.sent.push({ event, time: sentAt })
      }
      this.lastScheduledTime = Math.max(this.lastScheduledTime, time)
    }
    this.pending = this.pending.slice(due)
    this.scheduledBeat = this.externalSync
      ? settledBeat
      : Math.max(this.scheduledBeat, settledBeat)
    this.scheduledUntil = this.timeAt(this.scheduledBeat)

    if (this.rounds.length > queued) {
      this.previewer.wake()
    }

    this.publish(now)
    this.stats.tick(requestedAt, this.now())
  }

  private publish(now: number) {
    let step = this.step
    let voiceDots = this.voiceDots
    while (this.stepMarks.length > 0 && this.stepMarks[0].time <= now) {
      step = this.stepMarks[0].step
      voiceDots = this.stepMarks[0].voiceDots
      this.landed = this.stepMarks[0]
      this.stepMarks.shift()
    }
    if (step !== this.step) {
      this.step = step
    }
    // a new array only when a step has sounded, so observers of an unchanged
    // step are not woken every tick
    if (voiceDots !== this.voiceDots) {
      this.voiceDots = voiceDots
    }

    let round = this.round
    while (this.rounds.length > 0 && this.rounds[0].time <= now) {
      round = this.rounds.shift() ?? null
    }
    this.upcomingJump = this.rounds[0]?.jump ?? null
    if (round !== this.round) {
      this.landedJump = round?.jump ?? null
      this.round = round
      this.roundNotes = this.notesOf(round)
    }

    if (this.dotMarks.length > 0 && this.dotMarks[0].time <= now) {
      const playingDots = [...(this.playingDots ?? [null, null, null, null])]
      while (this.dotMarks.length > 0 && this.dotMarks[0].time <= now) {
        const { voice, dot } = this.dotMarks[0]
        playingDots[voice] = dot
        this.dotMarks.shift()
      }
      this.playingDots = playingDots
    }

    // A new list only when something in it has changed, so a field showing
    // a setting is woken only when its value moves.
    const modulated =
      this.landed === null
        ? null
        : modulatedSettings(
            this.patch,
            this.landed.step,
            this.beatAt(this.audibleNow(now)) - this.landed.beat,
          )
    if (!sameSettings(modulated, this.modulated)) {
      this.modulated = modulated
    }
  }

  /**
   * After a stall — the page held up, or put to sleep — long enough that
   * events have gone by unsent, the sequence pauses for the time lost and
   * picks up where it was, rather than rushing out all that was due at once.
   * The notes keep their rhythm and the clock its pulse, nothing is dropped,
   * and a note sounding across the stall holds on until the sequence comes
   * to its end. Rendering that ran out of budget and fell behind pauses it
   * the same, however little it fell behind by: it is sure to go on.
   */
  private recoverFromStall(now: number) {
    if (this.externalSync) return
    const overdue = now - this.scheduledUntil
    if (overdue <= (this.behindAt === null ? STALL_TOLERANCE_MS : 0)) {
      return
    }
    if (this.router.minimumLeadMs(now) > 0) {
      this.holdClock(this.dispatchedBeat(), overdue)
    } else {
      this.setClock(
        this.behindAt ?? this.beatAt(this.scheduledUntil),
        now,
        this.tempo,
        { pivot: false },
      )
    }
    this.stats.stall(overdue)
  }

  // === Engine client and clock ===
  private command(command: PlaybackCommand) {
    this.engine?.command(command)
  }

  private ensureEngine() {
    if (this.engine !== null || this.disposed) return
    this.workerError = null
    const engine = this.makePlaybackWorker(
      this.patch,
      this.seed,
      (message) =>
        runInAction(() => {
          this.workerError = message
          // Fail closed: queued browser notes are cleared and released immediately.
          // A subsequent explicit Play creates a fresh worker and fresh run.
          this.stop()
          this.router.panic(this.now(), this.horizon(this.now()))
          this.engine?.dispose()
          this.engine = null
          this.rendering = false
        }),
      this.workerMetrics,
    )
    if (this.workerError !== null) {
      engine.dispose()
      return
    }
    this.engine = engine
    this.command({ kind: "actions", actions: this.actions })
    this.command({ kind: "selectedVoice", voice: this.selectedVoice })
    this.command({ kind: "accent", amount: this.accentAmount })
  }

  // When an event due at `time` goes out: then, or at once if that has gone
  // by, which counts as late.
  private sendTime(time: number, now: number): number {
    if (time >= now) {
      return time
    }
    this.stats.lateEvent(now - time)
    return now
  }

  private sends(event: EngineEvent): boolean {
    return (
      this.sendModulationCCs ||
      event.type !== "cc" ||
      event.source !== "modulation"
    )
  }

  // 24 to the quarter note, on the same grid the notes are scheduled against
  private emitClock(toBeat: number, now: number) {
    if (!this.sendClock || this.externalSync) {
      return
    }
    const due = Math.floor(toBeat * CLOCKS_PER_BEAT)
    const bytes = clockBytes("clock")
    for (let tick = this.clockSent + 1; tick <= due; tick++) {
      const time = this.sendTime(this.timeAt(tick / CLOCKS_PER_BEAT), now)
      this.router.clock(bytes, time)
      this.lastScheduledTime = Math.max(this.lastScheduledTime, time)
    }
    this.clockSent = Math.max(this.clockSent, due)
  }

  private audibleNow(now: number): number {
    if (this.externalSync || this.router.minimumLeadMs(now) === 0) {
      return Math.max(now, this.heldUntil)
    }
    // A worker reply cannot let the display run beyond dispatched music.
    return Math.min(
      Math.max(now, this.heldUntil),
      Math.max(this.scheduledUntil, this.heldUntil),
    )
  }

  private dispatchedBeat(): number {
    let beat = Math.max(this.transportFrom, this.behindAt ?? this.scheduledBeat)
    for (const sent of this.sent) beat = Math.max(beat, sent.event.beat)
    return beat
  }

  private holdClock(beat: number, delay: number) {
    this.setClock(beat, this.timeAt(beat) + delay, this.tempo, { pivot: true })
  }

  /**
   * The one way the clock anchor moves. A pivot keeps the segment already
   * handed to a buffered output valid up to `time`, so what it holds queued
   * stays in step; any other move discards the history, which would
   * otherwise shadow the new anchor (see clockHistory).
   */
  private setClock(
    beat: number,
    time: number,
    tempo: number,
    { pivot }: { pivot: boolean },
  ) {
    if (!pivot) {
      this.clockHistory = []
      this.anchorBeat = beat
      this.anchorTime = time
      this.tempo = tempo
      return
    }
    if (this.clockHistory.length === 0) {
      this.clockHistory.push({
        beat: this.anchorBeat,
        time: this.anchorTime,
        tempo: this.tempo,
      })
    }
    const last = this.clockHistory[this.clockHistory.length - 1]
    if (
      last.beat === beat &&
      last.time > this.now() &&
      this.clockHistory.length > 1
    ) {
      last.time = time
      last.tempo = tempo
    } else {
      this.clockHistory.push({ beat, time, tempo })
    }
    this.anchorBeat = beat
    this.anchorTime = time
    this.tempo = tempo
    this.pruneClockHistory()
  }

  // Drops segments a buffered output has passed. Only ever at the
  // conservative now: pruning at a future time would drop a segment
  // `beatAt(now)` still needs in the same tick.
  private pruneClockHistory() {
    const now =
      this.pausedAt ??
      Math.min(this.now(), Math.max(this.scheduledUntil, this.heldUntil))
    while (this.clockHistory.length > 1 && this.clockHistory[1].time <= now) {
      this.clockHistory.shift()
    }
    if (this.clockHistory.length === 1 && this.clockHistory[0].time <= now) {
      this.clockHistory = []
    }
  }

  // Pure: safe to ask about any time, past or future.
  private beatAt(time: number): number {
    if (this.clockHistory.length === 0) {
      return this.anchorBeat + ((time - this.anchorTime) * this.tempo) / 60000
    }
    let index = 0
    while (
      index + 1 < this.clockHistory.length &&
      this.clockHistory[index + 1].time <= time
    )
      index++
    const anchor = this.clockHistory[index]
    const beat = anchor.beat + ((time - anchor.time) * anchor.tempo) / 60000
    return Math.min(beat, this.clockHistory[index + 1]?.beat ?? Infinity)
  }

  // Pure, like beatAt.
  private timeAt(beat: number): number {
    if (this.clockHistory.length === 0) {
      return this.anchorTime + ((beat - this.anchorBeat) * 60000) / this.tempo
    }
    let index = this.clockHistory.length - 1
    while (index > 0 && this.clockHistory[index].beat > beat) index--
    const anchor = this.clockHistory[index]
    return anchor.time + ((beat - anchor.beat) * 60000) / anchor.tempo
  }

  private horizon(now: number): number {
    return Math.max(now, this.lastScheduledTime) + 1
  }
}

const noteKey = (event: { voice: VoiceIndex; channel: number; note: number }) =>
  `${event.voice}:${event.channel}:${event.note}`
