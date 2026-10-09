import { createDefaultPatch } from "@midiseq/core"
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import RootStore from "../../stores/RootStore"
import { choose } from "../../test/combobox"
import {
  dotEdit,
  dotOptions,
  moreItem,
  narrowStrips,
  pick,
} from "../../test/dotOptions"
import { ManualTicker } from "../../test/fakes"
import { App } from "../App/App"
import { LONG_PRESS_MS } from "./longPress"

let rootStore: RootStore

const renderApp = () => {
  rootStore = new RootStore({
    requestMIDIAccess: null,
    ticker: new ManualTicker(),
    storage: null,
  })
  rootStore.sequencerStore.patch = createDefaultPatch()
  render(<App rootStore={rootStore} />)
}

const patch = () => rootStore.sequencerStore.patch
// Queries look in the lanes rather than the whole app: a role query names
// every element it passes, and in jsdom that takes a computed style each.
const lanes = () => within(screen.getByRole("region", { name: "Patterns" }))
const lane = (voice: number) =>
  lanes().getByRole("group", { name: `Voice ${voice} pattern` })
const dot = (voice: number, number: number) =>
  lanes().getByRole("button", { name: `Voice ${voice} Dot ${number}` })
const isOpen = (voice: number) => lane(voice).getAttribute("data-open")
const selected = (voice: number) =>
  within(lane(voice))
    .getAllByRole("button", { name: /Dot/ })
    .flatMap((button, index) =>
      button.getAttribute("data-selected") === "true" ? [index + 1] : [],
    )
const strip = (voice: number, number: number) =>
  lanes().queryByRole("group", { name: `Voice ${voice} Dot ${number}` })

