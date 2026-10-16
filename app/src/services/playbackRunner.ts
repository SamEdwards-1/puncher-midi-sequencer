import {
  applyBinaryPatchCommand,
  BINARY_LIMITS,
  type BinaryCommand,
  type BinaryIdentity,
  BinaryProtocolError,
  createEngine,
  type EngineEvent,
  type EngineFactory,
  type EngineLike,
  type EngineSnapshot,
  enginePatch,
  type PatchJSON,
  type StepIndex,
  type WasmEngine,
} from "@midiseq/core"
import type {
  PlaybackBatch,
  PlaybackCommand,
  PlaybackWindow,
} from "./playbackProtocol"
import {
  createPlaybackResultState,
  encodePlaybackSnapshotRecord,
  MAX_PLAYBACK_ROUNDS,
  nativeSnapshotRecord,
  type PlaybackResultLimits,
  packPlaybackBatch,
  RawPlaybackResult,
} from "./playbackResult"

export class PlaybackResync extends Error {
  constructor(readonly revision: number) {
    super("Playback patch base mismatch")
  }
}

const BEAT_EPSILON = 1e-9

function playbackHorizon(window: PlaybackWindow): number {
  const beat =
    window.anchorBeat +
    ((window.now + window.lookaheadMs - window.anchorTime) * window.tempo) /
      60000
  if (!Number.isFinite(beat))
    throw new Error("Expected finite playback horizon")
  return beat
}

/** Live mutation stays here. Snapshots leave only for round previews. */
export class PlaybackRunner {
  private engine: EngineLike | null = null
  private paused = false
  private patch: PatchJSON | null = null
  private revision = 0
  private seekBeat = 0
  private readonly resultState
  constructor(
    private readonly factory: EngineFactory = createEngine,
    limits: PlaybackResultLimits = BINARY_LIMITS,
  ) {
    this.resultState = createPlaybackResultState(limits)
  }

  command(command: PlaybackCommand) {
    if (command.kind === "init") {
      this.dispose()
      this.engine = this.factory(command.patch, { seed: command.seed })
      this.patch = command.patch
      return
    }
    const engine = this.engine
    if (engine === null) throw new Error("Playback engine has not initialized")
    switch (command.kind) {
      case "patch":
        engine.setPatch(command.patch)
        this.patch = command.patch
        break
      case "actions":
        engine.setActions(command.actions)
        break
      case "selectedVoice":
        engine.selectedVoice = command.voice
        break
      case "accent":
        engine.accentAmount = command.amount
        break
      case "queue":
        engine.queueStep(command.step)
        break
      case "start":
        this.paused = false
        this.seekBeat = command.beat ?? 0
        engine.start(0, command.from)
        break
      case "pause":
        this.paused = true
        break
      case "resume":
        this.paused = false
        break
      case "stop":
        this.paused = false
        engine.stop(command.beat)
        break
    }
  }

