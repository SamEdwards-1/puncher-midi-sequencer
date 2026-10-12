import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import {
  createDefaultPatch,
  createEngine,
  Engine,
  WasmRuntime,
} from "@midiseq/core"
import { describe, expect, it } from "vitest"
import type { PlaybackBatch } from "./playbackProtocol"
import { PlaybackRunner } from "./playbackRunner"

const wasm = new WasmRuntime(
  (
    await WebAssembly.instantiate(
      readFileSync(resolve("../packages/core/src/wasm/engine.wasm")),
    )
  ).instance,
)
describe("resident playback engine", () => {
  const patch = createDefaultPatch()
  patch.steps[0].notes = [60, 64]

  for (const [name, factory] of [
    ["typescript", createEngine],
    ["wasm", wasm.createEngine],
  ] as const) {
    it(`${name} preserves bounded continuation and snapshot rounds across ordered edits`, () => {
      const runner = new PlaybackRunner(factory)
      runner.command({ kind: "init", patch, seed: 19 })
      runner.command({ kind: "start", from: null })
      const events = []
      let batch: PlaybackBatch
      do {
        batch = runner.render(4, 3)
        events.push(...batch.events)
      } while (!batch.done)
      const expected = new Engine(patch, { seed: 19 })
      expected.start()
      expect(events).toEqual(expected.render(4).events)
      runner.command({ kind: "actions", actions: { hold: true } })
      runner.command({ kind: "selectedVoice", voice: 2 })
      runner.command({ kind: "accent", amount: 30 })
      runner.command({ kind: "queue", step: 1 })
      const next = runner.render(8, 4096)
      expect(next.rounds[0].from.actions.hold).toBe(true)
      expect(next.rounds[0].from.selectedVoice).toBe(2)
      runner.command({ kind: "stop", beat: 8 })
      expect(runner.render(9, 4096).events).toEqual([])
      runner.dispose()
    })
  }
})
