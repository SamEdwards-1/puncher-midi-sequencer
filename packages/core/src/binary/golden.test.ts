import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import {
  decodeBinaryMessage,
  encodeBinaryMessage,
  inspectBinaryMessage,
} from "./protocol"
import {
  type BinaryErrorCode,
  type BinaryMessage,
  BinaryProtocolError,
} from "./types"
import { BINARY_KEYS } from "./values"

// The JSON wrappers below belong to the fixture language, never the wire.
const revive = (_key: string, value: unknown): unknown => {
  if (value !== null && typeof value === "object") {
    const object = value as Record<string, unknown>
    if (typeof object.$number === "string") {
      switch (object.$number) {
        case "NaN":
          return NaN
        case "Infinity":
          return Infinity
        case "-Infinity":
          return -Infinity
        case "-0":
          return -0
      }
    }
    if (Array.isArray(object.$bytes)) return Uint8Array.from(object.$bytes)
  }
  return value
}
const fixture = JSON.parse(
  readFileSync(new URL("./fixtures/v1.json", import.meta.url), "utf8"),
  revive,
) as {
  version: number
  keys: string[]
  idKeys: { number: number; key: string }[]
  vectors: {
    name: string
    message: BinaryMessage
    hex: string
    repeat?: number
  }[]
}

describe("language-neutral v1 golden vectors", () => {
  it("freezes the field dictionary and JavaScript numeric envelope-key spelling", () => {
    expect(fixture.version).toBe(1)
    expect(fixture.keys).toEqual(BINARY_KEYS)
    for (const { number, key } of fixture.idKeys)
      expect(String(number)).toBe(key)
  })
  it("includes an independently encoded dense mixed-event batch", () => {
    expect(
      fixture.vectors.some(
        (vector) =>
          vector.message.records.length * (vector.repeat ?? 1) >= 4096,
      ),
    ).toBe(true)
  })
  for (const vector of fixture.vectors) {
    it("matches independent reference bytes: " + vector.name, () => {
      const expected = Uint8Array.from(Buffer.from(vector.hex, "hex"))
      const message = {
        ...vector.message,
        records: Array.from(
          { length: vector.repeat ?? 1 },
          () => vector.message.records,
        ).flat(),
      } as BinaryMessage
      const encoded = Buffer.from(encodeBinaryMessage(message))
      expect(
        encoded.equals(expected),
        `${vector.name}: complete encoded bytes differ from the independent golden`,
      ).toBe(true)
      const decoded = decodeBinaryMessage(expected)
      expect(decoded).toEqual(message)
      const reencoded = Buffer.from(encodeBinaryMessage(decoded))
      expect(
        reencoded.equals(expected),
        `${vector.name}: complete re-encoded bytes differ from the independent golden`,
      ).toBe(true)
    })
  }
})

// Shared malformed vectors (#371): one row per header, framing or cold-value
// fault, each with the code both decoders must answer. The Rust session test
// and binaryAbi.test.ts (the compiled WASM) read the same file.
const malformedFixture = JSON.parse(
  readFileSync(
    new URL("./fixtures/malformed-v1.json", import.meta.url),
    "utf8",
  ),
) as { vectors: { name: string; code: BinaryErrorCode; hex: string }[] }
describe("shared malformed v1 vectors", () => {
  it("covers every fault class the issue lists", () => {
    const names = malformedFixture.vectors.map((vector) => vector.name)
    for (const fault of [
      "magic",
      "version",
      "group-0",
      "group-4",
      "length-one-over",
      "length-one-under",
      "count-past-max",
      "reserved",
      "flags",
      "padding",
      "trailing",
      "duplicate",
      "unsorted",
      "proto",
      "nesting-65",
      "array-count-past",
      "string-past",
    ])
      expect(
        names.some((name) => name.includes(fault)),
        fault,
      ).toBe(true)
  })
  for (const vector of malformedFixture.vectors)
    it("refuses with the shared code: " + vector.name, () => {
      const bytes = Uint8Array.from(Buffer.from(vector.hex, "hex"))
      for (const decode of [inspectBinaryMessage, decodeBinaryMessage]) {
        let caught: unknown
        try {
          decode(bytes)
        } catch (error) {
          caught = error
        }
        expect(
          caught,
          `${vector.name}: ${decode.name} accepted it`,
        ).toBeInstanceOf(BinaryProtocolError)
        expect((caught as BinaryProtocolError).code).toBe(vector.code)
      }
    })
})

const playbackFixture = JSON.parse(
  readFileSync(new URL("./fixtures/playback-v1.json", import.meta.url), "utf8"),
) as { vectors: { name: string; message: BinaryMessage; hex: string }[] }
for (const vector of playbackFixture.vectors)
  it("matches independent playback extension bytes: " + vector.name, () => {
    const bytes = Uint8Array.from(Buffer.from(vector.hex, "hex"))
    expect(
      Buffer.from(encodeBinaryMessage(vector.message)).equals(bytes),
      `${vector.name}: complete playback bytes differ from the independent golden`,
    ).toBe(true)
    expect(decodeBinaryMessage(bytes)).toEqual(vector.message)
  })
