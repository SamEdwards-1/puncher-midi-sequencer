import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { IntervalDetail, IntervalRadar, sameIntervals } from "./IntervalRadar"
import { intervalCounts, intervalPairs, intervalScale } from "./intervals"

afterEach(cleanup)
const dm7 = [50, 53, 57, 60]
const am7 = [57, 60, 64, 67]

describe("interval analysis", () => {
  it("matches Dm7 and Am7 despite their different roots", () => {
    expect(intervalCounts(dm7)).toEqual([0, 1, 2, 1, 2, 0])
    expect(sameIntervals(dm7, am7)).toBe(true)
    expect(sameIntervals(dm7, [60, 64, 67])).toBe(false)
  })
  it("ignores inversion and octave doubling", () => {
    expect(intervalCounts([60, 62, 65, 69, 74, 77])).toEqual(
      intervalCounts(dm7),
    )
  })
  it("counts each tritone once and all four diminished seventh minor thirds", () => {
    expect(intervalCounts([60, 66])).toEqual([0, 0, 0, 0, 0, 1])
    expect(intervalCounts([60, 63, 66, 69])).toEqual([0, 0, 4, 0, 0, 2])
    expect(intervalPairs(dm7)[2]).toEqual([
      [0, 9],
      [2, 5],
    ])
  })
  it("never matches steps without pairs", () => {
    expect(sameIntervals([], [])).toBe(false)
    expect(sameIntervals([60, 72], [62])).toBe(false)
    expect(intervalScale([[], [60]])).toBe(1)
  })
})

it("uses the same outer ring for every miniature across the sequence", () => {
  const steps = [dm7, [60, 63, 66, 69]]
  const scale = intervalScale(steps)
  const { rerender } = render(<IntervalRadar notes={dm7} scale={scale} />)
  expect(screen.getByRole("img")).toHaveAttribute("data-interval-scale", "4")
  rerender(<IntervalRadar notes={steps[1]} scale={scale} />)
  expect(screen.getByRole("img")).toHaveAttribute("data-interval-scale", "4")
})

it("explains all six interval abbreviations and their counts on focus", () => {
  render(<IntervalDetail steps={[dm7]} selected={0} />)
  const tips = [
    "Minor second or major seventh: 0 pairs",
    "Major second or minor seventh: 1 pair",
    "Minor third or major sixth: 2 pairs",
    "Major third or minor sixth: 1 pair",
    "Perfect fourth or perfect fifth: 2 pairs",
    "Tritone: 0 pairs",
  ]
  const buttons = screen.getAllByRole("button")
  expect(buttons).toHaveLength(tips.length)
  buttons.forEach((button, i) => {
    fireEvent.focus(button)
    expect(button).toHaveAccessibleDescription(tips[i])
    fireEvent.blur(button)
  })
})

it("reveals exact pitch class pairs with selectable accessible counts", () => {
  render(<IntervalDetail steps={[dm7, am7, []]} selected={0} />)
  expect(screen.getByText("Matching steps: 1")).toBeInTheDocument()
  expect(screen.getByText(/Equal counts can describe/)).toHaveClass("sr-only")
  const count = screen.getByRole("button", { name: "m3 / M6: 2 pairs" })
  fireEvent.click(count)
  expect(count).toHaveAttribute("aria-pressed", "true")
  expect(screen.getByText(/C–A, D–F/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole("button", { name: "Tritone: 0 pairs" }))
  expect(screen.getByText(/No pairs/)).toBeInTheDocument()
})
