import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { MotionDetail, MotionRadar } from "./MotionRadar"
import { motionInto } from "./motion"

describe("voice leading", () => {
  it("keeps keyboard focus in navigation when Previous disappears on page one", () => {
    const steps = Array.from({ length: 17 }, () => [60])
    const wheel = (selected: number) => (
      <MotionRadar
        steps={steps}
        selected={selected}
        playing={null}
        renderStep={() => null}
        onSelect={vi.fn()}
      />
    )
    const { rerender } = render(wheel(16))
    const prev = screen.getByRole("button", { name: "Previous page" })
    prev.focus()
    fireEvent.click(prev)
    rerender(wheel(0))
    expect(screen.getByRole("button", { name: "Steps 1–16" })).toHaveFocus()
  })
  it("keeps the chart mounted on page changes and marks only the sounding spoke", () => {
    const steps = Array.from({ length: 17 }, (_, i) => [60 + i])
    const wheel = (playing: number) => (
      <MotionRadar
        steps={steps}
        selected={0}
        pageStep={playing}
        playing={playing}
        renderStep={() => null}
        onSelect={vi.fn()}
      />
    )
    const { container, rerender } = render(wheel(0))
    const chart = container.querySelector(".motion-chart")
    rerender(wheel(16))
    expect(container.querySelector(".motion-chart")).toBe(chart)
    expect(chart?.querySelectorAll(".motion-playing")).toHaveLength(1)
    expect(chart?.querySelector(".motion-selected")).toBeNull()
    expect(chart?.querySelector("[data-continuation]")).toHaveAttribute(
      "data-continuation",
      "1",
    )
    rerender(wheel(4))
    expect(chart?.querySelectorAll(".motion-playing")).toHaveLength(1)
    expect(chart?.querySelector(".motion-playing")).toHaveAttribute("cx", "486")
    expect(chart?.querySelector(".motion-selected")).toHaveAttribute(
      "y2",
      "114",
    )
  })
  it("keeps octave doubles and sorts the parent example by rank", () => {
    const steps = [
      [64, 53, 60, 57],
      [62, 60, 56, 53],
    ]
    expect(motionInto(steps, 1)).toEqual({
      previous: 0,
      pairs: [
        { from: 53, to: 53, delta: 0 },
        { from: 57, to: 56, delta: -1 },
        { from: 60, to: 60, delta: 0 },
        { from: 64, to: 62, delta: -2 },
      ],
      total: 3,
    })
    expect(
      motionInto(
        [
          [60, 72],
          [61, 73],
        ],
        1,
      )?.total,
    ).toBe(2)
    expect(steps[0]).toEqual([64, 53, 60, 57])
  })
  it("breaks at missing notes and unequal counts rather than calling them held", () => {
    for (const steps of [
      [[], [60]],
      [[60], []],
      [[60], [60, 72]],
      [[NaN], [60]],
    ]) {
      expect(motionInto(steps, 1)).toBeNull()
    }
    expect(motionInto([[60], [60]], 1)?.total).toBe(0)
    expect(motionInto([], 0)).toBeNull()
  })
  it("compares first with last and page starts with the actual preceding step", () => {
    const steps = Array.from({ length: 64 }, (_, i) => [60 + i])
    expect(motionInto(steps, 0)?.total).toBe(63)
    expect(motionInto(steps, 16)?.previous).toBe(15)
    expect(motionInto([[60]], 0)).toBeNull()
  })
  it("places the range and final-page rewind below the wheel", () => {
    const { container } = render(
      <MotionRadar
        steps={Array.from({ length: 17 }, () => [60])}
        selected={16}
        playing={null}
        onSelect={vi.fn()}
        renderStep={() => null}
      />,
    )
    const pages = screen.getByRole("navigation", { name: "Sequence pages" })
    expect(container.querySelector(".polar-navigation")).toContainElement(pages)
    expect(screen.getByText("Page 2 of 2")).toHaveClass("sr-only")
    expect(screen.getByText(/Each ring adds/)).toHaveClass("sr-only")
    expect(
      screen.getByRole("button", { name: "Rewind to beginning" }),
    ).toBeEnabled()
  })
  it("keeps both stacked routes readable without opening an inner panel", () => {
    vi.stubGlobal("matchMedia", () => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))
    try {
      render(<MotionDetail steps={[[60], [62]]} selected={1} />)
      const route = screen.getByText(/Step 01 → Step 02/)
      expect(route).toBeVisible()
      expect(route.closest("details")).toBeNull()
      expect(screen.getByText(/Step 02 → Step 01/)).toBeVisible()
    } finally {
      vi.unstubAllGlobals()
    }
  })
  it("pages the rim without dropping host controls or confusing selection with playback", () => {
    const select = vi.fn()
    const { rerender } = render(
      <MotionRadar
        steps={Array.from({ length: 64 }, () => [60])}
        selected={0}
        playing={1}
        onSelect={select}
        renderStep={(i) => <button type="button">Pad {i + 1}</button>}
      />,
    )
    expect(screen.getAllByRole("button", { name: /^Pad/ })).toHaveLength(16)
    expect(screen.getByText("Pad 1").parentElement).toHaveAttribute(
      "data-selected",
      "true",
    )
    expect(screen.getByText("Pad 2").parentElement).toHaveAttribute(
      "data-playing",
      "true",
    )
    fireEvent.click(screen.getByRole("button", { name: "Next page" }))
    expect(select).toHaveBeenCalledWith(16)
    rerender(
      <MotionRadar
        steps={Array.from({ length: 64 }, () => [60])}
        selected={16}
        playing={1}
        onSelect={select}
        renderStep={(i) => <button type="button">Pad {i + 1}</button>}
      />,
    )
    expect(screen.getByText("Pad 17")).toBeInTheDocument()
    expect(screen.queryByText("Pad 1")).not.toBeInTheDocument()
  })
  it("provides exact signed text and hears valid held or moving pairs only", () => {
    const hear = vi.fn()
    const { rerender } = render(
      <MotionDetail
        steps={[
          [53, 57, 60, 64],
          [53, 56, 60, 62],
        ]}
        selected={1}
        onHear={hear}
      />,
    )
    expect(screen.getByText("A3 → G#3: −1 semitone (Down)")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Play in context" }))
    expect(hear).toHaveBeenCalledOnce()
    rerender(<MotionDetail steps={[[60], [60]]} selected={1} onHear={null} />)
    expect(
      screen.getByRole("button", { name: "Play in context" }),
    ).toBeDisabled()
    rerender(<MotionDetail steps={[[], [60]]} selected={1} onHear={hear} />)
    expect(
      screen.getByRole("button", { name: "Play in context" }),
    ).toBeDisabled()
    expect(screen.getAllByText(/No comparison/)).toHaveLength(2)
  })
})