beforeEach(renderApp)

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe("opening a voice", () => {
  it("opens on a right-click, its dots big and numbered, the others pips", () => {
    expect(isOpen(1)).toBe("false")
    fireEvent.contextMenu(dot(1, 3))

    expect(isOpen(1)).toBe("true")
    expect(dot(1, 3)).toHaveAttribute("data-size", "big")
    expect(dot(1, 3)).toHaveAttribute("data-selected", "true")
    expect(dot(1, 3).textContent).toBe("3")
    // an 8th-note step plays one of an 8th-note voice's sixteen dots
    expect(lane(1)).toHaveTextContent("8th · 16 dots · Nth · ¹⁄₁₆× a step")
    expect(strip(1, 3)).toBeInTheDocument()
    for (const voice of [2, 3, 4]) {
      expect(isOpen(voice)).toBe("false")
      expect(dot(voice, 3)).toHaveAttribute("data-size", "pip")
    }
  })

  it("switches a dot on a click, and opens its voice on it", () => {
    fireEvent.click(dot(1, 2))
    expect(patch().voices[0].pattern[1].on).toBe(false)
    expect(isOpen(1)).toBe("true")
    expect(selected(1)).toEqual([2])
    expect(strip(1, 2)).toBeInTheDocument()

    // in the voice open, a click switches a dot and selects it
    const was = patch().voices[0].pattern[4].on
    fireEvent.click(dot(1, 5))
    expect(patch().voices[0].pattern[4].on).toBe(!was)
    expect(selected(1)).toEqual([5])
    expect(strip(1, 5)).toBeInTheDocument()

    // and in another voice, opens that one instead
    fireEvent.click(dot(3, 2))
    expect(isOpen(1)).toBe("false")
    expect(isOpen(3)).toBe("true")
    expect(selected(3)).toEqual([2])
  })

  it("says whether a dot is on, as a click switches it", () => {
    expect(dot(1, 2)).toHaveAttribute("aria-pressed", "true")
    fireEvent.click(dot(1, 2))
    expect(dot(1, 2)).toHaveAttribute("aria-pressed", "false")
  })

  it("keeps a double-click's second click off what opening moved under it", () => {
    const on = patch().voices[2].pattern[1].on
    fireEvent.click(dot(3, 2), { detail: 1 })
    expect(isOpen(3)).toBe("true")
    expect(patch().voices[2].pattern[1].on).toBe(!on)
    // the card now under the mouse: its switch for the dot
    const strip3 = within(strip(3, 2) as HTMLElement)
    const toggle = strip3.getByRole("switch")
    fireEvent.mouseDown(toggle, { detail: 2 })
    fireEvent.click(toggle, { detail: 2 })
    expect(patch().voices[2].pattern[1].on).toBe(!on)

    // the dot itself takes it, as a click in the open voice
    fireEvent.click(dot(3, 2), { detail: 1 })
    fireEvent.click(dot(3, 2), { detail: 2 })
    expect(patch().voices[2].pattern[1].on).toBe(!on)
    // and a click of its own on the switch is the switch's
    fireEvent.click(toggle, { detail: 1 })
    expect(patch().voices[2].pattern[1].on).toBe(on)
  })

  it("keeps the focus on a dot whose click opens its voice", () => {
    const pressed = dot(2, 4)
    pressed.focus()
    // Enter and Space press a button, as a click does
    fireEvent.click(pressed)
    expect(dot(2, 4)).toBe(pressed)
    expect(isOpen(2)).toBe("true")
    expect(document.activeElement).toBe(dot(2, 4))
  })

  it("moves to another dot, or another voice, on a right-click", () => {
    fireEvent.contextMenu(dot(1, 5))
    fireEvent.contextMenu(dot(1, 7))
    expect(selected(1)).toEqual([7])
    expect(strip(1, 7)).toBeInTheDocument()

    fireEvent.contextMenu(dot(3, 2))
    expect(isOpen(1)).toBe("false")
    expect(isOpen(3)).toBe("true")
    expect(selected(1)).toEqual([])
    expect(selected(3)).toEqual([2])
  })

  it("opens from the voice's header, on the dot it last had", () => {
    fireEvent.click(lanes().getByRole("button", { name: "Select voice 2" }))
    expect(isOpen(2)).toBe("true")
    expect(selected(2)).toEqual([1])

    fireEvent.contextMenu(dot(2, 6))
    fireEvent.click(lanes().getByRole("button", { name: "Select voice 1" }))
    expect(isOpen(2)).toBe("false")
    fireEvent.click(lanes().getByRole("button", { name: "Select voice 2" }))
    expect(selected(2)).toEqual([6])
  })

  it("closes again from its header, as its expanded state says", () => {
    const header = lanes().getByRole("button", { name: "Select voice 3" })
    fireEvent.click(header)
    expect(header).toHaveAttribute("aria-expanded", "true")
    fireEvent.click(header)
    expect(isOpen(3)).toBe("false")
    expect(header).toHaveAttribute("aria-expanded", "false")
    expect(header).toHaveAttribute("aria-pressed", "true")
  })

  it("opens on a long touch, which doesn't switch the dot too", () => {
    vi.useFakeTimers()
    const target = dot(1, 4)
    fireEvent.pointerDown(target, { pointerType: "touch", button: 0 })
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS))
    fireEvent.pointerUp(target, { pointerType: "touch" })
    fireEvent.click(target)

    expect(isOpen(1)).toBe("true")
    expect(selected(1)).toEqual([4])
    expect(patch().voices[0].pattern[3].on).toBe(true)

    // a short touch is a click
    fireEvent.pointerDown(target, { pointerType: "touch", button: 0 })
    fireEvent.pointerUp(target, { pointerType: "touch" })
    fireEvent.click(target)
    expect(patch().voices[0].pattern[3].on).toBe(false)
  })

  it("leaves a mouse held down to its click", () => {
    vi.useFakeTimers()
    fireEvent.pointerDown(dot(1, 4), { pointerType: "mouse", button: 0 })
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS * 2))
    expect(isOpen(1)).toBe("false")
  })
})

