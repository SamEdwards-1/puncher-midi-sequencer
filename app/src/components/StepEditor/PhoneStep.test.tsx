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
import { choose } from "../../test/combobox"
import { dotOptions, pick } from "../../test/dotOptions"
import { ManualTicker } from "../../test/fakes"
import { voiceHead } from "../../test/names"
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
    fireEvent.click(lanes().getByRole("button", { name: voiceHead(voice) }))
  }
}
const instrument = GM_PROGRAMS[createDefaultPatch().voices[1].program]

beforeEach(renderApp)

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe("a phone", () => {
  it("gives the step a tab of its own, after the grid's, and the voices none", () => {
    const panes = within(
      screen.getByRole("tablist", { name: "Settings panes" }),
    )
    // a voice's settings are in a sheet from its card
    expect(panes.getAllByRole("tab").map((each) => each.textContent)).toEqual([
      "Grid",
      "Step",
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
    fireEvent.keyDown(tab("Step"), { key: "ArrowRight" })
    expect(tab("Grid")).toHaveAttribute("aria-selected", "true")
    fireEvent.keyDown(tab("Grid"), { key: "End" })
    expect(tab("Step")).toHaveAttribute("aria-selected", "true")
    fireEvent.keyDown(tab("Step"), { key: "Home" })
    expect(tab("Grid")).toHaveAttribute("aria-selected", "true")
  })

  it("folds the top bar's menus into one", () => {
    expect(screen.queryByRole("button", { name: "File" })).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Menu" }))
    const menu = within(screen.getByRole("menu", { name: "Menu" }))
    for (const item of ["New", "Undo", "Import patterns", "Settings"]) {
      expect(menu.getByRole("menuitem", { name: item })).toBeInTheDocument()
    }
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

  it("opens a voice on a tap of its dot, and switches dots once open", () => {
    // with no dot selected there is no bar, nor a hint in its place
    expect(bar()).toBeNull()
    const was = patch().voices[1].pattern[2].on
    // a closed voice's dot only opens it
    fireEvent.click(dot(2, 3))
    expect(patch().voices[1].pattern[2].on).toBe(was)
    expect(size(2)).toBe("big")
    expect(size(1)).toBe("pip")
    expect(dot(2, 3)).toHaveAttribute("data-selected", "true")
    expect(bar()).toHaveTextContent(`Dot 3 · ${instrument}`)

    // in the open voice a tap switches it, and selects it
    fireEvent.click(dot(2, 3))
    expect(patch().voices[1].pattern[2].on).toBe(!was)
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
    openVoice(1)
    // a first click only selects the dot; the next one switches it
    fireEvent.click(dot(1, 2))
    fireEvent.pointerDown(dot(1, 2), { pointerType: "touch", button: 0 })
    fireEvent.pointerUp(dot(1, 2), { pointerType: "touch" })
    fireEvent.click(dot(1, 2))
    expect(vibrate).toHaveBeenCalledTimes(1)

    // the mouse has no buzz to it
    fireEvent.click(dot(1, 3))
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
    pick(strip, "Ratchet", "Played 3 times")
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
    expect(sheet()).toHaveAttribute("data-sheet", "dot")
  })

  it("closes the sheet on Escape, leaving the voice open", () => {
    fireEvent.click(dot(1, 2))
    fireEvent.click(options(1, 2))
    fireEvent.keyDown(window, { key: "Escape" })
    expect(sheet()).toBeNull()
    expect(size(1)).toBe("big")
  })
})

describe("a phone's voice sheet", () => {
  beforeEach(() => {
    fireEvent.click(tab("Step"))
    openVoice(1)
  })

  const head = () =>
    within(lane(1).querySelector("[data-lane-head]") as HTMLElement)
  const settingsButton = () =>
    head().getByRole("button", { name: "Voice 1 settings" })
  const voiceSheet = () =>
    screen.queryByRole("dialog", { name: "Voice 1 settings" })
  const openSheet = () => {
    fireEvent.click(settingsButton())
    return within(voiceSheet() as HTMLElement)
  }
  const voiceInstrument = GM_PROGRAMS[createDefaultPatch().voices[0].program]

  it("opens from a button in the card's head, before mute and solo", () => {
    expect(
      head()
        .getAllByRole("button")
        .map((each) => each.getAttribute("aria-label")),
    ).toEqual([
      `1 ${voiceInstrument}, select voice`,
      "Voice 1 · Presets",
      "Voice 1 settings",
      "Enable Voice 1",
      // Mute is the voice's Enable, which a CC can drive
      "Modulation settings: Voice 1 · Enable",
      "Solo Voice 1",
      "Close voice 1",
    ])
    // the summary stays in the card, at a glance
    const summary = lane(1).querySelector("[data-summary]")
    expect(summary).toHaveTextContent("16 dots")
    expect(settingsButton()).toHaveAttribute("aria-haspopup", "dialog")
    expect(settingsButton()).toHaveAttribute("aria-expanded", "false")

    const opened = openSheet()
    expect(voiceSheet()).toHaveAttribute("aria-modal", "true")
    expect(settingsButton()).toHaveAttribute("aria-expanded", "true")
    expect(opened.getByText(`Voice 1 · ${voiceInstrument}`)).toBeVisible()
    expect(
      opened.getByText(summary?.textContent ?? "", { selector: "small" }),
    ).toBeInTheDocument()
  })

  it("holds every one of the voice's settings, a CC's gear on each it can drive", () => {
    const opened = openSheet()
    for (const label of [
      "Pace",
      "Pattern",
      "Rule",
      "Gate",
      "Transpose",
      "Scale fit",
      "Velocity",
      "Instrument",
      "Channel",
    ]) {
      expect(opened.getByLabelText(label)).toBeInTheDocument()
    }
    for (const name of [
      "Use this instrument on every voice",
      "Mute the built-in synth",
    ]) {
      expect(opened.getByRole("button", { name })).toBeInTheDocument()
    }
    // the gate's value beside its slider, not in its name
    expect(opened.getByText("50%")).toBeInTheDocument()
    expect(
      opened
        .getAllByRole("button", { name: /^Modulation settings: / })
        .map((gear) => gear.getAttribute("aria-label")),
    ).toEqual(
      [
        "Pace",
        "Pattern",
        "Rule",
        "Gate",
        "Transpose",
        "Transpose fit",
        "Instrument",
        "Channel",
      ].map((setting) => `Modulation settings: Voice 1 · ${setting}`),
    )
    // the close button a bare glyph
    expect(
      opened.getByRole("button", { name: "Close the settings" }),
    ).toHaveAttribute("data-bare", "true")
  })

  it("edits the voice, its head following", () => {
    const opened = openSheet()
    choose(opened.getByLabelText("Pace"), "16th")
    fireEvent.click(opened.getByRole("button", { name: "Pattern down" }))
    choose(opened.getByLabelText("Rule"), "Rise")
    fireEvent.change(opened.getByLabelText("Gate"), {
      target: { value: "80" },
    })
    fireEvent.click(opened.getByRole("button", { name: "Transpose up" }))
    choose(opened.getByLabelText("Scale fit"), "Down")
    fireEvent.click(opened.getByRole("button", { name: "Velocity up" }))
    // stepping up passes over the channels the other voices are on
    fireEvent.click(opened.getByRole("button", { name: "Channel up" }))
    expect(patch().voices[0]).toMatchObject({
      pace: "16th",
      patternLength: 15,
      rule: "rise",
      gate: 0.8,
      transposeAmt: 1,
      transposeFit: "down",
      channel: 5,
    })
    expect(patch().voices[0].velocity).toBe(
      createDefaultPatch().voices[0].velocity + 1,
    )
    expect(opened.getByText("80%")).toBeInTheDocument()
    // the summary, in the sheet and the card
    expect(
      (voiceSheet() as HTMLElement).querySelector("small"),
    ).toHaveTextContent("15 dots")
    expect(lane(1).querySelector("[data-summary]")).toHaveTextContent("15 dots")
    // the dots past the pattern's new end fade, as edited anywhere
    expect(dot(1, 16)).toHaveAttribute("data-beyond", "true")
  })

  it("closes on Done, giving its button the focus back", () => {
    const opened = openSheet()
    fireEvent.click(opened.getByRole("button", { name: "Done" }))
    expect(voiceSheet()).toBeNull()
    expect(settingsButton()).toHaveFocus()
    expect(settingsButton()).toHaveAttribute("aria-expanded", "false")
  })

  it("closes on its close button, and on Escape, leaving the voice open", () => {
    let opened = openSheet()
    fireEvent.click(opened.getByRole("button", { name: "Close the settings" }))
    expect(voiceSheet()).toBeNull()

    opened = openSheet()
    // a list open in it closes first
    fireEvent.keyDown(opened.getByLabelText("Rule"), { key: "ArrowDown" })
    expect(screen.getByRole("listbox")).toBeInTheDocument()
    fireEvent.keyDown(opened.getByLabelText("Rule"), { key: "Escape" })
    expect(screen.queryByRole("listbox")).toBeNull()
    expect(voiceSheet()).not.toBeNull()
    fireEvent.keyDown(window, { key: "Escape" })
    expect(voiceSheet()).toBeNull()
    expect(size(1)).toBe("big")
  })

  it("leaves the dot's options to the bar's sheet", () => {
    fireEvent.click(dot(1, 2))
    fireEvent.click(options(1, 2))
    expect(sheet()).toHaveAttribute("data-sheet", "dot")
    expect(voiceSheet()).toBeNull()
    fireEvent.click(
      within(sheet() as HTMLElement).getByRole("button", { name: "Done" }),
    )
    openSheet()
    expect(screen.getAllByRole("dialog")).toEqual([voiceSheet()])
    expect(
      within(voiceSheet() as HTMLElement).queryByRole("switch", {
        name: "Dot 2 on",
      }),
    ).toBeNull()
  })
})

describe("a phone's Presets sheet", () => {
  beforeEach(() => {
    fireEvent.click(tab("Step"))
    openVoice(1)
  })

  const head = () =>
    within(lane(1).querySelector("[data-lane-head]") as HTMLElement)
  const wand = () => head().getByRole("button", { name: "Voice 1 · Presets" })
  const presetsSheet = () =>
    screen.queryByRole("dialog", { name: "Voice 1 · Presets" })
  const listSheet = () => screen.queryByRole("dialog", { name: "Preset" })
  const openSheet = () => {
    fireEvent.click(wand())
    return within(presetsSheet() as HTMLElement)
  }
  const field = () =>
    within(presetsSheet() as HTMLElement).getByRole("button", {
      name: /^Preset /,
    })
  const shape = () =>
    patch()
      .voices[0].pattern.slice(0, patch().voices[0].patternLength)
      .map((each) => (each.on ? "x" : "."))
      .join("")
  const undo = () => act(() => rootStore.history.undo())

  it("opens from the wand beside the settings button, as a modal sheet", () => {
    expect(wand()).toHaveAttribute("aria-haspopup", "dialog")
    expect(wand()).toHaveAttribute("aria-expanded", "false")
    const opened = openSheet()
    expect(presetsSheet()).toHaveAttribute("aria-modal", "true")
    expect(presetsSheet()).toHaveAttribute("data-sheet", "presets")
    expect(wand()).toHaveAttribute("aria-expanded", "true")
    // the rows in order: Preset, Hits, Length, Rotate, Pace, then Edit
    const order = [
      field(),
      opened.getByRole("spinbutton", { name: "Hits" }),
      opened.getByRole("spinbutton", { name: "Length" }),
      opened.getByRole("spinbutton", { name: "Rotate" }),
      opened.getByLabelText("Pace"),
      opened.getByRole("group", { name: "Edit" }),
    ]
    for (let index = 1; index < order.length; index++) {
      expect(
        order[index - 1].compareDocumentPosition(order[index]) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy()
    }
    expect(
      within(opened.getByRole("group", { name: "Edit" }))
        .getAllByRole("button")
        .map((each) => each.textContent),
    ).toEqual([
      "Reverse",
      "Invert",
      "Mirror",
      "Double",
      "Halve",
      "Random",
      "Clear",
      "Fill",
    ])
  })

  it("redraws the dots from its steppers and edits, staying open, each one undo", () => {
    const opened = openSheet()
    const before = shape()
    fireEvent.click(opened.getByRole("button", { name: "Length down" }))
    expect(patch().voices[0].patternLength).toBe(15)
    fireEvent.click(opened.getByRole("button", { name: "Clear" }))
    expect(shape()).toBe(".".repeat(15))
    expect(presetsSheet()).not.toBeNull()
    undo()
    undo()
    expect(shape()).toBe(before)
  })

  it("chooses a preset from the list's own sheet, which closes on it", () => {
    openSheet()
    expect(field()).toHaveAttribute("aria-haspopup", "dialog")
    fireEvent.click(field())
    expect(field()).toHaveAttribute("aria-expanded", "true")
    const list = within(listSheet() as HTMLElement)
    // grouped as on the desktop
    const listbox = list.getByRole("listbox", { name: "Preset" })
    expect(
      [...listbox.querySelectorAll("[data-preset-section]")].map((each) =>
        each.getAttribute("data-preset-section"),
      ),
    ).toEqual(["percussion", "melody"])
    expect(list.getByRole("group", { name: "Percussion Drums" })).toBeVisible()

    fireEvent.click(list.getByRole("option", { name: /^Bossa nova/ }))
    expect(shape()).toBe("x..x..x...x..x..")
    expect(listSheet()).toBeNull()
    // the Presets sheet stays, naming the rhythm, its field focused again
    expect(presetsSheet()).not.toBeNull()
    expect(field()).toHaveAccessibleName(/^Preset Bossa nova/)
    expect(field()).toHaveFocus()
    expect(
      presetsSheet()?.querySelector("[data-presets-foot]"),
    ).toHaveTextContent(/Bossa nova/)
  })

  it("saves the dots as a preset, listed under Custom with a gear and a delete button of its own", () => {
    const opened = openSheet()
    fireEvent.click(
      opened.getByRole("button", { name: "Save current pattern as preset" }),
    )
    const name = opened.getByRole("textbox", { name: "Preset name" })
    fireEvent.change(name, { target: { value: "Mine" } })
    fireEvent.submit(name)
    // Escape in the name would have left the sheet open: it is still there
    expect(presetsSheet()).not.toBeNull()
    fireEvent.click(field())
    const list = within(listSheet() as HTMLElement)
    expect(list.getByRole("group", { name: "Melody Custom" })).toBeVisible()
    // checked, the dots being it, with Preset's gear on its row
    expect(list.getByRole("option", { name: /^Mine/ })).toHaveAttribute(
      "aria-selected",
      "true",
    )
    expect(
      list
        .getByRole("button", { name: "Modulation settings: Voice 1 · Preset" })
        .closest("[data-preset-actions-of]"),
    ).toHaveAttribute("data-preset-actions-of", "custom-1")
    fireEvent.click(list.getByRole("button", { name: "Delete preset Mine" }))
    expect(patch().customPresets).toBeUndefined()
    expect(list.queryByRole("option", { name: /^Mine/ })).toBeNull()
  })

  it("closes the list first on Escape, then the sheet, the wand focused", () => {
    openSheet()
    fireEvent.click(field())
    expect(listSheet()).not.toBeNull()
    fireEvent.keyDown(window, { key: "Escape" })
    expect(listSheet()).toBeNull()
    expect(presetsSheet()).not.toBeNull()
    fireEvent.keyDown(window, { key: "Escape" })
    expect(presetsSheet()).toBeNull()
    expect(wand()).toHaveFocus()
    expect(size(1)).toBe("big")
  })

  it("keeps Tab in the list's sheet while it is over the Presets sheet", () => {
    openSheet()
    fireEvent.click(field())
    const top = listSheet() as HTMLElement
    const close = within(top).getByRole("button", { name: "Close the list" })
    const done = within(top).getByRole("button", { name: "Done" })
    act(() => done.focus())
    fireEvent.keyDown(window, { key: "Tab" })
    expect(close).toHaveFocus()
    fireEvent.keyDown(window, { key: "Tab", shiftKey: true })
    expect(done).toHaveFocus()
  })

  it("closes on its close button, giving the wand the focus", () => {
    const opened = openSheet()
    fireEvent.click(opened.getByRole("button", { name: "Close the presets" }))
    expect(presetsSheet()).toBeNull()
    expect(wand()).toHaveFocus()
  })
})
