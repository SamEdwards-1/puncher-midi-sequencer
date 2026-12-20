import { createDefaultPatch, type ScaleJSON } from "@midiseq/core"
import { expect, it } from "vitest"
import {
  brightnessScore,
  chromaticismScore,
  gravityCues,
  gravityScore,
  harmonyCandidates,
} from "./scoring"

const major: ScaleJSON = {
  tonic: 0,
  name: "major",
  steps: [0, 2, 4, 5, 7, 9, 11],
  fit: "ignore",
}
it("counts gravity cues once and uses the lowest stored pitch rather than stored order or successor", () => {
  expect(gravityScore([59, 43, 50, 53, 71], major)).toBe(3)
  expect(gravityScore([67, 50, 53, 59], major)).toBe(2)
  expect(gravityScore([52, 55, 59, 62], major)).toBe(1)
  expect(gravityScore([48, 52, 55], major)).toBe(0)
  expect(gravityCues([43, 50, 53, 59], major)).toEqual([true, true, true])
})
it("keeps signed fifths and borrowed pitch classes invariant under doubling", () => {
  for (const notes of [
    [41, 50, 56, 60],
    [41, 50, 56, 60, 72],
  ]) {
    expect(brightnessScore(notes, major)).toBe(-2.75)
    expect(chromaticismScore(notes, major)).toBe(25)
  }
})
it("transposes all three scores with a major key and reads scale intervals rather than its label", () => {
  for (let tonic = 0; tonic < 12; tonic++) {
    const scale = { ...major, name: "custom", tonic }
    expect(
      brightnessScore(
        [41, 50, 56, 60].map((n) => n + tonic),
        scale,
      ),
    ).toBe(-2.75)
    expect(
      gravityScore(
        [43, 50, 53, 59].map((n) => n + tonic),
        scale,
      ),
    ).toBe(3)
  }
})
it("distinguishes zero, empty notes, missing scales and unsupported modes", () => {
  const minor = { ...major, steps: [0, 2, 3, 5, 7, 8, 10] }
  expect(brightnessScore([], major)).toBeNull()
  expect(gravityScore([60], null)).toBeNull()
  expect(gravityScore([60], minor)).toBeNull()
  expect(brightnessScore([60], minor)).toBeNull()
  expect(chromaticismScore([60, 63, 67], minor)).toBe(0)
  expect(chromaticismScore([61, 66, 68], major)).toBe(100)
  expect(chromaticismScore([], major)).toBeNull()
})
it("bounds inverse choices and preserves locks before ranking without changing the scale", () => {
  const patch = { ...createDefaultPatch(), scale: major }
  const notes = [43, 50, 53, 59]
  const context = {
    patch,
    notes,
    steps: [notes],
    index: 0,
    previous: notes,
    next: notes,
    successor: 0,
    jump: null,
  }
  const choices = [...harmonyCandidates(context, { bass: true, pitches: true })]
  expect(choices.length).toBeLessThanOrEqual(notes.length * 24)
  expect(choices.length).toBeGreaterThan(0)
  for (const choice of choices) {
    expect(Math.min(...choice)).toBe(43)
    expect([...new Set(choice.map((n) => n % 12))].sort()).toEqual(
      [2, 5, 7, 11].sort(),
    )
  }
  expect(patch.scale).toBe(major)
})
