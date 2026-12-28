import { createDefaultPatch } from "@midiseq/core"
import { describe, expect, it } from "vitest"
import { blocked, buildModel, contextFor } from "../shared/metrics"
import { spread, topLine, voicing } from "./index"

const locks = { bass: false, pitches: false }
const patch = createDefaultPatch()
const score = (notes: number[]) => contextFor([notes], 0, patch)

describe("Voicing", () => {
  it("chooses the smallest ranked edit across voice crossings at an equal spread", () => {
    const notes = [48, 55, 59, 64]
    const choice = buildModel(spread, [notes], patch, locks).options[0].find(
      (o) => o.value === 17,
    )
    expect(
      choice?.notes.reduce((sum, n, i) => sum + Math.abs(n - notes[i]), 0),
    ).toBe(2)
  })
  it("registers Spread before Top line and measures absolute stored pitches", () => {
    expect(voicing.metrics.map((m) => m.id)).toEqual(["spread", "top-line"])
    expect(spread.score(score([48, 55, 59, 64]))).toBe(16)
    expect(spread.score(score([64, 36, 59, 55]))).toBe(28)
    expect(topLine.score(score([48, 55, 59, 64]))).toBe(64)
    expect(topLine.score(score([36, 55, 59, 64]))).toBe(64)
    expect(spread.score(score([0, 127]))).toBe(127)
    expect(topLine.score(score([0, 127]))).toBe(127)
    expect(spread.score(score([0]))).toBe(0)
    expect(topLine.score(score([0]))).toBe(0)
    expect(spread.score(score([]))).toBeNull()
    expect(topLine.score(score([]))).toBeNull()
  })

  it("offers the smallest octave edit when another voice takes over the melody", () => {
    const notes = [48, 55, 59, 64]
    const model = buildModel(topLine, [notes], patch, locks)
    expect(model.options[0].find((o) => o.value === 59)?.notes).toEqual([
      48, 52, 55, 59,
    ])
    expect(spread.score(score([48, 52, 55, 59]))).toBe(11)
    expect(
      model.options[0].every((o) =>
        o.notes.every((n) => notes.some((v) => v % 12 === n % 12)),
      ),
    ).toBe(true)
    expect(model.floor).toBe(0)
    expect(model.ring).toBe(127 / 4)
  })

  it("keeps the absolute bass and rejects pitch-class changes only when locked for direct editing", () => {
    const notes = [48, 55, 59, 64]
    const model = buildModel(spread, [notes], patch, {
      bass: true,
      pitches: true,
    })
    expect(model.options[0].every((o) => Math.min(...o.notes) === 48)).toBe(
      true,
    )
    expect(
      blocked(notes, [36, 55, 59, 64], { bass: true, pitches: false }, 4),
    ).toBe("wheel-bass-block")
    expect(
      blocked(notes, [48, 55, 59, 65], { bass: false, pitches: true }, 4),
    ).toBe("wheel-pitches-block")
    expect(blocked(notes, [48, 55, 59, 65], locks, 4)).toBeNull()
  })

  it("retains octave doubles, one-note candidates and MIDI boundaries without unreachable scores", () => {
    for (const notes of [[0], [127], [0, 12, 24], [0, 127]]) {
      for (const metric of [spread, topLine]) {
        const options = buildModel(metric, [notes], patch, locks).options[0]
        expect(options.length).toBeLessThanOrEqual(128)
        for (const option of options) {
          expect(option.notes).toHaveLength(notes.length)
          expect(new Set(option.notes).size).toBe(notes.length)
          expect(option.notes.every((n) => n >= 0 && n <= 127)).toBe(true)
          expect(metric.score(score([...option.notes]))).toBe(option.value)
        }
      }
    }
    expect(
      buildModel(spread, [[60]], patch, locks).options[0].map((o) => o.value),
    ).toEqual([0])
  })
})