describe("closing a voice", () => {
  it("closes from its corner, handing the focus to the dot", () => {
    fireEvent.contextMenu(dot(2, 3))
    fireEvent.click(lanes().getByRole("button", { name: "Close voice 2" }))
    expect(isOpen(2)).toBe("false")
    expect(strip(2, 3)).toBeNull()
    expect(document.activeElement).toBe(dot(2, 3))
  })

  it("closes on Escape, but not while a field is typed in", () => {
    fireEvent.contextMenu(dot(1, 1))
    const field = dotOptions(1, 1).getByRole("textbox", { name: "Velocity" })
    field.focus()
    fireEvent.keyDown(field, { key: "Escape" })
    expect(isOpen(1)).toBe("true")

    fireEvent.keyDown(window, { key: "Escape" })
    expect(isOpen(1)).toBe("false")
  })

  it("closes its menu on Escape before the voice", () => {
    narrowStrips()
    fireEvent.contextMenu(dot(1, 1))
    fireEvent.click(
      dotOptions(1, 1).getByRole("button", {
        name: "Copy, paste, shift, swap, insert, reset",
      }),
    )
    const menu = screen.getByRole("menu")
    fireEvent.keyDown(within(menu).getAllByRole("button")[0], {
      key: "Escape",
    })
    expect(screen.queryByRole("menu")).toBeNull()
    expect(isOpen(1)).toBe("true")
  })

  it("leaves Escape to a popover open elsewhere, focused or not", () => {
    fireEvent.contextMenu(dot(1, 1))
    fireEvent.click(
      screen.getByRole("button", {
        name: "Modulation settings: Voice 1 · Pace",
      }),
    )
    fireEvent.keyDown(window, { key: "Escape" })
    expect(
      screen.queryByRole("dialog", { name: "Modulation: Voice 1 · Pace" }),
    ).toBeNull()
    expect(isOpen(1)).toBe("true")

    fireEvent.keyDown(window, { key: "Escape" })
    expect(isOpen(1)).toBe("false")
  })

  it("closes with the lanes, so a render after starts closed", () => {
    fireEvent.contextMenu(dot(2, 4))
    cleanup()
    renderApp()
    expect(isOpen(2)).toBe("false")
  })
})

describe("the keyboard", () => {
  it("moves the selection along the open voice's dots, round its sixteen", () => {
    fireEvent.contextMenu(dot(1, 2))
    fireEvent.keyDown(dot(1, 2), { key: "ArrowRight" })
    expect(selected(1)).toEqual([3])
    expect(document.activeElement).toBe(dot(1, 3))

    fireEvent.keyDown(dot(1, 3), { key: "Home" })
    fireEvent.keyDown(dot(1, 1), { key: "ArrowLeft" })
    expect(selected(1)).toEqual([16])
    fireEvent.keyDown(dot(1, 16), { key: "ArrowRight" })
    expect(selected(1)).toEqual([1])
    fireEvent.keyDown(dot(1, 1), { key: "End" })
    expect(selected(1)).toEqual([16])
  })

  it("leaves the arrows alone in a pip row", () => {
    fireEvent.contextMenu(dot(1, 2))
    fireEvent.keyDown(dot(2, 2), { key: "ArrowRight" })
    expect(isOpen(2)).toBe("false")
    expect(selected(1)).toEqual([2])
  })
})

