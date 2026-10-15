import {
  applyBinaryPatchCommand,
  type BinaryCommand,
  createEngine,
  type EngineEvent,
  type EngineFactory,
  type EngineLike,
  enginePatch,
  type PatchJSON,
  type StepAdvanceEvent,
} from "@midiseq/core"
import type {
  PlaybackBatch,
  PlaybackCommand,
  PlaybackWindow,
} from "./playbackProtocol"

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
  constructor(private readonly factory: EngineFactory = createEngine) {}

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
    }
    if (wasm.applyBatch) wasm.applyBatch(native, revision)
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
    return window?.kind === "window" ? this.window(window) : undefined
  }

  window(window: PlaybackWindow): PlaybackBatch {
    return this.render(playbackHorizon(window), window.budget)
  }

  render(toBeat: number, budget: number): PlaybackBatch {
    const engine = this.engine
    if (engine === null) throw new Error("Playback engine has not initialized")
    const start = performance.now()
    const events: EngineEvent[] = []
    const rounds: PlaybackBatch["rounds"] = []
    const result = (done: boolean, beat: number): PlaybackBatch => ({
      events,
      rounds,
      done,
      beat,
      toBeat,
      ms: performance.now() - start,
    })
    if (this.paused || !engine.isStarted) return result(true, toBeat)
    // Replay in the worker with the same budget as ordinary playback. Drop
    // the prefix rather than sending an entire song's notes after a locate.
    if (this.seekBeat > 0) {
      const skipped = engine.render(this.seekBeat - BEAT_EPSILON, budget)
      budget -= skipped.spent
      if (!skipped.done || budget <= 0) return result(false, this.seekBeat)
      this.seekBeat = 0
    }
    const render = (beat: number) => {
      const rendered = engine.render(beat, budget)
      budget -= rendered.spent
      events.push(...rendered.events)
      return rendered
    }
    while (engine.isStarted && engine.nextStepBeat <= toBeat) {
      const beat = engine.nextStepBeat
      const before = render(beat - BEAT_EPSILON)
      if (!before.done) return result(false, before.beat)
      if (budget <= 0) return result(false, beat)
      const from = engine.snapshot()
      const landing = render(beat)
      const landed = landing.events.find(
        (event): event is StepAdvanceEvent => event.type === "step",
      )
      rounds.push({ beat, step: landed?.step ?? null, from })
      if (!landing.done) return result(false, landing.beat)
    }
    const rest = render(toBeat)
    return result(rest.done, rest.beat)
  }

  dispose() {
    this.engine?.dispose?.()
    this.engine = null
    this.patch = null
  }
}
