import { createDefaultStep } from "@midiseq/core"
import { expect, it } from "vitest"
import { avatarRows, stepAvatar } from "./stepAvatar"

it("uses musical contents for both colors and shapes and ignores envelope IDs", () => {
  const step = createDefaultStep()
  expect(stepAvatar(step)).toBeUndefined()
  step.notes = [60, 64, 67]
  step.envelopes = [
    { id: 1, cc: 7, channel: 1, points: [{ time: 0, value: 90 }] },
  ]
  const original = stepAvatar(step)
  step.envelopes[0].id = 23
  expect(stepAvatar(step)).toEqual(original)
  const variants = [61, 62, 63].map((note) =>
    stepAvatar({ ...step, notes: [note] }),
  )
  expect(new Set(variants.map((item) => item?.path)).size).toBeGreaterThan(1)
  expect(new Set(variants.map((item) => item?.color)).size).toBeGreaterThan(1)
})

it("keeps every tile mirrored and breaks four-way centers in either contrast", () => {
  for (let seed = 0; seed < 2 ** 15; seed++) {
    const rows = avatarRows(seed)
    const pixels = rows.flatMap((row) =>
      [0, 1, 2, 3, 4].map((x) => (row >> x) & 1),
    )
    const uniform = (indices: number[]) =>
      indices.every((i) => pixels[i] === pixels[12])
    if (uniform([7, 11, 13, 17]) || uniform([6, 8, 16, 18]))
      throw new Error("Four-way center at " + seed)
    if (
      rows.some((r) => (r & 1) !== r >> 4 || ((r >> 1) & 1) !== ((r >> 3) & 1))
    )
      throw new Error("Unmirrored tile at " + seed)
  }
})
