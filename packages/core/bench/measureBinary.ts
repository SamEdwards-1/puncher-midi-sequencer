import { performance } from "node:perf_hooks"
import { serialize } from "node:v8"
import {
  decodeBinaryMessage,
  encodeBinaryMessage,
  inspectBinaryMessage,
} from "../src/binary/protocol"
import type { BinaryMessage, BinaryResult } from "../src/binary/types"
import { createDefaultPatch } from "../src/entities/defaults"
import { decodeEngineJSON, encodeEngineJSON } from "../src/wasm/engineJSON"

const identity = { sequence: 1, revision: 1, run: 1, job: 1, engine: 1 }
const eventRecords = (count: number): BinaryResult[] =>
  Array.from({ length: count }, (_, index) => {
    const beat = Math.floor(index / 6) / 96
    switch (index % 6) {
      case 0:
        return {
          kind: "event",
          event: { type: "noteOff", beat, voice: 0, note: 60, channel: 1 },
        }
      case 1:
        return {
          kind: "event",
          event: { type: "program", beat, voice: 0, channel: 1, program: 127 },
        }
      case 2:
        return {
          kind: "event",
          event: {
            type: "cc",
            beat,
            cc: 74,
            value: 63.25,
            channel: 1,
            output: "all",
            source: "step",
          },
        }
      case 3:
        return {
          kind: "event",
          event: {
            type: "step",
            beat,
            position: index % 64,
            step: index % 64,
            voiceDots: [0, 1, 2, 3],
          },
        }
      case 4:
        return {
          kind: "event",
          event: { type: "dot", beat, voice: 3, dot: 15 },
        }
      default:
        return {
          kind: "event",
          event: {
            type: "noteOn",
            beat,
            voice: 3,
            note: 60,
            velocity: 126.25,
            channel: 16,
          },
        }
    }
  })

export const measureBinaryProtocol = () => {
  const sparse = createDefaultPatch()
  const dense = createDefaultPatch()
  for (const [patch, count] of [
    [sparse, 2],
    [dense, 256],
  ] as const) {
    patch.steps.forEach((step, index) => {
      step.notes = [48, 60, 64, 67]
      step.envelopes = [
        {
          id: index === 0 ? -(2 ** 40) : index,
          cc: 74,
          channel: 1,
          shape: "ramps",
          points: Array.from({ length: count }, (_, point) => ({
            time: point / 32,
            value: point % 128,
          })),
        },
      ]
    })
  }
  const fixtures: [string, BinaryMessage][] = [
    [
      "sparse-patch",
      {
        ...identity,
        kind: "commands",
        records: [{ kind: "patch", patch: sparse }],
      },
    ],
    [
      "dense-patch",
      {
        ...identity,
        kind: "commands",
        records: [{ kind: "patch", patch: dense }],
      },
    ],
    ...([sparse, dense] as const).map(
      (patch, index): [string, BinaryMessage] => {
        const envelope = patch.steps[0].envelopes[0]
        return [
          index === 0 ? "sparse-envelope-points" : "dense-envelope-points",
          {
            ...identity,
            kind: "commands",
            records: [
              {
                kind: "envelopePoints",
                baseRevision: 1,
                step: 0,
                envelopeId: envelope.id,
                points: envelope.points,
              },
            ],
          },
        ]
      },
    ),
    [
      "sparse-events",
      { ...identity, kind: "results", records: eventRecords(12) },
    ],
    [
      "dense-events",
      { ...identity, kind: "results", records: eventRecords(24576) },
    ],
  ]
  const encoder = new TextEncoder(),
    decoder = new TextDecoder()
  const measure = (operation: () => unknown, count: number) => {
    for (let i = 0; i < 5; i++) operation()
    const samples: number[] = []
    for (let sample = 0; sample < 5; sample++) {
      const start = performance.now()
      for (let i = 0; i < count; i++) operation()
      samples.push((performance.now() - start) / count)
    }
    samples.sort((a, b) => a - b)
    return { medianMs: samples[2], minMs: samples[0], maxMs: samples[4] }
  }
  return fixtures.map(([name, object]) => {
    const binary = encodeBinaryMessage(object)
    const json = encoder.encode(encodeEngineJSON(object))
    const count = name === "dense-patch" || name === "dense-events" ? 3 : 100
    return {
      name,
      records: object.records.length,
      binaryBytes: binary.byteLength,
      jsonUtf8Bytes: json.byteLength,
      nodeV8ObjectBytes: serialize(object).byteLength,
      iterationsPerSample: count,
      samples: 5,
      warmup: 5,
      binaryEncode: measure(() => encodeBinaryMessage(object), count),
      binaryDecode: measure(() => decodeBinaryMessage(binary), count),
      binaryInspect: measure(() => inspectBinaryMessage(binary), count),
      jsonEncode: measure(
        () => encoder.encode(encodeEngineJSON(object)),
        count,
      ),
      jsonDecode: measure(() => decodeEngineJSON(decoder.decode(json)), count),
      objectClone: measure(() => structuredClone(object), count),
    }
  })
}
