import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import {
  COLUMNS,
  dot,
  reachRuns,
  rollHits,
  specimenVoices,
  TimelinePreview,
  VoiceLane,
  type VoiceSpec,
} from "./PatternEditorPreview"

afterEach(cleanup)

const voice = (spec: Partial<VoiceSpec>): VoiceSpec => ({
  voice: 0,
  name: "Test",
  pace: "1/16",
  perStep: 16,
  length: 16,
  rule: "Lowest",
  start: 0,
  gate: 0.5,
  dots: Array.from({ length: COLUMNS }, () => dot()),
  ...spec,
})

describe("the pattern editor specimens", () => {
  it("bands the dots a step reaches, cut in two where the pattern ends", () => {
    expect(reachRuns(voice({ perStep: 4, length: 16, start: 6 }))).toEqual([
      [6, 4],
    ])
    expect(reachRuns(voice({ perStep: 16, length: 6 }))).toEqual([[0, 6]])
    expect(reachRuns(voice({ perStep: 4, length: 16, start: 14 }))).toEqual([
      [14, 2],
      [0, 2],
    ])
  })

  it("plays a voice's dots through the step in order, cycling at its length", () => {
    const hits = rollHits(
      voice({
        perStep: 8,
        length: 3,
        dots: [dot(), dot({ on: false }), dot()],
      }),
    )
    expect(hits.map((hit) => [hit.dot, hit.left])).toEqual([
      [1, 0],
      [3, 0.25],
      [1, 0.375],
      [3, 0.625],
      [1, 0.75],
    ])
  })

  it("splits a ratchet into hits, sustains a hold and joins a tie", () => {
    const dots = [
      dot({ ratchet: 3 }),
      dot({ articulation: "hold" }),
      dot(),
      dot({ articulation: "tie" }),
      dot(),
      dot({ on: false }),
      dot(),
      dot(),
    ]
    const hits = rollHits(voice({ perStep: 8, length: 8, dots }))
    expect(hits.filter((hit) => hit.dot === 1)).toHaveLength(3)
    expect(hits.find((hit) => hit.dot === 2)?.width).toBeCloseTo(0.125 + 0.0625)
    expect(hits.find((hit) => hit.dot === 4)?.width).toBeCloseTo(0.125 + 0.0625)
    expect(hits.some((hit) => hit.dot === 5)).toBe(false)
  })

  it("marks the playing dot's note under the playhead and the selected dot's every note", () => {
    const [violin] = specimenVoices
    if (violin === undefined) throw new Error("no specimen")
    const hits = rollHits(violin)
    expect(hits.filter((hit) => hit.playing).map((hit) => hit.dot)).toEqual([2])
    expect(hits.filter((hit) => hit.selected).map((hit) => hit.dot)).toEqual([
      4, 4, 4,
    ])
    for (const other of specimenVoices.slice(1)) {
      const playing = rollHits(other).filter((hit) => hit.playing)
      expect(playing).toHaveLength(1)
      expect(other.dots[(playing[0]?.dot ?? 0) - 1]?.playing).toBe(true)
    }
  })

  it("renders sixteen dots per lane, numbered only when the voice is open", () => {
    const [violin] = specimenVoices
    if (violin === undefined) throw new Error("no specimen")
    const { rerender } = render(<VoiceLane voice={violin} />)
    expect(
      screen.getAllByRole("button", { name: /^Voice 1 dot/ }),
    ).toHaveLength(16)
    expect(
      screen.getByRole("button", {
        name: /dot 4, accent, condition 3:3, selected/,
      }),
    ).toHaveAttribute("aria-pressed", "true")
    expect(document.querySelector(".ds-dot-index")).toBeNull()
    rerender(<VoiceLane voice={violin} open />)
    expect(document.querySelectorAll(".ds-dot-index")).toHaveLength(16)
    expect(
      screen.getByRole("button", { name: "Close the voice editor" }),
    ).toBeInTheDocument()
  })

  it("composes the four lanes over the roll", () => {
    render(<TimelinePreview />)
    expect(
      screen.getAllByRole("button", { name: /^Voice \d dot/ }),
    ).toHaveLength(64)
    expect(document.querySelectorAll(".pe-note").length).toBeGreaterThan(20)
    expect(document.querySelectorAll(".pe-band")).toHaveLength(4)
  })
})
