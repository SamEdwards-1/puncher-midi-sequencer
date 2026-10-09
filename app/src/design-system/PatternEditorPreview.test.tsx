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

  it("splits a ratchet into hits, and joins holds and ties to the dot before, as the engine does", () => {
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
    const ratchet = hits.filter((hit) => hit.dot === 1)
    expect(ratchet).toHaveLength(3)
    // the hold plays nothing: the ratchet's last hit sounds on through it
    expect(hits.some((hit) => hit.dot === 2)).toBe(false)
    expect(ratchet[2]?.width).toBeCloseTo(0.125 / 3 / 2 + 0.125)
    // the tie, on the same key, carries dot 3's note on through its own
    expect(hits.some((hit) => hit.dot === 4)).toBe(false)
    expect(hits.find((hit) => hit.dot === 3)?.width).toBeCloseTo(0.125 + 0.0625)
    expect(hits.find((hit) => hit.dot === 5)?.left).toBeCloseTo(0.5)
  })

  it("carries the note before a tie on a different key up to the tie's own", () => {
    const hits = rollHits(
      voice({
        rule: "Up/Down",
        perStep: 4,
        length: 4,
        dots: [dot(), dot({ articulation: "tie" }), dot(), dot()],
      }),
    )
    expect(hits.map((hit) => hit.dot)).toEqual([1, 2, 3, 4])
    expect(hits[0]?.width).toBeCloseTo(0.25)
    expect(hits[1]?.width).toBeCloseTo(0.125)
  })

  it("comes round to a hold on the first dot from the pattern's last", () => {
    const hits = rollHits(
      voice({
        perStep: 8,
        length: 4,
        dots: [dot({ articulation: "hold" }), dot(), dot(), dot()],
      }),
    )
    // dot 4 sounds on through dot 1 the second time round; the first time,
    // the note before is in the step before
    expect(hits.map((hit) => hit.dot)).toEqual([2, 3, 4, 2, 3, 4])
    expect(hits[2]?.width).toBeCloseTo(0.125 / 2 + 0.125)
  })

  it("draws a lane's holds and ties from the dot before, in halves round the pattern's end", () => {
    render(
      <VoiceLane
        voice={voice({
          length: 6,
          dots: Array.from({ length: COLUMNS }, (_, i) =>
            dot({
              articulation: i === 0 ? "tie" : i === 3 ? "hold" : "none",
            }),
          ),
        })}
      />,
    )
    const joins = [
      ...document.querySelectorAll<HTMLElement>(".pe-bridge, .pe-slur"),
    ].map((join) => [join.className, join.dataset.cut, join.style.left])
    expect(joins).toEqual([
      ["pe-slur", "end", "34.375%"],
      ["pe-slur", "start", "0%"],
      ["pe-bridge", undefined, "15.625%"],
    ])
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
