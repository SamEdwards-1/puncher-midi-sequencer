import { createDefaultPatch, GM_PROGRAMS } from "@midiseq/core"
import { act, fireEvent, render, screen, within } from "@testing-library/react"
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from "vitest"
import RootStore from "../../stores/RootStore"
import { dotOptions, pick } from "../../test/dotOptions"
import { ManualTicker } from "../../test/fakes"
import { App } from "../App/App"
import { LONG_PRESS_MS } from "../VoiceLanes/longPress"

let rootStore: RootStore

// a phone's window, as far as media queries go
const phone = () =>
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: Number(/min-width: (\d+)px/.exec(query)?.[1] ?? 0) <= 375,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))

const renderApp = () => {
  phone()
  rootStore = new RootStore({
    requestMIDIAccess: null,
    ticker: new ManualTicker(),
    storage: null,
  })
  rootStore.sequencerStore.patch = createDefaultPatch()
  render(<App rootStore={rootStore} />)
}

const patch = () => rootStore.sequencerStore.patch
const tab = (name: string) => screen.getByRole("tab", { name })
const lanes = () => within(screen.getByRole("region", { name: "Patterns" }))
const lane = (voice: number) =>
  lanes().getByRole("group", { name: `Voice ${voice} pattern` })
const dot = (voice: number, number: number) =>
  lanes().getByRole("button", { name: `Voice ${voice} Dot ${number}` })
const size = (voice: number) => lane(voice).getAttribute("data-size")
const bar = () => document.querySelector("[data-dot-bar]") as HTMLElement
const options = (voice: number, number: number) =>
  screen.getByRole("button", {
    name: `Options for voice ${voice} dot ${number}`,
  })
const sheet = () => screen.queryByRole("dialog")
// the voice open, whichever an earlier test left open
const openVoice = (voice: number) => {
  if (size(voice) !== "big") {
    fireEvent.click(
      lanes().getByRole("button", { name: `Select voice ${voice}` }),
    )
  }
}
const instrument = GM_PROGRAMS[createDefaultPatch().voices[1].program]

beforeEach(renderApp)

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe("a phone", () => {
  it("gives the step a tab of its own, between the grid and the voices", () => {
    const panes = within(
      screen.getByRole("tablist", { name: "Settings panes" }),
    )
    expect(panes.getAllByRole("tab").map((each) => each.textContent)).toEqual([
      "Grid",
      "Step",
      "Voices",
      "Setup",
    ])
    // the grid's tab is the grid and its actions
    expect(screen.getByRole("region", { name: "Grid" })).toBeInTheDocument()
    expect(screen.queryByRole("region", { name: "Step Editor" })).toBeNull()

    fireEvent.click(tab("Step"))
    const step = within(screen.getByRole("region", { name: "Step Editor" }))
    // folded to start with, its menu in the place of Copy, Paste and Clear
    expect(
      step.getByRole("button", { name: "Expand the step editor" }),
    ).toHaveAttribute("aria-expanded", "false")
    expect(step.queryByRole("button", { name: "Copy" })).toBeNull()
    fireEvent.click(
      step.getByRole("button", {
        name: "Copy, paste, export, rest, skip, insert, clear, delete",
      }),
    )
    expect(screen.getByRole("menu", { name: "Step 1" })).toBeInTheDocument()
  })

  it("goes from tab to tab with the arrow keys, each naming its panel", () => {
    fireEvent.keyDown(tab("Grid"), { key: "ArrowRight" })
    expect(tab("Step")).toHaveAttribute("aria-selected", "true")
    expect(tab("Step")).toHaveFocus()
    expect(screen.getByRole("tabpanel", { name: "Step" })).toBeInTheDocument()
    fireEvent.keyDown(tab("Step"), { key: "End" })
    expect(tab("Setup")).toHaveAttribute("aria-selected", "true")
    fireEvent.keyDown(tab("Setup"), { key: "ArrowRight" })
    expect(tab("Grid")).toHaveAttribute("aria-selected", "true")
  })

  it("folds the top bar's menus into one", () => {
    expect(screen.queryByRole("button", { name: "File" })).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Menu" }))
    const menu = within(screen.getByRole("menu", { name: "Menu" }))
    for (const item of ["New", "Undo", "Import patterns", "Settings"]) {
      expect(menu.getByRole("button", { name: item })).toBeInTheDocument()
    }
    expect(
      menu.getByRole("link", { name: "Third-party notices" }),
    ).toBeInTheDocument()
  })
})

