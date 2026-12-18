import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { Engine, renderThrough } from "../engine/Engine"
import { playRound, previewStep, stepEvents } from "../engine/stepPreview"
import { createDefaultPatch } from "../entities/defaults"
import { PatchSchema } from "../entities/schema"
import { exportMidi, exportStepMidi, sequenceEvents } from "../file/midiExport"
import { denseFixture, parityFixtures } from "./parityFixtures"
import { WasmRuntime } from "./WasmRuntime"

const bytes = readFileSync(new URL("./engine.wasm", import.meta.url))
const wasm = new WasmRuntime((await WebAssembly.instantiate(bytes)).instance)
const options = { seed: 0xffff_ffff, accentAmount: 23.5 }
const midiOptions = {
  ...options,
  voices: [0, 1, 2, 3] as const,
  ccs: [{ cc: 21, channel: 3 }],
  layout: "combined" as const,
  passes: 2,
}

describe("Rust/WASM differential contract", () => {
  it("uses a voice scale after transposition without moving the other voice or changing hit times", () => {
    const patch = createDefaultPatch()
    patch.scale = {
      tonic: 0,
      name: "major",
      steps: [0, 2, 4, 5, 7, 9, 11],
      fit: "up",
    }
    patch.steps[0].notes = [53]
    patch.voices[1] = {
      ...patch.voices[1],
      enabled: true,
      rule: "lowest",
      transposeAmt: 12,
      scale: { ...patch.scale, tonic: 7 },
    }
    for (const engine of [undefined, wasm.createEngine]) {
      const hits = stepEvents(patch, 0, {}, engine).flatMap((e) =>
        e.type === "noteOn" ? [[e.voice, e.beat, e.note]] : [],
      )
      expect(hits).toEqual([
        [0, 0, 53],
        [1, 0, 66],
      ])
    }
  })
  for (const id of [-1, 2 ** 32, 1e20, 1e100]) {
    it(`preserves schema-valid envelope ID ${id} through rendering, restore and live edits`, () => {
      const patch = createDefaultPatch()
      patch.steps[0].envelopes = [
        { id, cc: 20, channel: 1, points: [{ time: 0, value: 64 }] },
      ]
      const checked = PatchSchema(patch)
      const ts = new Engine(checked)
      const rust = wasm.createEngine(checked)
      try {
        ts.start()
        rust.start()
        expect(rust.render(0)).toEqual(ts.render(0))
        const snapshot = ts.snapshot()
        expect(rust.snapshot()).toEqual(snapshot)
        expect(snapshot.runtime.envelope?.sent[id]).toBe(64)
        expect(
          Object.keys(rust.snapshot().runtime.envelope?.sent ?? {}),
        ).toEqual([String(id)])
        rust.restore(snapshot)
        expect(rust.render(0.1)).toEqual(ts.render(0.1))
        const fork = wasm.createEngine(checked, { from: snapshot })
        try {
          expect(fork.render(0.1).events).toEqual([])
        } finally {
          fork.dispose()
        }
        const edited = structuredClone(checked)
        edited.steps[0].envelopes[0].points[0].value = 80
        ts.setPatch(edited)
        rust.setPatch(edited)
        expect(rust.render(0.2)).toEqual(ts.render(0.2))
        expect(rust.snapshot()).toEqual(ts.snapshot())
      } finally {
        rust.dispose()
      }
    })
  }
  for (const budget of [NaN, -Infinity, -1, 0, 0.25, 1.5, Infinity]) {
    it(`preserves TypeScript comparison semantics for budget ${budget}`, () => {
      const patch = denseFixture()
      const ts = new Engine(patch)
      const rust = wasm.createEngine(patch)
      ts.start()
      rust.start()
      try {
        const expected = ts.render(63.9, budget)
        const actual = rust.render(63.9, budget)
        expect(actual.done).toBe(expected.done)
        expect(actual.spent).toBe(expected.spent)
        expect(actual.events).toEqual(expected.events)
        expect(rust.snapshot()).toEqual(ts.snapshot())
      } finally {
        rust.dispose()
      }
    })
  }
  it("does not replace an explicit infinite render budget with the default budget", () => {
    const patch = denseFixture()
    patch.pace = "16bar"
    patch.voices.forEach((v) => {
      v.pace = "32ndT"
    })
    const rust = wasm.createEngine(patch)
    try {
      rust.start()
      expect(rust.render(63.99, Infinity).done).toBe(true)
    } finally {
      rust.dispose()
    }
  })
  for (const { name, patch } of parityFixtures()) {
    it(`preserves ordered events, RNG and snapshot state for ${name}`, () => {
      const ts = new Engine(patch, options)
      const rust = wasm.createEngine(patch, options)
      ts.start(-0.25)
      rust.start(-0.25)
      try {
        for (let round = 0; round < 4; round++) {
          const beat = ts.nextStepBeat
          expect(rust.render(beat, 1)).toEqual(ts.render(beat, 1))
          // A tiny budget stops among the equal-beat voice candidates.
          for (;;) {
            const a = ts.render(beat + 0.6, 7)
            expect(rust.render(beat + 0.6, 7)).toEqual(a)
            if (a.done) break
          }
          expect(rust.snapshot()).toEqual(ts.snapshot())
        }
        expect(rust.stop(ts.nextStepBeat)).toEqual(ts.stop(ts.nextStepBeat))
      } finally {
        rust.dispose()
      }
    })
  }

  it("preserves zero-budget continuation and live edits after an empty envelope", () => {
    const patch = createDefaultPatch()
    patch.steps[0].notes = [60, 64]
    const ts = new Engine(patch)
    const rust = wasm.createEngine(patch)
    ts.start()
    rust.start()
    expect(rust.render(0, 0)).toEqual(ts.render(0, 0))
    expect(rust.render(0.177)).toEqual(ts.render(0.177))
    const edited = structuredClone(patch)
    edited.steps[0].envelopes = [
      { id: 1, cc: 74, channel: 3, points: [{ time: 0, value: 63.5 }] },
    ]
    edited.voices[0].patternLength = 3
    ts.setPatch(edited)
    rust.setPatch(edited)
    ts.queueStep(7)
    rust.queueStep(7)
    ts.setActions({ flip: true, transpose: true })
    rust.setActions({ flip: true, transpose: true })
    expect(rust.render(3, 2)).toEqual(ts.render(3, 2))
    const snapshot = ts.snapshot()
    expect(rust.snapshot()).toEqual(snapshot)
    const fork = wasm.createEngine(edited, { from: snapshot })
    try {
      expect([...renderThrough(fork, 5, 3)]).toEqual([
        ...renderThrough(ts, 5, 3),
      ])
      rust.restore(snapshot)
      expect([...renderThrough(rust, 5, 3)]).toEqual([
        ...renderThrough(new Engine(edited, { from: snapshot }), 5, 3),
      ])
      expect(snapshot.runtime.envelope?.nextBeat).not.toBe(5)
    } finally {
      rust.dispose()
      fork.dispose()
    }
  })

  it("preserves Infinity sentinels and snapshot independence before starting and after samples end", () => {
    const patch = createDefaultPatch()
    const rust = wasm.createEngine(patch)
    const ts = new Engine(patch)
    try {
      expect(rust.snapshot()).toEqual(ts.snapshot())
      ts.start()
      rust.start()
      expect(rust.render(0.49)).toEqual(ts.render(0.49))
      expect(rust.snapshot()).toEqual(ts.snapshot())
      expect(rust.snapshot().runtime.envelope?.nextBeat).toBe(Infinity)
    } finally {
      rust.dispose()
    }
  })

  it("preserves step preview, step events, round preview, MIDI bytes and streaming audio input events", () => {
    const patch = denseFixture()
    for (const step of [0, 2, 4, 6, 40]) {
      expect(previewStep(patch, step, options, wasm.createEngine)).toEqual(
        previewStep(patch, step, options),
      )
      expect(stepEvents(patch, step, options, wasm.createEngine)).toEqual(
        stepEvents(patch, step, options),
      )
      expect(
        exportStepMidi(patch, step, midiOptions, wasm.createEngine),
      ).toEqual(exportStepMidi(patch, step, midiOptions))
    }
    const ts = new Engine(patch, options)
    ts.start()
    ts.render(0.37)
    const rust = wasm.createEngine(patch, { ...options, from: ts.snapshot() })
    try {
      expect(playRound(rust)).toEqual(playRound(ts))
    } finally {
      rust.dispose()
    }
    expect(exportMidi(patch, midiOptions, wasm.createEngine)).toEqual(
      exportMidi(patch, midiOptions),
    )
    expect([...sequenceEvents(patch, midiOptions, wasm.createEngine)]).toEqual([
      ...sequenceEvents(patch, midiOptions),
    ])
  })
})
