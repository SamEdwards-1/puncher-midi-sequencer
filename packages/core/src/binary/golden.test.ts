import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { decodeBinaryMessage, encodeBinaryMessage } from "./protocol"
import type { BinaryMessage } from "./types"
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
      const encoded = new Uint8Array(encodeBinaryMessage(message))
      expect(encoded).toEqual(expected)
      expect(decodeBinaryMessage(expected)).toEqual(message)
      expect(
        new Uint8Array(encodeBinaryMessage(decodeBinaryMessage(expected))),
      ).toEqual(expected)
    })
  }
})

const playbackFixture = JSON.parse(
  readFileSync(new URL("./fixtures/playback-v1.json", import.meta.url), "utf8"),
) as { vectors: { name: string; message: BinaryMessage; hex: string }[] }
for (const vector of playbackFixture.vectors)
  it("matches independent playback extension bytes: " + vector.name, () => {
    const bytes = Uint8Array.from(Buffer.from(vector.hex, "hex"))
    expect(new Uint8Array(encodeBinaryMessage(vector.message))).toEqual(bytes)
    expect(decodeBinaryMessage(bytes)).toEqual(vector.message)
  })
