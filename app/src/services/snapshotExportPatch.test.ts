import { BINARY_LIMITS, createDefaultPatch } from "@midiseq/core"
import { expect, it } from "vitest"
import { snapshotExportPatch } from "./snapshotExportPatch"

it("owns nested mutable export values while retaining only unchanged owned snapshot branches", () => {
  const patch = createDefaultPatch()
  patch.steps[0].notes = [60]
  patch.steps[0].envelopes = [
    {
      id: 1,
      cc: 74,
      channel: 1,
      points: [
        { time: 0, value: 64 },
        { time: 1, value: 70 },
      ],
    },
  ]
  const metadata = {
    missing: undefined,
    zero: -0,
    bytes: new Uint8Array([1]),
  } as {
    missing?: undefined
    replacement?: undefined
    zero: number
    bytes: Uint8Array
  }
  Object.assign(patch, { metadata })
  const first = snapshotExportPatch(patch, null)
  expect(first).not.toBe(patch)
  expect(first.steps[0].envelopes[0].points[0]).not.toBe(
    patch.steps[0].envelopes[0].points[0],
  )
  expect(snapshotExportPatch(patch, first)).toBe(first)
  patch.steps[0].notes[0] = 72
  patch.steps[0].envelopes[0].points[0].value = 99
  delete metadata.missing
  metadata.replacement = undefined
  metadata.zero = 0
  metadata.bytes[0] = 7
  const second = snapshotExportPatch(patch, first)
  const extras = (value: unknown) =>
    (value as { metadata: typeof metadata }).metadata
  expect(first.steps[0].notes).toEqual([60])
  expect(first.steps[0].envelopes[0].points[0].value).toBe(64)
  expect(Object.is(extras(first).zero, -0)).toBe(true)
  expect(extras(first).bytes).toEqual(new Uint8Array([1]))
  expect(Object.hasOwn(extras(second), "missing")).toBe(false)
  expect(Object.hasOwn(extras(second), "replacement")).toBe(true)
  expect(Object.is(extras(second).zero, 0)).toBe(true)
  expect(second.steps[0].notes).toEqual([72])
  expect(second.steps[0].envelopes[0].points[0].value).toBe(99)
  expect(second.voices).toBe(first.voices)
  expect(second.steps[0].envelopes[0].points[1]).toBe(
    first.steps[0].envelopes[0].points[1],
  )
  expect(snapshotExportPatch(patch, second)).toBe(second)
  Object.assign(patch, { metadata: new Date() })
  expect(() => snapshotExportPatch(patch, second)).toThrow(/Unsupported/)
  let nested: unknown = null
  for (let i = 0; i <= BINARY_LIMITS.depth; i++) nested = { nested }
  Object.assign(patch, { metadata: nested })
  expect(() => snapshotExportPatch(patch, second)).toThrow(/limits/)
})
