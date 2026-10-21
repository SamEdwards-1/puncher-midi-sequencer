import { cleanup, render } from "@testing-library/react"
import { useRef } from "react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { useGridFeedback } from "./useGridFeedback"

const moves: { target: Element; cancel: ReturnType<typeof vi.fn> }[] = []
const original = Element.prototype.animate
const media = window.matchMedia
function Scene({
  values,
  operation = 0,
  selected = 0,
}: {
  values: string[]
  operation?: number
  selected?: number
}) {
  const root = useRef<HTMLDivElement>(null)
  useGridFeedback(root, values, operation, 0)
  return (
    <div ref={root}>
      {values.map((_, index) => (
        <button
          type="button"
          key={String(index)}
          data-step-index={index}
          data-selected={index === selected}
        >
          <span className="ds-step-surface" />
        </button>
      ))}
    </div>
  )
}
beforeEach(() => {
  moves.length = 0
  window.matchMedia = vi.fn(() => ({ matches: false }) as MediaQueryList)
  Element.prototype.animate = function () {
    const cancel = vi.fn()
    moves.push({ target: this, cancel })
    return { cancel, onfinish: null } as unknown as Animation
  }
})
afterEach(() => {
  cleanup()
  Element.prototype.animate = original
  window.matchMedia = media
  vi.restoreAllMocks()
})

it("animates changed content without replaying on selection or duplicating explicit grid edits", () => {
  const { rerender } = render(<Scene values={["60", "64"]} />)
  moves.length = 0
  rerender(<Scene values={["60", "64"]} selected={1} />)
  expect(moves).toHaveLength(0)
  rerender(<Scene values={["62", "64"]} />)
  expect(moves).toHaveLength(1)
  expect(moves[0].target.parentElement).toHaveAttribute("data-step-index", "0")
  rerender(<Scene values={["", ""]} operation={1} />)
  expect(moves).toHaveLength(1)
})

it("cancels repeated updates and all outstanding motion on unmount without measuring layout", () => {
  const measure = vi.spyOn(Element.prototype, "getBoundingClientRect")
  const { rerender, unmount } = render(<Scene values={["60"]} />)
  rerender(<Scene values={["61"]} />)
  rerender(<Scene values={["62"]} />)
  expect(moves).toHaveLength(3)
  expect(moves[1].cancel).toHaveBeenCalledOnce()
  unmount()
  expect(moves[2].cancel).toHaveBeenCalledOnce()
  expect(measure).not.toHaveBeenCalled()
})

it("skips entry and update feedback for reduced motion", () => {
  vi.mocked(window.matchMedia).mockReturnValue({
    matches: true,
  } as MediaQueryList)
  const { rerender } = render(<Scene values={["60"]} />)
  rerender(<Scene values={["62"]} />)
  expect(moves).toHaveLength(0)
})