  /** Validate a complete admitted packet before mutating engine/transport state. */
  batch(records: BinaryCommand[], revision: number): PlaybackBatch | undefined {
    const window = this.apply(records, revision)
    return window ? this.window(window) : undefined
  }
  batchBuffer(records: BinaryCommand[], identity: BinaryIdentity): ArrayBuffer {
    const window = this.apply(records, identity.revision)
    if (!window) return packPlaybackBatch(null, identity, this.resultState)
    return this.renderBuffer(playbackHorizon(window), window.budget, identity)
  }
  private apply(
    records: BinaryCommand[],
    revision: number,
  ): PlaybackWindow | undefined {
    let projected = this.patch,
      base = this.revision,
      created = false
    for (const [i, record] of records.entries()) {
      if (
        ![
          "create",
          "patch",
          "controls",
          "queue",
          "start",
          "pause",
          "resume",
          "stop",
          "window",
          "savedScalarPatch",
          "patchDelta",
          "envelopePoints",
        ].includes(record.kind)
      )
        throw new Error("Unsupported playback ingress record")
      if (record.kind === "create") {
        if (
          i !== 0 ||
          this.engine !== null ||
          created ||
          Object.keys(record.options).some((key) => key !== "seed")
        )
          throw new Error("Invalid playback initialization")
        projected = record.patch
        created = true
        base = revision
        continue
      }
      if (projected === null)
        throw new Error("Playback engine has not initialized")
      if (record.kind === "window") {
        if (i !== records.length - 1 || record.budget > 4096)
          throw new Error("Playback window must end a bounded batch")
        playbackHorizon(record)
        continue
      }
      if (
        record.kind === "savedScalarPatch" ||
        record.kind === "patchDelta" ||
        record.kind === "envelopePoints"
      ) {
        if (record.baseRevision !== base)
          throw new PlaybackResync(this.revision)
        if (
          record.kind === "envelopePoints" &&
          projected.steps[record.step].envelopes.filter(
            (e) => String(e.id) === String(record.envelopeId),
          ).length !== 1
        )
          throw new PlaybackResync(this.revision)
        if (
          (record.kind === "envelopePoints" ||
            (record.kind === "savedScalarPatch" &&
              record.voice !== null &&
              record.field === "patternLength") ||
            (record.kind === "patchDelta" &&
              record.changes.some(
                (change) => change.kind !== "root" && change.kind !== "modOut",
              ))) &&
          projected.modulations.some(
            (m) =>
              m.target.kind === "voice" &&
              ["preset", "euclidHits", "euclidLength", "euclidRotate"].includes(
                m.target.setting,
              ),
          )
        )
          throw new PlaybackResync(this.revision)
      }
      projected = applyBinaryPatchCommand(projected, record)
      if (!["pause", "resume"].includes(record.kind)) base = revision
    }
    if (projected === null) throw new Error("Missing playback patch")
    const native: BinaryCommand[] = []
    let nextPaused = this.paused,
      nextSeek = this.seekBeat,
      current = this.patch
    for (const record of records) {
      if (record.kind === "create") {
        this.command({
          kind: "init",
          patch: record.patch,
          seed: record.options.seed ?? 1,
        })
        current = record.patch
        // Creation uses a separate native handle allocation. Establish the
        // admitted revision before any compact edits in this or a later packet.
        native.push({ kind: "controls" })
        continue
      }
      if (record.kind === "pause") {
        nextPaused = true
        continue
      }
      if (record.kind === "resume") {
        nextPaused = false
        continue
      }
      if (record.kind === "window") continue
      if (record.kind === "start" || record.kind === "stop") nextPaused = false
      if (record.kind === "patch")
        native.push({ kind: "runtimePatch", patch: enginePatch(record.patch) })
      else if (record.kind === "start") {
        nextSeek = record.beat
        native.push({ ...record, beat: 0 })
      } else native.push(record)
    }
    const engine = this.engine
    if (engine === null) throw new Error("Playback engine has not initialized")
    const wasm = engine as EngineLike & {
      applyBatch?: (commands: BinaryCommand[], revision: number) => unknown
      applyBatchBuffer?: (
        commands: BinaryCommand[],
        revision: number,
      ) => ArrayBuffer
    }
    if (wasm.applyBatchBuffer) wasm.applyBatchBuffer(native, revision)
    else if (wasm.applyBatch) wasm.applyBatch(native, revision)
    else
      for (const record of records) {
        if (
          record.kind === "create" ||
          record.kind === "pause" ||
          record.kind === "resume" ||
          record.kind === "window"
        )
          continue
        if (current === null) throw new Error("Missing playback patch")
        const next = applyBinaryPatchCommand(current, record)
        if (next !== current) {
          engine.setPatch(next)
          current = next
        }
        switch (record.kind) {
          case "controls":
            if (record.actions) engine.setActions(record.actions)
            if (record.selectedVoice !== undefined)
              engine.selectedVoice = record.selectedVoice
            if (record.accentAmount !== undefined)
              engine.accentAmount = record.accentAmount
            break
          case "queue":
            engine.queueStep(record.step)
            break
          case "start":
            engine.start(0, record.from)
            break
          case "stop":
            engine.stop(record.beat)
            break
        }
      }
    this.patch = projected
    this.revision = revision
    this.paused = nextPaused
    this.seekBeat = nextSeek
    const window = records.at(-1)
    return window?.kind === "window" ? window : undefined
  }

  window(window: PlaybackWindow): PlaybackBatch {
    return this.render(playbackHorizon(window), window.budget)
  }

