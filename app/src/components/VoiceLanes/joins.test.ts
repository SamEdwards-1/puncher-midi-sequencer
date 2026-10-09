import {
  type Articulation,
  createDefaultPatternStep,
  type PatternStepJSON,
} from "@midiseq/core"
import { describe, expect, it } from "vitest"
import { patternJoins } from "./joins"

// sixteen dots, with these articulations at these places
const pattern = (marks: Record<number, Articulation>): PatternStepJSON[] =>
  Array.from({ length: 16 }, (_, dot) => ({
    ...createDefaultPatternStep(),
    articulation: marks[dot] ?? "none",
  }))

describe("the holds and ties a row draws", () => {
  it("draws none for a pattern without them", () => {
    expect(patternJoins(pattern({}), 16)).toEqual([])
  })

  it("joins a hold or a tie to the dot before it, whose note carries on", () => {
    expect(patternJoins(pattern({ 3: "hold", 9: "tie" }), 16)).toEqual([
      { dot: 3, articulation: "hold", from: 2 },
      { dot: 9, articulation: "tie", from: 8 },
    ])
  })

  it("joins the first dot to the pattern's last, cut where the row ends", () => {
    expect(patternJoins(pattern({ 0: "tie" }), 6)).toEqual([
      { dot: 0, articulation: "tie", from: 5, cut: "end" },
      { dot: 0, articulation: "tie", from: 0, cut: "start" },
    ])
    expect(patternJoins(pattern({ 0: "hold" }), 16)).toEqual([
      { dot: 0, articulation: "hold", from: 15, cut: "end" },
      { dot: 0, articulation: "hold", from: 0, cut: "start" },
    ])
  })

  it("joins a dot past the length to the one before it, as a longer step plays them", () => {
    expect(patternJoins(pattern({ 6: "hold" }), 6)).toEqual([
      { dot: 6, articulation: "hold", from: 5 },
    ])
  })
})