describe("a phone's Step tab", () => {
  beforeEach(() => fireEvent.click(tab("Step")))

  it("opens a voice in two rows of eight, the others pip rows", () => {
    const rows = lane(1).querySelectorAll("[data-phone-row]")
    expect(rows).toHaveLength(2)
    for (const row of rows) {
      expect(row.querySelectorAll("[data-dot-of]")).toHaveLength(8)
    }
    expect(dot(1, 9)).toHaveAttribute("data-size", "big")
    expect(dot(1, 9).textContent).toBe("9")
    expect(lane(1).querySelectorAll("[data-band]").length).toBeGreaterThan(0)
    for (const voice of [2, 3, 4]) {
      expect(size(voice)).toBe("pip")
    }
  })

  it("switches a dot with a tap and opens its voice on it", () => {
    // with no dot selected there is no bar, nor a hint in its place
    expect(bar()).toBeNull()
    const was = patch().voices[1].pattern[2].on
    fireEvent.click(dot(2, 3))
    expect(patch().voices[1].pattern[2].on).toBe(!was)
    expect(size(2)).toBe("big")
    expect(size(1)).toBe("pip")
    expect(dot(2, 3)).toHaveAttribute("data-selected", "true")
    expect(bar()).toHaveTextContent(`Dot 3 · ${instrument}`)

    // in the open voice a tap switches it again, and selects it
    fireEvent.click(dot(2, 3))
    expect(patch().voices[1].pattern[2].on).toBe(was)
    fireEvent.click(dot(2, 5))
    expect(dot(2, 5)).toHaveAttribute("data-selected", "true")
    expect(size(2)).toBe("big")
  })

  it("keeps the keyboard on a pip whose press opens its voice", () => {
    openVoice(1)
    const pip = dot(4, 6)
    pip.focus()
    // Enter and Space press a button, as a click does; the voice drawn
    // open draws the dot again, in its card
    fireEvent.click(pip)
    expect(size(4)).toBe("big")
    expect(dot(4, 6)).not.toBe(pip)
    expect(document.activeElement).toBe(dot(4, 6))

    // and closing it hands the keyboard back to the pip
    fireEvent.keyDown(window, { key: "Escape" })
    expect(size(4)).toBe("pip")
    expect(document.activeElement).toBe(dot(4, 6))
  })

  it("opens a voice on a press held on one of its dots", () => {
    vi.useFakeTimers()
    fireEvent.pointerDown(dot(3, 5), { pointerType: "touch", button: 0 })
    act(() => vi.advanceTimersByTime(LONG_PRESS_MS))
    fireEvent.pointerUp(dot(3, 5), { pointerType: "touch" })
    fireEvent.click(dot(3, 5))
    expect(size(3)).toBe("big")
    expect(dot(3, 5)).toHaveAttribute("data-selected", "true")
    expect(patch().voices[2].pattern[4].on).toBe(true)
  })

  it("ticks as a finger switches a dot, where the device can", () => {
    const vibrate = vi.fn(() => true)
    vi.stubGlobal("navigator", { ...navigator, vibrate })
    fireEvent.pointerDown(dot(1, 2), { pointerType: "touch", button: 0 })
    fireEvent.pointerUp(dot(1, 2), { pointerType: "touch" })
    fireEvent.click(dot(1, 2))
    expect(vibrate).toHaveBeenCalledTimes(1)

    // the mouse has no buzz to it
    fireEvent.pointerDown(dot(1, 3), { pointerType: "mouse", button: 0 })
    fireEvent.click(dot(1, 3))
    expect(vibrate).toHaveBeenCalledTimes(1)
  })

  it("paints the dots a finger is drawn across as the first was switched to", () => {
    const dots = [1, 2, 3, 4].map((number) => dot(1, number))
    // where the finger is, by its x: the dots side by side (jsdom lays
    // nothing out, so has no way to tell)
    Object.defineProperty(document, "elementFromPoint", {
      configurable: true,
      value: (x: number) => dots[x] ?? null,
    })
    onTestFinished(() => {
      delete (document as { elementFromPoint?: unknown }).elementFromPoint
    })
    const on = patch()
      .voices[0].pattern.slice(0, 4)
      .map((each) => each.on)
    fireEvent.pointerDown(dots[0], {
      pointerType: "touch",
      button: 0,
      pointerId: 1,
    })
    for (const x of [0, 1, 2, 3, 2]) {
      fireEvent.pointerMove(dots[0], {
        pointerType: "touch",
        pointerId: 1,
        clientX: x,
      })
    }
    fireEvent.pointerUp(dots[0], { pointerType: "touch", pointerId: 1 })
    // the click a drag can end with is no tap
    fireEvent.click(dots[0])

    expect(
      patch()
        .voices[0].pattern.slice(0, 4)
        .map((each) => each.on),
    ).toEqual([!on[0], !on[0], !on[0], !on[0]])
    expect(dot(1, 1)).toHaveAttribute("data-selected", "true")

    // one edit to undo
    act(() => rootStore.history.undo())
    expect(
      patch()
        .voices[0].pattern.slice(0, 4)
        .map((each) => each.on),
    ).toEqual(on)
  })

  it("opens no voice as a finger paints across its pips", () => {
    const dots = [1, 2, 3].map((number) => dot(3, number))
    Object.defineProperty(document, "elementFromPoint", {
      configurable: true,
      value: (x: number) => dots[x] ?? null,
    })
    onTestFinished(() => {
      delete (document as { elementFromPoint?: unknown }).elementFromPoint
    })
    const on = !patch().voices[2].pattern[0].on
    const touch = { pointerType: "touch", pointerId: 1 }
    fireEvent.pointerDown(dots[0], { ...touch, button: 0 })
    for (const x of [1, 2]) {
      fireEvent.pointerMove(dots[0], { ...touch, clientX: x })
    }
    fireEvent.pointerUp(dots[0], touch)
    fireEvent.click(dots[0])
    expect(
      patch()
        .voices[2].pattern.slice(0, 3)
        .map((each) => each.on),
    ).toEqual([on, on, on])
    expect(size(3)).toBe("pip")
  })

  it("leaves the voice's buttons to their clicks once a finger has painted", () => {
    openVoice(1)
    const dots = [1, 2].map((number) => dot(1, number))
    Object.defineProperty(document, "elementFromPoint", {
      configurable: true,
      value: (x: number) => dots[x] ?? null,
    })
    onTestFinished(() => {
      delete (document as { elementFromPoint?: unknown }).elementFromPoint
    })
    const touch = { pointerType: "touch", pointerId: 1 }
    fireEvent.pointerDown(dots[0], { ...touch, button: 0 })
    fireEvent.pointerMove(dots[0], { ...touch, clientX: 1 })
    // a stroke ends with no click at all
    fireEvent.pointerUp(dots[0], touch)
    const close = lanes().getByRole("button", { name: "Close voice 1" })
    fireEvent.pointerDown(close, { ...touch, pointerId: 2, button: 0 })
    fireEvent.click(close)
    expect(size(1)).toBe("pip")
  })

  it("stops painting once the mouse is let go, wherever it is", () => {
    const dots = [1, 2, 3].map((number) => dot(1, number))
    Object.defineProperty(document, "elementFromPoint", {
      configurable: true,
      value: (x: number) => dots[x] ?? null,
    })
    onTestFinished(() => {
      delete (document as { elementFromPoint?: unknown }).elementFromPoint
    })
    const on = patch().voices[0].pattern[2].on
    const mouse = { pointerType: "mouse", pointerId: 1 }
    fireEvent.pointerDown(dots[0], { ...mouse, button: 0, buttons: 1 })
    fireEvent.pointerMove(dots[0], { ...mouse, buttons: 1, clientX: 1 })
    // let go outside the lanes, then moved back over them
    fireEvent.pointerMove(dots[0], { ...mouse, buttons: 0, clientX: 2 })
    expect(patch().voices[0].pattern[2].on).toBe(on)
  })

  it("opens all of a dot's options in a sheet from the bar", () => {
    fireEvent.click(dot(1, 2))
    fireEvent.click(options(1, 2))
    const opened = within(sheet() as HTMLElement)
    expect(sheet()).toHaveAttribute("aria-modal", "true")

    const strip = dotOptions(1, 2)
    fireEvent.click(strip.getByRole("switch", { name: "Dot 2 on" }))
    pick(strip, "Articulation", "Hold")
    pick(strip, "Ratchet", "3")
    expect(patch().voices[0].pattern[1]).toMatchObject({
      articulation: "hold",
      ratchet: 3,
    })
    // the edits behind the strip's ⋯ are buttons here
    expect(
      strip.queryByRole("button", {
        name: "Copy, paste, shift, swap, insert, reset",
      }),
    ).toBeNull()
    fireEvent.click(strip.getByRole("button", { name: "Shift right" }))
    expect(patch().voices[0].pattern[2].ratchet).toBe(3)
    for (const name of [
      "Copy",
      "Paste",
      "Swap left",
      "Insert before",
      "Reset dot",
    ]) {
      expect(strip.getByRole("button", { name })).toBeInTheDocument()
    }

    fireEvent.click(opened.getByRole("button", { name: "Done" }))
    expect(sheet()).toBeNull()
    expect(options(1, 2)).toHaveFocus()
  })

  it("closes the sheet on the click a press on its backdrop ends with", () => {
    fireEvent.click(dot(1, 2))
    fireEvent.click(options(1, 2))
    const backdrop = (sheet() as HTMLElement).parentElement as HTMLElement
    // still there at the press, so its click isn't left to what is under it
    fireEvent.pointerDown(backdrop)
    expect(sheet()).not.toBeNull()
    fireEvent.click(backdrop)
    expect(sheet()).toBeNull()
  })

  it("keeps the focus in the sheet as Tab goes round", () => {
    fireEvent.click(dot(1, 2))
    fireEvent.click(options(1, 2))
    const opened = within(sheet() as HTMLElement)
    const done = opened.getByRole("button", { name: "Done" })
    const close = opened.getByRole("button", { name: "Close the options" })
    done.focus()
    fireEvent.keyDown(window, { key: "Tab" })
    expect(close).toHaveFocus()
    fireEvent.keyDown(window, { key: "Tab", shiftKey: true })
    expect(done).toHaveFocus()
  })

  it("closes a gear's popover in the sheet on Escape, and not the sheet", () => {
    fireEvent.click(dot(1, 2))
    fireEvent.click(options(1, 2))
    fireEvent.click(
      within(sheet() as HTMLElement).getByRole("button", {
        name: /Modulation settings: .*Ratchet/,
      }),
    )
    expect(screen.getAllByRole("dialog")).toHaveLength(2)
    fireEvent.keyDown(window, { key: "Escape" })
    expect(screen.getAllByRole("dialog")).toHaveLength(1)
    expect(sheet()).toHaveAttribute("data-dot-sheet")
  })

  it("closes the sheet on Escape, leaving the voice open", () => {
    fireEvent.click(dot(1, 2))
    fireEvent.click(options(1, 2))
    fireEvent.keyDown(window, { key: "Escape" })
    expect(sheet()).toBeNull()
    expect(size(1)).toBe("big")
  })
})
