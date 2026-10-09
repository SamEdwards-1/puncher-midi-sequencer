import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import {
  type DotState,
  dotState,
  PatternDot,
  PatternDotPlayhead,
} from "./PatternDot"

afterEach(cleanup)

const draw = (
  state: Partial<DotState> = {},
  props: Partial<Parameters<typeof PatternDot>[0]> = {},
) => {
  render(
    <PatternDot
      state={dotState(state)}
      aria-label="Voice 1 Dot 1"
      {...props}
    />,
  )
  return screen.getByRole("button", { name: "Voice 1 Dot 1" })
}

describe("the pattern dot", () => {
  it("puts each state on an attribute of its own", () => {
    const dot = draw({
      on: true,
      probability: 50,
      accent: "+",
      ratchet: 3,
      condition: true,
      selected: true,
      beyond: true,
    })
    expect(dot).toHaveAttribute("data-size", "big")
    expect(dot).toHaveAttribute("data-on", "true")
    expect(dot).toHaveAttribute("data-chance", "true")
    expect(dot).toHaveAttribute("data-accent", "+")
    expect(dot).toHaveAttribute("data-ratchet", "3")
    expect(dot).toHaveAttribute("data-condition", "true")
    expect(dot).toHaveAttribute("data-selected", "true")
    expect(dot).toHaveAttribute("data-beyond", "true")
    expect(dot).toHaveAttribute("data-pointed", "false")
    expect(dot).toHaveAttribute("data-dimmed", "true")
    // the wedge's size and the hits' count, for the stylesheet
    expect(dot.style.getPropertyValue("--ds-dot-chance")).toBe("50%")
    expect(dot.style.getPropertyValue("--ds-dot-hits")).toBe("3")
  })

  it("draws a plain dot with none of its options' marks", () => {
    const dot = draw()
    expect(dot).toHaveAttribute("data-chance", "false")
    expect(dot).toHaveAttribute("data-accent", "none")
    expect(dot).toHaveAttribute("data-ratchet", "1")
    expect(dot).toHaveAttribute("data-dimmed", "false")
    expect(dot.querySelector(".ds-dot-condition")).toBeNull()
    expect(dot.querySelector("[data-playhead]")).toBeNull()
    expect(dot.querySelector("[data-note-mark]")).toBeNull()
    expect(dot.querySelector("[data-collision-mark]")).toBeNull()
    expect(dot.querySelector(".ds-dot-index")).toBeNull()
    expect(dot).toHaveTextContent("")
  })

  it("marks a condition in the corner", () => {
    expect(
      draw({ condition: true }).querySelector(".ds-dot-condition"),
    ).not.toBeNull()
  })

  it("draws a ratchet's hits rather than counting them", () => {
    const dot = draw({ ratchet: 4 })
    expect(dot).toHaveAttribute("data-ratchet", "4")
    expect(dot).not.toHaveTextContent("4")
  })

  it("lines and lights up the playing dot, or lets the caller do it", () => {
    expect(
      draw({ playing: true }).querySelector("[data-playhead]"),
    ).not.toBeNull()
    cleanup()
    const dot = draw({}, { children: <PatternDotPlayhead /> })
    expect(dot.querySelectorAll("[data-playhead]")).toHaveLength(1)
  })

  it("shows a dot past the length whole, with a pulse and a music note, while its note is pointed at", () => {
    const dot = draw({ beyond: true, pointed: true, ratchet: 2 })
    expect(dot).toHaveAttribute("data-dimmed", "false")
    expect(dot).toHaveClass("dot-pulse")
    expect(dot.querySelector("[data-note-mark]")).toHaveClass("text-on-surface")
  })

  it("draws the note as its voice's pace, in the PUNCHER Notes font, at either size", () => {
    for (const size of ["big", "pip"] as const) {
      const mark = draw(
        { pointed: true },
        { pace: "8thD", size },
      ).querySelector("[data-note-mark]")
      const glyph = mark?.querySelector(".puncher-note")
      expect(glyph).toHaveAttribute("data-pace", "8thD")
      expect(glyph).toHaveAttribute("data-glyph", "\u{E00A}")
      expect(mark?.querySelector("svg")).toBeNull()
      cleanup()
    }
    // with no pace given, a plain music note
    expect(
      draw({ pointed: true }).querySelector("[data-note-mark] svg"),
    ).not.toBeNull()
  })

  it("draws the music note in the text's colour where the panel shows through", () => {
    expect(
      draw({ pointed: true, probability: 50 }).querySelector(
        "[data-note-mark]",
      ),
    ).toHaveClass("text-fg")
    cleanup()
    expect(
      draw({ pointed: true, on: false }).querySelector("[data-note-mark]"),
    ).toHaveClass("text-fg")
  })

  it("marks each collision above the dot in its colour, bobbing on request", () => {
    const dot = draw(
      {},
      { collisions: [{ index: 1 }, { index: 7, bouncing: true }] },
    )
    const marks = [...dot.querySelectorAll<HTMLElement>("[data-collision]")]
    expect(marks.map((mark) => mark.style.color)).toEqual([
      "var(--midiseq-collision-1)",
      // the colours come round again
      "var(--midiseq-collision-1)",
    ])
    expect(marks.map((mark) => mark.dataset.bouncing)).toEqual([
      "false",
      "true",
    ])
    expect(marks[1]).toHaveClass("collision-bounce")
  })

  it("numbers a dot under it, 1-based", () => {
    expect(
      draw({}, { index: 4 }).querySelector(".ds-dot-index"),
    ).toHaveTextContent("5")
  })

  it("comes as a pip, and in a voice's colour", () => {
    expect(draw({}, { size: "pip" })).toHaveAttribute("data-size", "pip")
    cleanup()
    expect(
      draw({}, { voice: 2 }).style.getPropertyValue("--midiseq-voice"),
    ).toBe("var(--midiseq-voice-2)")
  })

  it("keeps the caller's name, tooltip, attributes and handlers", () => {
    const onClick = vi.fn()
    const dot = draw(
      {},
      {
        title: "Accent +\n50%",
        onClick,
        style: { gridColumn: 3 },
        ...{ "data-reached": true },
      },
    )
    expect(dot).toHaveAttribute("title", "Accent +\n50%")
    expect(dot).toHaveAttribute("data-reached", "true")
    expect(dot.style.gridColumn).toBe("3")
    fireEvent.click(dot)
    expect(onClick).toHaveBeenCalledOnce()
  })
})
