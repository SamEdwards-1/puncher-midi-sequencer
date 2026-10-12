import { act, fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import {
  openEditor,
  points,
  ramp,
  rootStore,
  startStore,
} from "../../test/envelopeEditor"
import { App } from "../App/App"

// The CC roll's keyboard model (#299): a keyboard-only user can do whatever
// the mouse does to a point, and a screen reader hears which point is active.

const setup = () => {
  render(<App rootStore={startStore(ramp, (patch) => patch)} />)
  openEditor(ramp)
}

const roll = () => screen.getByRole("listbox", { name: "Envelope" })
const key = (init: KeyboardEventInit) => fireEvent.keyDown(roll(), init)
const active = () => {
  const id = roll().getAttribute("aria-activedescendant")
  return id === null ? null : document.getElementById(id)
}

describe("the CC roll from the keyboard", () => {
  it("names the active point, and moves it in value and time, without the mouse", () => {
    setup()
    act(() => roll().focus())
    // focus from the keyboard lands on the first point
    expect(active()).toHaveAccessibleName("Point 1 at 1.1.2: 32")
    expect(active()).toHaveAttribute("aria-selected", "true")

    key({ key: "ArrowRight" })
    expect(active()).toHaveAccessibleName("Point 2 at 1.1.4: 96")
    key({ key: "ArrowUp" })
    key({ key: "PageUp" })
    expect(points()[1]).toEqual({ time: 0.75, value: 107 })
    // moved earlier by a grid line, the 1/16 grid being a quarter of the step
    key({ key: "ArrowLeft", shiftKey: true })
    expect(points()[1]).toEqual({ time: 0.5, value: 107 })
    // said aloud, as an edit doesn't move the active point
    expect(
      document.querySelector("[data-envelope-announce]"),
    ).toHaveTextContent("Point 2 at 1.1.3: 107")

    // a run of nudges to the one point undoes as one
    act(() => rootStore.history.undo())
    expect(points()[1]).toEqual({ time: 0.75, value: 96 })
  })

  it("adds a point after the active one, and deletes it, from the keyboard", () => {
    setup()
    act(() => roll().focus())
    key({ key: "Insert" })
    // on the next grid line, on the line, so the shape is unchanged
    expect(points()).toEqual([
      { time: 0.25, value: 32 },
      { time: 0.5, value: 64 },
      { time: 0.75, value: 96 },
    ])
    expect(active()).toHaveAccessibleName("Point 2 at 1.1.3: 64")

    key({ key: "Delete" })
    expect(points()).toEqual(ramp)
    expect(active()).toHaveAccessibleName("Point 1 at 1.1.2: 32")
  })

  it("opens the active point's options on Enter, focused, and returns focus on Escape", () => {
    setup()
    act(() => roll().focus())
    key({ key: "ArrowRight" })
    key({ key: "Enter" })
    const dialog = screen.getByRole("dialog", { name: "Point 2" })
    expect(dialog).toContainElement(document.activeElement as HTMLElement)
    expect(document.activeElement).toHaveAccessibleName("Point 2 value")

    fireEvent.keyDown(window, { key: "Escape" })
    expect(screen.queryByRole("dialog", { name: "Point 2" })).toBeNull()
    expect(document.activeElement).toBe(roll())
  })

  it("keeps the arrows from reaching the app's own shortcuts", () => {
    setup()
    act(() => roll().focus())
    const reached: string[] = []
    const listen = (event: KeyboardEvent) => reached.push(event.key)
    window.addEventListener("keydown", listen)
    key({ key: "ArrowRight" })
    key({ key: "Home" })
    window.removeEventListener("keydown", listen)
    expect(reached).toEqual([])
  })
})

describe("the ruler without dragging", () => {
  const ruler = () => screen.getByRole("slider", { name: "Ruler" })
  const view = () =>
    (document.querySelector("svg[data-view]") as SVGSVGElement).dataset.view

  it("zooms with buttons and keys, and scrolls with the arrows", () => {
    setup()
    expect(view()).toBe("0-1")
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }))
    expect(view()).toBe("0.25-0.75")
    expect(ruler()).toHaveAttribute("aria-valuetext", "1.1.2 to 1.1.4")

    fireEvent.keyDown(ruler(), { key: "End" })
    expect(view()).toBe("0.5-1")
    fireEvent.keyDown(ruler(), { key: "+" })
    expect(view()).toBe("0.625-0.875")
    fireEvent.keyDown(ruler(), { key: "ArrowLeft" })
    expect(Number(view()?.split("-")[0])).toBeLessThan(0.625)

    fireEvent.click(screen.getByRole("button", { name: "Zoom to fit" }))
    expect(view()).toBe("0-1")
    expect(screen.getByRole("button", { name: "Zoom out" })).toBeDisabled()
  })
})