  private progress<S>(
    toBeat: number,
    budget: number,
    render: (
      beat: number,
      budget: number,
      retain: boolean,
    ) => { done: boolean; beat: number; spent: number; step: StepIndex | null },
    snapshot: () => S,
    round: (beat: number, step: StepIndex | null, from: S) => void,
    maxRounds = Infinity,
  ) {
    const engine = this.engine
    if (!engine) throw Error("Playback engine has not initialized")
    let spent = 0,
      rounds = 0
    const result = (done: boolean, beat: number) => ({ done, beat, spent })
    if (this.paused || !engine.isStarted) return result(true, toBeat)
    const advance = (beat: number, retain = true) => {
      const value = render(beat, budget, retain)
      budget -= value.spent
      spent += value.spent
      return value
    }
    if (this.seekBeat > 0) {
      const skipped = advance(this.seekBeat - BEAT_EPSILON, false)
      if (!skipped.done || budget <= 0) return result(false, this.seekBeat)
      this.seekBeat = 0
    }
    while (engine.isStarted && engine.nextStepBeat <= toBeat) {
      if (rounds >= maxRounds) return result(false, engine.nextStepBeat)
      const beat = engine.nextStepBeat,
        before = advance(beat - BEAT_EPSILON)
      if (!before.done) return result(false, before.beat)
      if (budget <= 0) return result(false, beat)
      const from = snapshot(),
        landing = advance(beat)
      round(beat, landing.step, from)
      rounds++
      if (!landing.done) return result(false, landing.beat)
    }
    const rest = advance(toBeat)
    return result(rest.done, rest.beat)
  }
  private objectRender(
    toBeat: number,
    budget: number,
    maxRounds = Infinity,
    admitSnapshot?: (snapshot: EngineSnapshot) => void,
  ) {
    const engine = this.engine
    if (!engine) throw Error("Playback engine has not initialized")
    const start = performance.now(),
      events: EngineEvent[] = [],
      rounds: PlaybackBatch["rounds"] = []
    const result = this.progress(
      toBeat,
      budget,
      (beat, budget, retain) => {
        const rendered = engine.render(beat, budget)
        if (retain) events.push(...rendered.events)
        const landed = rendered.events.find((event) => event.type === "step")
        return {
          ...rendered,
          step: landed?.type === "step" ? landed.step : null,
        }
      },
      () => {
        const snapshot = engine.snapshot()
        admitSnapshot?.(snapshot)
        return snapshot
      },
      (beat, step, from) => rounds.push({ beat, step, from }),
      maxRounds,
    )
    return {
      spent: result.spent,
      batch: {
        events,
        rounds,
        done: result.done,
        beat: result.beat,
        toBeat,
        ms: performance.now() - start,
      },
    }
  }
  render(toBeat: number, budget: number): PlaybackBatch {
    return this.objectRender(toBeat, budget).batch
  }
  private renderBuffer(
    toBeat: number,
    budget: number,
    identity: BinaryIdentity,
  ): ArrayBuffer {
    const engine = this.engine
    if (!engine) throw Error("Playback engine has not initialized")
    const native = engine as EngineLike & Pick<WasmEngine, "applyBatchBuffer">
    const status = () => ({
      position: engine.position,
      isStarted: engine.isStarted,
      nextStepBeat: engine.nextStepBeat,
    })
    // Bound snapshot assembly/decoding per response; an incomplete horizon is
    // continued through ordinary done/beat semantics, without dropping events.
    if (!native.applyBatchBuffer) {
      const snapshots: Uint8Array[] = []
      let snapshotBytes = 0
      const result = this.objectRender(
        toBeat,
        budget,
        MAX_PLAYBACK_ROUNDS,
        (snapshot) => {
          // Bound object-snapshot retention as it is produced, not only after all
          // rounds have accumulated. Final packing reuses this one encoding.
          const record = encodePlaybackSnapshotRecord(snapshot, identity)
          if (record.byteLength > this.resultState.limits.bytes - snapshotBytes)
            throw new BinaryProtocolError(
              "limit",
              "Playback snapshot byte budget",
            )
          snapshotBytes += record.byteLength
          snapshots.push(record)
        },
      )
      return packPlaybackBatch(
        result.batch,
        identity,
        this.resultState,
        status(),
        result.spent,
        snapshots,
      )
    }
    const start = performance.now(),
      builder = new RawPlaybackResult(identity, this.resultState)
    const controls = (): BinaryCommand => ({
      kind: "controls",
      actions: { ...engine.actions },
      selectedVoice: engine.selectedVoice,
      accentAmount: engine.accentAmount,
    })
    const render = (beat: number, budget: number, retain: boolean) => {
      // Match the convenience facade's JS budget semantics; the native ABI only
      // accepts bounded u32 work. NaN continues until the horizon is complete.
      const maximum =
        Number.isNaN(budget) || budget === Infinity
          ? Infinity
          : Math.max(0, Math.ceil(budget))
      let spent = 0,
        step: StepIndex | null = null
      for (;;) {
        const rendered = builder.append(
          native.applyBatchBuffer(
            [
              controls(),
              { kind: "render", beat, budget: Math.min(4096, maximum - spent) },
            ],
            this.revision,
          ),
          retain,
        )
        spent += rendered.spent
        step ??= rendered.step
        if (rendered.done || spent >= maximum)
          return { ...rendered, spent, step }
      }
    }
    const result = this.progress(
      toBeat,
      budget,
      render,
      () =>
        nativeSnapshotRecord(
          native.applyBatchBuffer(
            [controls(), { kind: "snapshot" }],
            this.revision,
          ),
        ),
      (beat, step, record) => builder.round(beat, step, record),
      MAX_PLAYBACK_ROUNDS,
    )
    return builder.finish(
      {
        done: result.done,
        beat: result.beat,
        toBeat,
        ms: performance.now() - start,
      },
      status(),
      result.spent,
    )
  }

  dispose() {
    const raw = this.engine as
      | (EngineLike & Partial<Pick<WasmEngine, "applyBatchBuffer">>)
      | null
    if (raw?.applyBatchBuffer) raw.applyBatchBuffer([{ kind: "dispose" }])
    else this.engine?.dispose?.()
    this.engine = null
    this.patch = null
    this.resultState.snapshot = null
  }
}
