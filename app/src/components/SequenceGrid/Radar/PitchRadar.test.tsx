import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { makeScale } from "../../../theory/scales"
import { PitchDetail, PitchRadar } from "./PitchRadar"

const scale = makeScale(0, "major", "ignore")
const draw = (notes: readonly number[], fifths = false) =>
  render(<PitchRadar notes={notes} scale={scale} fifths={fifths} />)

describe("pitch radar", () => {
  it("keeps C at the top and connects occupied pitches in angular order in both layouts", () => {
    const { container, rerender } = draw([60, 64, 67])
    expect(container.querySelector('[data-pitch="0"]')).toHaveAttribute(
      "transform",
      "translate(150 38)",
    )
    expect(container.querySelector("polygon")).toHaveAttribute(
      "data-order",
      "0,4,7",
    )
    rerender(<PitchRadar notes={[60, 64, 67]} scale={scale} fifths />)
    expect(container.querySelector("polygon")).toHaveAttribute(
      "data-order",
      "0,7,4",
    )
  })
  it("does not invent a polygon for empty steps", () => {
    const { container } = draw([])
    expect(container.querySelector("polygon, polyline")).toBeNull()
    expect(screen.getByRole("img")).toHaveAccessibleName(/No notes/)
    expect(container.querySelectorAll("[data-occupied=true]")).toHaveLength(0)
  })
  it("folds octave duplicates into one dot and marks its root", () => {
    const { container } = draw([60, 72, 84])
    expect(container.querySelectorAll("[data-occupied=true]")).toHaveLength(1)
    expect(container.querySelectorAll("[data-root]")).toHaveLength(1)
    expect(container.querySelector("polygon, polyline")).toBeNull()
  })
  it("draws two distinct notes as a line rather than a closed polygon", () => {
    const { container } = draw([60, 67, 72])
    expect(container.querySelector("polygon")).toBeNull()
    expect(container.querySelector("polyline")).toHaveAttribute(
      "data-order",
      "0,7",
    )
  })
  it("marks an inversion's harmonic root instead of its bass", () => {
    const { container } = draw([64, 67, 72])
    expect(
      container.querySelector('[data-pitch="0"] [data-root]'),
    ).not.toBeNull()
    expect(container.querySelector('[data-pitch="4"] [data-root]')).toBeNull()
  })
  it("leaves unknown chords without a root and unconstrained pitches without exceptions", () => {
    const { container } = render(
      <PitchRadar notes={[60, 61, 66]} scale={null} fifths={false} />,
    )
    expect(
      container.querySelector("[data-root], [data-outside-mark]"),
    ).toBeNull()
  })
  it("slashes and names chromatic exceptions and shared tones across octaves", () => {
    const { container } = render(
      <PitchDetail
        notes={[53, 56, 60, 62]}
        previous={[65, 69, 72, 76]}
        scale={scale}
        fifths={false}
        onFifths={vi.fn()}
      />,
    )
    expect(
      container.querySelector('[data-pitch="8"] [data-outside-mark]'),
    ).not.toBeNull()
    expect(
      screen.getByText("Shared with previous step: F, C"),
    ).toBeInTheDocument()
    expect(screen.getByText("Outside C major: G#")).toBeInTheDocument()
    expect(screen.getByRole("img")).toHaveAccessibleName(
      /Root: F.*Outside C major: G#/,
    )
    expect(container.querySelectorAll("svg text")).toHaveLength(12)
  })
  it("lets the host control the ordering with keyboard-accessible buttons", () => {
    const onFifths = vi.fn()
    render(
      <PitchDetail
        notes={[60]}
        previous={[]}
        scale={null}
        fifths={false}
        onFifths={onFifths}
      />,
    )
    expect(screen.getByRole("button", { name: "Chromatic" })).toHaveAttribute(
      "aria-pressed",
      "true",
    )
    for (const name of ["Chromatic", "Fifths"]) {
      expect(screen.getByRole("button", { name })).toHaveAttribute(
        "data-size",
        "pill",
      )
    }
    fireEvent.click(screen.getByRole("button", { name: "Fifths" }))
    expect(onFifths).toHaveBeenCalledWith(true)
    expect(
      screen.getByText("Shared with previous step: None"),
    ).toBeInTheDocument()
    expect(screen.getByText("Unconstrained scale")).toBeInTheDocument()
  })
})
