import { describe, expect, it } from "vitest"
import { benchmarkFixture, editPatch } from "./fixtures"
import { canonical, distribution, summarizeWorkers } from "./model"

describe("boundary benchmark safeguards", () => {
  it("does not report p99 from exploratory or pooled worker samples", () => {
    expect(distribution([1, 2, 3, 4, 5])).toEqual({
      count: 5,
      p50: 3,
      p95: null,
      p99: null,
      max: 5,
    })
    expect(distribution(Array.from({ length: 100 }, (_, i) => i)).p99).toBe(98)
    expect(summarizeWorkers([[1, 1, 1], [9]])).toBe(5)
  })
  it("does not let serialization hide full-value parity mismatches", () => {
    expect(canonical({ value: NaN })).not.toBe(canonical({ value: null }))
    expect(canonical({ value: -0 })).not.toBe(canonical({ value: 0 }))
    expect(canonical({ value: undefined })).not.toBe(canonical({}))
    expect(canonical(new Uint8Array([1, 2]))).not.toBe(
      canonical({ 0: 1, 1: 2 }),
    )
    expect(canonical({ value: NaN })).not.toBe(
      canonical({ value: { $number: "NaN" } }),
    )
    expect(canonical({ a: Infinity, b: new Uint8Array([1, 2]) })).toBe(
      canonical({ b: new Uint8Array([1, 2]), a: Infinity }),
    )
  })
  it("keeps scalar edits independent of unchanged dense envelopes", () => {
    const patch = benchmarkFixture("dense")
    expect(benchmarkFixture("dense")).toEqual(patch)
    expect(
      patch.steps
        .flatMap((s) => s.envelopes)
        .reduce((n, e) => n + e.points.length, 0),
    ).toBe(65536)
    expect(editPatch(patch, "scalar", 1).steps).toBe(patch.steps)
    expect(editPatch(patch, "unchanged", 1)).toBe(patch)
    const drag = editPatch(patch, "drag", 1)
    expect(drag.steps[0].envelopes[0].points).not.toEqual(
      patch.steps[0].envelopes[0].points,
    )
    expect(drag.steps[1]).toBe(patch.steps[1])
  })
})
