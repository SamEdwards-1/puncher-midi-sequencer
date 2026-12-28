import { createDefaultPatch } from "@midiseq/core"
import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { motionInto } from "../motion"
import { contextFor } from "../shared/metrics"
import { retained } from "./continuity"
import { continuity, movement, tension } from "./index"
import { MotionDetail } from "./MotionDetail"

const steps = [
  [45, 55, 60, 64],
  [52, 55, 59, 62],
  [41, 52, 57, 60],
]
describe("two-sided voice leading", () => {
  it("keeps G7 tension at three regardless of octave doubles or note order", () => {
    const notes = [67, 71, 74, 77]
    expect(
      tension.score(contextFor([notes, notes], 1, createDefaultPatch())),
    ).toBe(3)
    expect(
      tension.score(
        contextFor([notes, [89, 62, 55, 83, 67]], 1, createDefaultPatch()),
      ),
    ).toBe(3)
  })
  it("shows both continuity fractions with unequal chord sizes and names exact held notes", () => {
    render(
      <MotionDetail
        steps={[
          [48, 55, 64],
          [45, 55, 60, 64],
          [45, 60],
        ]}
        selected={1}
        continuity
      />,
    )
    expect(screen.getAllByText("2 of 4 · 50%")).toHaveLength(2)
    expect(screen.getByText("Held: G3 · E4")).toBeInTheDocument()
    expect(screen.getByText("Departures: C3")).toBeInTheDocument()
    expect(screen.getByText("Arrivals: A2 · C4")).toBeInTheDocument()
  })
  it("does not fabricate a self comparison for a single step", () => {
    expect(motionInto([[60]], 0)).toBeNull()
  })
  it("counts exact held pitches against the larger chord size", () => {
    expect(retained([48, 55, 64], [45, 55, 60, 64])).toMatchObject({
      held: [55, 64],
      count: 4,
      percent: 50,
    })
    expect(retained([60], [72])?.percent).toBe(0)
    expect(retained([], [60])).toBeNull()
    expect(continuity.limits).toEqual([0, 100])
  })
  it("preserves incoming movement when previewing a jump", () => {
    const { container, rerender } = render(
      <MotionDetail steps={steps} selected={1} />,
    )
    expect(
      [...container.querySelectorAll("[data-motion-total]")].map((n) =>
        n.getAttribute("data-motion-total"),
      ),
    ).toEqual(["10", "18"])
    rerender(<MotionDetail steps={steps} selected={1} destination={0} />)
    expect(
      [...container.querySelectorAll("[data-motion-total]")].map((n) =>
        n.getAttribute("data-motion-total"),
      ),
    ).toEqual(["10", "10"])
    expect(screen.getByText(/A2 → E3: \+7/)).toBeInTheDocument()
  })
  it("updates both neighbors from the same draft", () => {
    const draft = steps.map((n) => [...n])
    draft[1][3] = 63
    const { container } = render(<MotionDetail steps={draft} selected={1} />)
    expect(
      [...container.querySelectorAll("[data-motion-total]")].map((n) =>
        n.getAttribute("data-motion-total"),
      ),
    ).toEqual(["9", "19"])
  })
  it("retains a valid side when the other side has unequal notes", () => {
    const { container } = render(
      <MotionDetail steps={[[60], [62], [60, 64]]} selected={1} />,
    )
    expect(
      [...container.querySelectorAll("[data-motion-total]")].map((n) =>
        n.getAttribute("data-motion-total"),
      ),
    ).toEqual(["2", ""])
  })
  it("keeps movement proposals bounded and preserves every pitch class", () => {
    const context = contextFor(steps, 1, createDefaultPatch())
    const proposals = [
      ...(movement.candidates?.(context, { bass: false, pitches: false }) ??
        []),
    ]
    expect(proposals.length).toBeLessThan(120)
    expect(
      proposals.some((n) => (motionInto([steps[0], n], 1)?.total ?? 0) > 10),
    ).toBe(true)
    for (const notes of proposals)
      expect([...new Set(notes.map((n) => n % 12))].sort()).toEqual(
        [4, 7, 11, 2].sort(),
      )
  })
})
