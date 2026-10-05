import { act, cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { PianoRollPreview } from "./PianoRollPreview"

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it("regroups tint with zoom and available width, keeping tint beneath notes", () => {
  let width = 675
  let resize = () => {}
  vi.spyOn(SVGElement.prototype, "getBoundingClientRect").mockImplementation(
    () => ({
      width,
      height: 168,
      top: 0,
      left: 0,
      right: width,
      bottom: 168,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }),
  )
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        resize = callback
      }
      observe() {}
      disconnect() {}
    },
  )
  const { rerender, container } = render(<PianoRollPreview visibleBeats={64} />)
  expect(screen.getByRole("img")).toHaveAttribute("data-band-beats", "8")
  rerender(<PianoRollPreview visibleBeats={4} />)
  expect(screen.getByRole("img")).toHaveAttribute("data-band-beats", "0.5")
  act(() => {
    width = 355
    resize()
  })
  expect(screen.getByRole("img")).toHaveAttribute("data-band-beats", "1")
  rerender(<PianoRollPreview visibleBeats={1} />)
  expect(screen.getByRole("img")).toHaveAttribute("data-band-beats", "0.25")
  const band = container.querySelector("[data-roll-band]")
  expect(band).toHaveAttribute("fill", "var(--midiseq-roll-band)")
  const note = container.querySelector('rect[fill="var(--midiseq-voice-0)"]')
  expect(band?.compareDocumentPosition(note as Node)).toBe(
    Node.DOCUMENT_POSITION_FOLLOWING,
  )
})
