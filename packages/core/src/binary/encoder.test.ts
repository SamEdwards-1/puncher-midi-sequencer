import { describe, expect, it, vi } from "vitest"
import { Reader, readValue, ValueBudget, Writer, writeValue } from "./values"

// Count redundant work instead of setting a machine-dependent time threshold.
describe("cold binary writer work", () => {
  it("keeps numeric wire bytes exact with at most one capacity check per atom", () => {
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
    const capacity = vi.spyOn(
      Writer.prototype as unknown as { need(bytes: number): void },
      "need",
    )
    try {
      const writer = new Writer()
      writeValue(writer, values, new ValueBudget())
      expect(new Uint8Array(writer.finish())).toEqual(expected)
      expect(capacity.mock.calls.length).toBeLessThanOrEqual(values.length + 2)
    } finally {
      capacity.mockRestore()
    }
  })

  it("does not sort already ordered dense leaf keys or reread their accessors", () => {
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
      const writer = new Writer()
      writeValue(writer, [...values, last], new ValueBudget())
      expect(
        readValue(
          new Reader(new Uint8Array(writer.finish())),
          new ValueBudget(),
        ),
      ).toEqual([...values, { time: -0, value: undefined }])
      expect(reads).toEqual(["time", "value"])
      expect(leafSorts).toBe(0)
    } finally {
      spy.mockRestore()
    }
  })
})
