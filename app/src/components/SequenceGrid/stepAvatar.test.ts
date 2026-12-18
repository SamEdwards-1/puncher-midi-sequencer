import { createDefaultStep } from "@midiseq/core"
import { expect, it } from "vitest"
import { CHORD_FAMILIES, FAMILY_COLOR } from "./chordFamily"
import { avatarRows, stepAvatar } from "./stepAvatar"

it("draws steps that differ in different shapes and ignores envelope IDs", () => {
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
})

it.each([
  ["major", [60, 64, 67], [57, 60, 64, 65]], // C, Fmaj7/A
  ["minor", [57, 60, 64], [57, 60, 64, 67]], // Am, Am7
  ["dominant", [55, 59, 62, 65], [59, 62, 65, 67]], // G7, G7/B
  ["major", [60, 64, 67, 74], [60, 64, 71, 74]], // Cadd9, Cmaj9
  ["minor", [60, 63, 70, 74], [60, 63, 70, 77]], // Cm9, Cm11
  ["dominant", [60, 64, 70, 73], [60, 64, 70, 75]], // C7b9, C7#9
  ["suspended", [60, 65, 67], [60, 62, 67]], // Csus4, Csus2
  ["diminished", [59, 62, 65], [59, 62, 65, 69]], // Bdim, Bm7b5
  ["augmented", [60, 64, 68], [48, 64, 68]],
  ["single", [60], [48, 60, 72]], // octaves are one note
  ["other", [60, 67], [60, 61, 62]], // a bare fifth, a cluster
] as const)("colors a tile by its chord, not by chance: %s", (family, a, b) => {
  const tile = (notes: readonly number[]) =>
    stepAvatar({ ...createDefaultStep(), notes: [...notes] })
  expect(tile(a)?.family).toBe(family)
  expect(tile(b)?.family).toBe(family)
  expect(tile(a)?.color).toBe(tile(b)?.color)
  expect(tile(a)?.path).not.toBe(tile(b)?.path)
})

it("gives every chord family a color of its own", () => {
  const colors = CHORD_FAMILIES.map((family) => FAMILY_COLOR[family])
  expect([...colors].sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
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
