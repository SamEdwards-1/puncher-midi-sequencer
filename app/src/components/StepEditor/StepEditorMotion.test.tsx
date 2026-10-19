import { act, cleanup, render } from "@testing-library/react"
import { useRef } from "react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { StepEditorMotion } from "./StepEditorMotion"

const moves: {
  target: Element
  frames: Keyframe[]
  cancel: ReturnType<typeof vi.fn>
}[] = []
const original = Element.prototype.animate
const originalMedia = window.matchMedia
function Scene({ open }: { open: boolean }) {
  const section = useRef<HTMLElement>(null)
  const timeline = useRef<HTMLDivElement>(null)
  return (
    <>
      <StepEditorMotion open={open} section={section} timeline={timeline} />
      <section ref={section}>
        {open && (
          <div data-step-editor-motion-body>
            <button type="button" id="live-control">
              Note
            </button>
          </div>
        )}
      </section>
      <div ref={timeline} data-timeline />
    </>
  )
}
beforeEach(() => {
  moves.length = 0
  window.matchMedia = vi.fn(() => ({ matches: false }) as MediaQueryList)
  Element.prototype.animate = function (frames) {
    const cancel = vi.fn()
    moves.push({ target: this, frames: frames as Keyframe[], cancel })
    return { cancel, onfinish: null } as unknown as Animation
  }
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    function (this: Element) {
      const top =
        this.hasAttribute("data-timeline") &&
        document.querySelector("[data-step-editor-motion-body]")
          ? 180
          : 0
      return {
        top,
        left: 0,
        width: 500,
        height: 180,
        bottom: top + 180,
        right: 500,
        x: 0,
        y: top,
        toJSON() {},
      }
    },
  )
})
afterEach(() => {
  cleanup()
  Element.prototype.animate = original
  window.matchMedia = originalMedia
  vi.restoreAllMocks()
})

it("animates editor folds without per-frame layout or live outgoing controls", async () => {
  const { rerender, unmount } = render(<Scene open={false} />)
  await act(async () => rerender(<Scene open />))
  expect(moves.some((move) => move.target.hasAttribute("data-timeline"))).toBe(
    true,
  )
  expect(
    moves.some((move) =>
      move.target.hasAttribute("data-step-editor-motion-body"),
    ),
  ).toBe(true)
  await act(async () => rerender(<Scene open={false} />))
  const ghost = document.querySelector("[data-step-editor-ghost]")
  expect(ghost).toHaveAttribute("inert")
  expect(ghost).toHaveAttribute("aria-hidden", "true")
  expect(ghost?.querySelector("[id]")).toBeNull()
  for (const move of moves)
    for (const frame of move.frames) {
      expect(
        Object.keys(frame).every((key) =>
          ["transform", "opacity", "offset"].includes(key),
        ),
      ).toBe(true)
    }
  unmount()
  expect(document.querySelector("[data-step-editor-ghost]")).toBeNull()
  expect(moves.every((move) => move.cancel.mock.calls.length > 0)).toBe(true)
})

it("cancels a closing editor before reopening so stale ghosts never accumulate", async () => {
  const { rerender } = render(<Scene open />)
  await act(async () => rerender(<Scene open={false} />))
  expect(document.querySelectorAll("[data-step-editor-ghost]")).toHaveLength(1)
  await act(async () => rerender(<Scene open />))
  expect(document.querySelectorAll("[data-step-editor-ghost]")).toHaveLength(0)
  expect(moves[0].cancel).toHaveBeenCalled()
})

it("skips editor motion and ghosts for reduced motion", async () => {
  vi.spyOn(window, "matchMedia").mockReturnValue({
    matches: true,
  } as MediaQueryList)
  const { rerender } = render(<Scene open />)
  await act(async () => rerender(<Scene open={false} />))
  expect(moves).toHaveLength(0)
  expect(document.querySelector("[data-step-editor-ghost]")).toBeNull()
})
