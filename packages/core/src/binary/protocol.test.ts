import { describe, expect, it } from "vitest"
import { Engine } from "../engine/Engine"
import { createDefaultPatch } from "../entities/defaults"
import { decodeBinaryMessage, encodeBinaryMessage } from "./protocol"
import { BINARY_LIMITS, type BinaryCommand, type BinaryMessage } from "./types"

const identity = { sequence: 1, revision: 0, run: 1, job: null, engine: null }
const commands = (records: BinaryCommand[]): BinaryMessage => ({
  ...identity,
  kind: "commands",
  records,
})

describe("binary engine contract", () => {
  it("preserves full patches, signed and large envelope IDs and literal sentinel strings", () => {
    const patch = createDefaultPatch()
    patch.name = "#Infinity 🎹\u0000"
    patch.steps[0].envelopes = [-1, 2 ** 40, 1e100].map((id) => ({
      id,
      cc: 1,
      channel: 1,
      points: [{ time: 0, value: 127 }],
    }))
    const message = commands([
      { kind: "create", patch, options: { seed: NaN } },
      { kind: "patch", patch },
    ])
    expect(decodeBinaryMessage(encodeBinaryMessage(message))).toEqual(message)
  })

  it("preserves snapshot infinities, nulls, cursor state, and RNG continuation", () => {
    const patch = createDefaultPatch()
    patch.steps[0].notes = [60, 64]
    const engine = new Engine(patch, { seed: 0xffffffff })
    const before = engine.snapshot()
    engine.start()
    engine.render(1)
    const after = engine.snapshot()
    const message = commands([
      { kind: "restore", snapshot: before },
      { kind: "restore", snapshot: after },
    ])
    expect(decodeBinaryMessage(encodeBinaryMessage(message))).toEqual(message)
    const copy = decodeBinaryMessage(
      encodeBinaryMessage(commands([{ kind: "restore", snapshot: after }])),
    )
    if (copy.kind !== "commands" || copy.records[0].kind !== "restore")
      throw new Error("Expected restore")
    const restored = new Engine(patch, { from: copy.records[0].snapshot })
    expect(restored.render(4)).toEqual(engine.render(4))
  })

  it("keeps heterogeneous events at equal beats in original order without narrowing floats", () => {
    const message: BinaryMessage = {
      ...identity,
      kind: "results",
      records: [
        {
          kind: "event",
          event: {
            type: "noteOff",
            beat: 2 ** 40 + 0.25,
            voice: 3,
            note: 60.5,
            channel: 16,
          },
        },
        {
          kind: "event",
          event: {
            type: "program",
            beat: 2 ** 40 + 0.25,
            voice: 3,
            program: 127,
            channel: 16,
          },
        },
        {
          kind: "event",
          event: {
            type: "cc",
            beat: -0,
            cc: 127,
            value: 0.125,
            channel: 1,
            output: 2,
            source: "modulation",
          },
        },
        {
          kind: "event",
          event: {
            type: "step",
            beat: 0,
            position: 63,
            step: 0,
            voiceDots: [0, 31, 2, 3],
          },
        },
        { kind: "event", event: { type: "dot", beat: 0, voice: 2, dot: 31 } },
        {
          kind: "event",
          event: {
            type: "noteOn",
            beat: 0,
            voice: 2,
            note: 127,
            velocity: 126.25,
            channel: 1,
          },
        },
        {
          kind: "rendered",
          done: false,
          beat: 0.25,
          spent: 4096,
          toBeat: 1,
          ms: null,
        },
        {
          kind: "status",
          position: 63,
          isStarted: true,
          nextStepBeat: Infinity,
        },
      ],
    }
    expect(decodeBinaryMessage(encodeBinaryMessage(message))).toEqual(message)
  })

  it("round trips empty, dense and ordered command batches with safe identity boundaries", () => {
    for (const records of [
      [],
      Array.from(
        { length: 4096 },
        (_, i): BinaryCommand => ({
          kind: "render",
          beat: i + 0.125,
          budget: 0xffffffff,
        }),
      ),
    ]) {
      const message = {
        ...commands(records),
        sequence: Number.MAX_SAFE_INTEGER,
        revision: Number.MAX_SAFE_INTEGER,
        run: 0,
        job: 0,
        engine: Number.MAX_SAFE_INTEGER,
      }
      expect(decodeBinaryMessage(encodeBinaryMessage(message))).toEqual(message)
    }
    const message = commands([
      {
        kind: "controls",
        actions: { hold: false, sync: true },
        selectedVoice: 3,
        accentAmount: -0,
      },
      { kind: "queue", step: null },
      { kind: "start", beat: 1 / 3, from: 63 },
      { kind: "pause" },
      { kind: "resume" },
      { kind: "stop", beat: -1 },
      { kind: "continue", budget: 1 },
      { kind: "cancel" },
    ])
    expect(decodeBinaryMessage(encodeBinaryMessage(message))).toEqual(message)
  })

  it("rejects every truncated prefix and inconsistent headers before decoding a command", () => {
    const bytes = encodeBinaryMessage(
      commands([{ kind: "start", beat: 1, from: null }]),
    )
    for (let length = 0; length < bytes.byteLength; length++)
      expect(() => decodeBinaryMessage(bytes.slice(0, length))).toThrow()
    for (const [offset, value] of [
      [0, 0],
      [4, 2],
      [6, 255],
      [8, 1],
      [12, 0xffffffff],
      [56, 1],
      [64, 255],
      [66, 1],
      [68, 0xffffffff],
    ]) {
      const broken = bytes.slice(0)
      new DataView(broken).setUint32(offset, value, true)
      expect(() => decodeBinaryMessage(broken)).toThrow()
    }
  })

  it("rejects detached, oversized and unsafe identity buffers deterministically", () => {
    const bytes = encodeBinaryMessage(commands([]))
    structuredClone(bytes, { transfer: [bytes] })
    expect(() => decodeBinaryMessage(bytes)).toThrow(/detached|header/i)
    expect(() =>
      decodeBinaryMessage(new ArrayBuffer(BINARY_LIMITS.bytes + 1)),
    ).toThrow(/limit/i)
    expect(() =>
      encodeBinaryMessage({ ...commands([]), sequence: 2 ** 53 }),
    ).toThrow()
  })
  it("allows resident export requests without a patch while strictly validating every present patch", () => {
    const options = {
      voices: [0] as (0 | 1 | 2 | 3)[],
      ccs: [],
      layout: "combined" as const,
      passes: 1,
    }
    const message = commands([{ kind: "export", options, budget: 128 }])
    expect(decodeBinaryMessage(encodeBinaryMessage(message))).toEqual(message)
    const patch = createDefaultPatch()
    patch.voices[0].gate = 9
    expect(() =>
      encodeBinaryMessage(
        commands([{ kind: "export", patch, options, budget: 128 }]),
      ),
    ).toThrow()
    expect(() => encodeBinaryMessage(message, { receiver: "wasm" })).toThrow()
  })
})
