import {
  type Articulation,
  createDefaultPatternStep,
  type PatternStepJSON,
} from "@midiseq/core"
import { describe, expect, it } from "vitest"
import { joinedDots, patternJoins } from "./joins"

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

  it("joins a hold or a tie to the dot after it, which its note carries into", () => {
    expect(patternJoins(pattern({ 3: "hold", 9: "tie" }), 16)).toEqual([
      { dot: 3, articulation: "hold", from: 3 },
      { dot: 9, articulation: "tie", from: 9 },
    ])
  })

  it("joins the pattern's last dot to its first, cut where the row ends", () => {
    expect(patternJoins(pattern({ 5: "tie" }), 6)).toEqual([
      { dot: 5, articulation: "tie", from: 5, cut: "end" },
      { dot: 5, articulation: "tie", from: 0, cut: "start" },
    ])
    expect(patternJoins(pattern({ 15: "hold" }), 16)).toEqual([
      { dot: 15, articulation: "hold", from: 15, cut: "end" },
      { dot: 15, articulation: "hold", from: 0, cut: "start" },
    ])
  })

  it("joins a dot past the length to the one after it, as a longer step plays them", () => {
    expect(patternJoins(pattern({ 6: "hold" }), 6)).toEqual([
      { dot: 6, articulation: "hold", from: 6 },
    ])
  })
})

describe("the dots ties join up", () => {
  it("is the dot alone where nothing joins it", () => {
    expect(joinedDots(pattern({ 5: "tie" }), 16, 2)).toEqual([2])
  })

  it("leaves a held dot alone, its note ending with its step", () => {
    expect(joinedDots(pattern({ 2: "hold", 3: "hold" }), 16, 3)).toEqual([3])
  })

  it("reaches back from a tied dot to the dots tying into it", () => {
    expect(joinedDots(pattern({ 2: "tie", 3: "tie" }), 16, 4)).toEqual([
      2, 3, 4,
    ])
  })

  it("reaches on from a dot to the dots it ties into", () => {
    expect(joinedDots(pattern({ 2: "tie", 3: "hold" }), 16, 2)).toEqual([2, 3])
    expect(joinedDots(pattern({ 2: "tie" }), 16, 3)).toEqual([2, 3])
  })

  it("comes round the pattern's end, as its joins do", () => {
    expect(joinedDots(pattern({ 5: "tie" }), 6, 0)).toEqual([0, 5])
    expect(joinedDots(pattern({ 5: "tie" }), 6, 5)).toEqual([0, 5])
  })

  it("stops when every dot is joined", () => {
    expect(
      joinedDots(pattern({ 0: "tie", 1: "tie", 2: "tie", 3: "tie" }), 4, 1),
    ).toEqual([0, 1, 2, 3])
  })
})