describe("the dot's options", () => {
  it("sets every option with buttons and lists, no native select", () => {
    fireEvent.contextMenu(dot(1, 2))
    const options = dotOptions(1, 2)
    expect(
      screen
        .getByRole("group", { name: "Voice 1 Dot 2" })
        .querySelector("select"),
    ).toBeNull()

    fireEvent.click(options.getByRole("switch", { name: "Dot 2 on" }))
    pick(options, "Articulation", "Tie")
    pick(options, "Accent", "+")
    pick(options, "Ratchet", "4")
    choose(options.getByLabelText("Probability"), "25%")
    choose(options.getByLabelText("Condition"), "1x")
    expect(patch().voices[0].pattern[1]).toMatchObject({
      on: false,
      articulation: "tie",
      accent: "+",
      ratchet: 4,
      probability: 25,
      condition: "1x",
    })
    // the dot shows it at once
    expect(dot(1, 2)).toHaveAttribute("data-on", "false")
    expect(dot(1, 2)).toHaveAttribute("data-ratchet", "4")
  })

  it("has a gear on each option a CC can drive, and none on the accent or velocity", () => {
    fireEvent.contextMenu(dot(1, 2))
    const gears = dotOptions(1, 2)
      .getAllByRole("button", { name: /^Modulation settings: / })
      .map((gear) => gear.getAttribute("aria-label"))
    expect(gears).toEqual(
      ["Articulation", "Ratchet", "Probability", "Condition"].map(
        (option) => `Modulation settings: Voice 1 · Dot 2 · ${option}`,
      ),
    )
  })

  it("names the dot and the pattern's length", () => {
    fireEvent.contextMenu(dot(1, 2))
    expect(
      screen.getByRole("group", { name: "Voice 1 Dot 2" }),
    ).toHaveTextContent("Dot 2 · of 16")
  })

  it("moves dots about from the buttons at its far end", () => {
    fireEvent.contextMenu(dot(1, 2))
    const options = dotOptions(1, 2)
    expect(
      options.queryByRole("button", {
        name: "Copy, paste, shift, swap, insert, reset",
      }),
    ).toBeNull()
    pick(options, "Ratchet", "2")
    dotEdit(options, "Shift right")
    expect(patch().voices[0].pattern[2].ratchet).toBe(2)
    expect(patch().voices[0].pattern[1].ratchet).toBe(1)

    // each move a pair of buttons under its name
    pick(options, "Swap", "Swap right")
    expect(patch().voices[0].pattern[1].ratchet).toBe(2)
  })

  it("keeps the menu's rules: paste once a dot is copied", () => {
    fireEvent.contextMenu(dot(1, 1))
    const options = dotOptions(1, 1)
    expect(options.getByRole("button", { name: "Paste" })).toBeDisabled()
    expect(options.getByRole("button", { name: "Swap left" })).toBeDisabled()
    dotEdit(options, "Copy")
    expect(options.getByRole("button", { name: "Paste" })).toBeEnabled()
  })

  it("puts them behind ⋯ where the strip is too narrow", () => {
    narrowStrips()
    fireEvent.contextMenu(dot(1, 2))
    const options = dotOptions(1, 2)
    expect(options.queryByRole("button", { name: "Shift right" })).toBeNull()
    pick(options, "Ratchet", "2")
    moreItem(options, "Shift right")
    expect(patch().voices[0].pattern[2].ratchet).toBe(2)
    expect(patch().voices[0].pattern[1].ratchet).toBe(1)
  })

  it("measures the strip again for a dot whose label is wider", () => {
    // the dot's label over the switch is 20 px a character, every other
    // control 100 px and the edits 260 px, in a strip with room for the
    // edits beside "Dot 3 · of 16" but not "Dot 13 · of 16"
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      function (this: HTMLElement) {
        const width = this.matches("[data-dot-options]")
          ? 1130
          : this.matches("[data-dot-edits]")
            ? 260
            : this.matches("[data-dot-options] > :first-child")
              ? 20 * (this.querySelector("span")?.textContent?.length ?? 0)
              : 100
        return {
          left: 0,
          top: 0,
          right: width,
          bottom: 40,
          width,
          height: 40,
        } as DOMRect
      },
    )
    const shiftRight = (number: number) =>
      dotOptions(1, number).queryByRole("button", { name: "Shift right" })
    fireEvent.contextMenu(dot(1, 3))
    expect(shiftRight(3)).not.toBeNull()
    fireEvent.contextMenu(dot(1, 13))
    expect(shiftRight(13)).toBeNull()
    // and back again where it fits
    fireEvent.contextMenu(dot(1, 3))
    expect(shiftRight(3)).not.toBeNull()
  })
})
