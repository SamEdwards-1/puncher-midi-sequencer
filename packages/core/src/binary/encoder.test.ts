import { describe, expect, it, vi } from "vitest"
import { Reader, readValue, ValueBudget, Writer, writeValue } from "./values"

// Counts sorts of the exact ["time","value"] leaf key list. Patches the global
// Array.prototype.sort, so it is always restored in `finally` and must never
// be left active across an await.
const countLeafKeySorts = (run: () => void): number => {
  const sort = Array.prototype.sort
  let leafSorts = 0
  const spy = vi.spyOn(Array.prototype, "sort").mockImplementation(function (
    this: unknown[],
    compare,
  ) {
    if (this.length === 2 && this[0] === "time" && this[1] === "value")
      leafSorts++
    return sort.call(this, compare)
  })
  try {
    run()
  } finally {
    spy.mockRestore()
  }
  return leafSorts
}

// Count redundant work instead of setting a machine-dependent time threshold.
describe("cold binary writer work", () => {
  it("writes_nan_infinity_and_negative_zero_as_canonical_float64_bytes", () => {
    const values = Array.from(
      { length: 512 },
      (_, i) => [0, -0, NaN, Infinity, -Infinity, 1.25][i % 6],
    )
    const expected = new Uint8Array(5 + 9 * values.length)
    const view = new DataView(expected.buffer)
    expected[0] = 5
    view.setUint32(1, values.length, true)
    values.forEach((value, i) => {
      const offset = 5 + i * 9
      expected[offset] = 3
      if (Number.isNaN(value)) {
        view.setUint32(offset + 1, 0, true)
        view.setUint32(offset + 5, 0x7ff80000, true)
      } else view.setFloat64(offset + 1, value, true)
    })
    const writer = new Writer()
    writeValue(writer, values, new ValueBudget())
    expect(new Uint8Array(writer.finish())).toEqual(expected)
  })

  it("does_not_sort_already_ordered_leaf_keys", () => {
    const values = Array.from({ length: 16_384 }, (_, i) => ({
      time: i / 32,
      value: i % 128,
    }))
    const reads: string[] = []
    const last = {
      get time() {
        reads.push("time")
        return -0
      },
      get value() {
        reads.push("value")
        return undefined
      },
    }
    const writer = new Writer()
    const leafSorts = countLeafKeySorts(() =>
      writeValue(writer, [...values, last], new ValueBudget()),
    )
    expect(
      readValue(new Reader(new Uint8Array(writer.finish())), new ValueBudget()),
    ).toEqual([...values, { time: -0, value: undefined }])
    expect(reads).toEqual(["time", "value"])
    expect(leafSorts).toBe(0)
  })
})
