import {
  createEngine,
  type EngineEvent,
  type EngineFactory,
  type EngineLike,
  type StepAdvanceEvent,
} from "@midiseq/core"
import type {
  PlaybackBatch,
  PlaybackCommand,
  PlaybackWindow,
} from "./playbackProtocol"

const BEAT_EPSILON = 1e-9

/** Live mutation stays here. Snapshots leave only for round previews. */
export class PlaybackRunner {
  private engine: EngineLike | null = null
  private paused = false
  private seekBeat = 0
  constructor(private readonly factory: EngineFactory = createEngine) {}

  command(command: PlaybackCommand) {
    if (command.kind === "init") {
      this.dispose()
      this.engine = this.factory(command.patch, { seed: command.seed })
      return
    }
    const engine = this.engine
    if (engine === null) throw new Error("Playback engine has not initialized")
    switch (command.kind) {
      case "patch":
        engine.setPatch(command.patch)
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

  window(window: PlaybackWindow): PlaybackBatch {
    const toBeat =
      window.anchorBeat +
      ((window.now + window.lookaheadMs - window.anchorTime) * window.tempo) /
        60000
    return this.render(toBeat, window.budget)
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
  }
}
