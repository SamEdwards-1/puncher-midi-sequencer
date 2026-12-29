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
import { voiceHead } from "../../test/names"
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
const settings = (voice: number) =>
  lanes().queryByRole("group", { name: `Voice ${voice} settings` })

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
    // its settings over its dots, the dot's options under them
    expect(settings(1)).toBeInTheDocument()
    expect(strip(1, 3)).toBeInTheDocument()
    for (const voice of [2, 3, 4]) {
      expect(isOpen(voice)).toBe("false")
      expect(dot(voice, 3)).toHaveAttribute("data-size", "pip")
    }
  })

  it("opens a closed voice on a click of a dot, and switches only a selected dot", () => {
    // a closed voice's dot only opens it
    fireEvent.click(dot(1, 2))
    expect(patch().voices[0].pattern[1].on).toBe(true)
    expect(isOpen(1)).toBe("true")
    expect(selected(1)).toEqual([2])
    expect(strip(1, 2)).toBeInTheDocument()

    // in the voice open, a first click only selects another dot
    const was = patch().voices[0].pattern[4].on
    fireEvent.click(dot(1, 5))
    expect(patch().voices[0].pattern[4].on).toBe(was)
    expect(selected(1)).toEqual([5])
    expect(strip(1, 5)).toBeInTheDocument()
    // and a click on the selected dot switches it
    fireEvent.click(dot(1, 5))
    expect(patch().voices[0].pattern[4].on).toBe(!was)

    // and in another voice, opens that one too
    fireEvent.click(dot(3, 2))
    expect(isOpen(1)).toBe("true")
    expect(isOpen(3)).toBe("true")
    expect(selected(3)).toEqual([2])
  })

  it("says whether a dot is on, as a click switches it", () => {
    // closed, the dot opens the voice rather than switching, so it says on
    // or off in its description, not as a pressed state
    expect(dot(1, 2)).not.toHaveAttribute("aria-pressed")
    expect(dot(1, 2)).toHaveAccessibleDescription("On. Opens the voice.")
    // the first click opens the voice, the second switches the dot
    fireEvent.click(dot(1, 2))
    expect(dot(1, 2)).toHaveAttribute("aria-pressed", "true")
    fireEvent.click(dot(1, 2))
    expect(dot(1, 2)).toHaveAttribute("aria-pressed", "false")
  })

  it("keeps a double-click's second click off what opening moved under it", () => {
    const on = patch().voices[2].pattern[1].on
    fireEvent.click(dot(3, 2), { detail: 1 })
    expect(isOpen(3)).toBe("true")
    // opening it, the click leaves the dot as it was
    expect(patch().voices[2].pattern[1].on).toBe(on)
    // the card now under the mouse: its switch for the dot
    const strip3 = within(strip(3, 2) as HTMLElement)
    const toggle = strip3.getByRole("switch")
    fireEvent.mouseDown(toggle, { detail: 2 })
    fireEvent.click(toggle, { detail: 2 })
    expect(patch().voices[2].pattern[1].on).toBe(on)

    // the dot itself takes it, as a click in the open voice
    fireEvent.click(dot(3, 2), { detail: 1 })
    fireEvent.click(dot(3, 2), { detail: 2 })
    expect(patch().voices[2].pattern[1].on).toBe(on)
    // and a click of its own on the switch is the switch's
    fireEvent.click(toggle, { detail: 1 })
    expect(patch().voices[2].pattern[1].on).toBe(!on)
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

    // the voice before stays open alongside, on the dot it had
    fireEvent.contextMenu(dot(3, 2))
    expect(isOpen(1)).toBe("true")
    expect(isOpen(3)).toBe("true")
    expect(selected(1)).toEqual([7])
    expect(selected(3)).toEqual([2])
  })

  it("opens from the voice's header, on the dot it last had", () => {
    fireEvent.click(lanes().getByRole("button", { name: voiceHead(2) }))
    expect(isOpen(2)).toBe("true")
    expect(selected(2)).toEqual([1])

    fireEvent.contextMenu(dot(2, 6))
    fireEvent.click(lanes().getByRole("button", { name: voiceHead(1) }))
    fireEvent.click(lanes().getByRole("button", { name: "Close voice 2" }))
    expect(isOpen(2)).toBe("false")
    fireEvent.click(lanes().getByRole("button", { name: voiceHead(2) }))
    expect(selected(2)).toEqual([6])
  })

  it("opens on a click anywhere on its lane but mute and solo", () => {
    fireEvent.click(
      within(lane(2)).getByRole("button", { name: "Mute Voice 2" }),
    )
    fireEvent.click(
      within(lane(2)).getByRole("button", { name: "Solo Voice 2" }),
    )
    expect(isOpen(2)).toBe("false")
    fireEvent.click(lane(2))
    expect(isOpen(2)).toBe("true")
    expect(selected(2)).toEqual([1])
    // open, a click on the card is no click to close it
    fireEvent.click(
      lane(2).querySelector("[data-voice-options]") as HTMLElement,
    )
    expect(isOpen(2)).toBe("true")
  })

  it("keeps the others open as another opens, however far it is scrolled", () => {
    fireEvent.contextMenu(dot(1, 3))
    fireEvent.contextMenu(dot(2, 1))
    fireEvent.contextMenu(dot(3, 2))
    fireEvent.contextMenu(dot(4, 4))
    expect([isOpen(1), isOpen(2), isOpen(3), isOpen(4)]).toEqual([
      "true",
      "true",
      "true",
      "true",
    ])
    // each its own dot's options
    expect(strip(1, 3)).toBeInTheDocument()
    expect(strip(3, 2)).toBeInTheDocument()
    // a dot of a voice kept open is selected by a click, then switched by
    // the next, as the open voice's are
    const on = patch().voices[0].pattern[4].on
    fireEvent.click(dot(1, 5))
    expect(patch().voices[0].pattern[4].on).toBe(on)
    fireEvent.click(dot(1, 5))
    expect(patch().voices[0].pattern[4].on).toBe(!on)

    // they stay open until each is closed
    fireEvent.click(
      within(lane(3)).getByRole("button", { name: "Close voice 3" }),
    )
    expect([isOpen(1), isOpen(2), isOpen(3), isOpen(4)]).toEqual([
      "true",
      "true",
      "false",
      "true",
    ])
  })

  it("closes again from its header, as its expanded state says", () => {
    const header = lanes().getByRole("button", { name: voiceHead(3) })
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
    expect(settings(2)).toBeNull()
    expect(document.activeElement).toBe(dot(2, 3))
  })

  it("closes on Escape, but not while a field is typed in", () => {
    fireEvent.contextMenu(dot(1, 1))
    const field = dotOptions(1, 1).getByRole("spinbutton", { name: "Velocity" })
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
        name: /Copy, paste, shift, swap, insert, reset|More dot options and edits/,
      }),
    )
    const menu =
      screen.queryByRole("menu") ??
      screen.getByRole("dialog", { name: "More dot options and edits" })
    fireEvent.keyDown(menu, {
      key: "Escape",
    })
    expect(screen.queryByRole("menu")).toBeNull()
    expect(
      screen.queryByRole("dialog", { name: "More dot options and edits" }),
    ).toBeNull()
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

describe("laid out against the roll", () => {
  const expand = (voice: number) =>
    fireEvent.click(
      within(lane(voice)).getByRole("button", {
        name: `Line voice ${voice} up with the roll`,
      }),
    )
  const laidOut = () =>
    screen
      .getByRole("region", { name: "Patterns" })
      .hasAttribute("data-laid-out")

  it("closes the voices kept open as one expands, that one staying open", () => {
    fireEvent.contextMenu(dot(1, 3))
    fireEvent.contextMenu(dot(2, 1))
    fireEvent.contextMenu(dot(3, 2))
    // voice 3 open, 1 and 2 kept open beside it: expanding 2 keeps only 2
    expand(2)
    expect(laidOut()).toBe(true)
    expect([isOpen(1), isOpen(2), isOpen(3)]).toEqual([
      "false",
      "true",
      "false",
    ])
    expect(strip(2, 1)).toBeInTheDocument()
  })

  it("repeats a pattern shorter than the step, each pass at its own time", () => {
    // a bar-long step of quarter-note dots round a pattern of three
    const shorter = createDefaultPatch()
    shorter.pace = "1bar"
    shorter.voices[0] = { ...shorter.voices[0], pace: "4th", patternLength: 3 }
    act(() => {
      rootStore.sequencerStore.patch = shorter
    })
    fireEvent.contextMenu(dot(1, 1))
    expand(1)
    const passes = within(lane(1)).getAllByRole("button", {
      name: /^Voice 1 Dot \d+, at /,
    })
    expect(passes.map((each) => each.getAttribute("aria-label"))).toEqual([
      "Voice 1 Dot 1, at 1",
      "Voice 1 Dot 2, at 1.2",
      "Voice 1 Dot 3, at 1.3",
      "Voice 1 Dot 1, at 1.4",
    ])
    // One Tab stop per lane, on its selected dot's first pass; arrows reach
    // the other dots. A seam marks where the second pass begins.
    expect(passes.map((each) => each.tabIndex)).toEqual([0, -1, -1, -1])
    expect(lane(1).querySelectorAll("[data-timeline-seam]")).toHaveLength(1)
  })

  it("says where each dot falls in a ruler under them, not by its number", () => {
    // a bar-long step of quarter-note dots round a pattern of three
    const shorter = createDefaultPatch()
    shorter.pace = "1bar"
    shorter.voices[0] = { ...shorter.voices[0], pace: "4th", patternLength: 3 }
    act(() => {
      rootStore.sequencerStore.patch = shorter
    })
    fireEvent.contextMenu(dot(1, 1))
    expand(1)
    const ruler = lane(1).querySelector("[data-timeline-ruler]")
    expect(ruler?.textContent).toBe("11.21.31.4")
  })

  it("goes back to the columns on Escape before closing, and as it closes", () => {
    fireEvent.contextMenu(dot(1, 1))
    expand(1)
    fireEvent.keyDown(window, { key: "Escape" })
    expect([laidOut(), isOpen(1)]).toEqual([false, "true"])

    expand(1)
    fireEvent.click(
      within(lane(1)).getByRole("button", { name: "Close voice 1" }),
    )
    expect([laidOut(), isOpen(1)]).toEqual([false, "false"])
    // opened again, in its columns
    fireEvent.contextMenu(dot(1, 1))
    expect(laidOut()).toBe(false)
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

  it("moves only the focus along a pip row, opening nothing", () => {
    fireEvent.contextMenu(dot(1, 2))
    fireEvent.keyDown(dot(2, 2), { key: "ArrowRight" })
    expect(isOpen(2)).toBe("false")
    expect(selected(1)).toEqual([2])
    expect(document.activeElement).toBe(dot(2, 3))
  })

  it("makes each lane one Tab stop, not sixteen", () => {
    const stops = (voice: number) =>
      Array.from(
        lane(voice).querySelectorAll<HTMLElement>("[data-dot-of]"),
      ).filter((button) => button.tabIndex === 0)
    expect(stops(2)).toEqual([dot(2, 1)])
    fireEvent.contextMenu(dot(1, 5))
    expect(stops(1)).toEqual([dot(1, 5)])
  })
})

describe("a dot's state, said", () => {
  it("claims no toggle state on a closed voice, whose dot opens it", () => {
    const pip = dot(2, 1)
    expect(pip).not.toHaveAttribute("aria-pressed")
    expect(pip).toHaveAccessibleDescription(
      patch().voices[1].pattern[0].on
        ? "On. Opens the voice."
        : "Off. Opens the voice.",
    )
  })

  it("is a toggle in the open voice, its options' dot the current one", () => {
    fireEvent.contextMenu(dot(1, 3))
    expect(dot(1, 3)).toHaveAttribute("aria-pressed")
    expect(dot(1, 3)).toHaveAttribute("aria-current", "true")
    expect(dot(1, 4)).not.toHaveAttribute("aria-current")
  })

  it("says a dot is past the pattern's end, as it is drawn faint", () => {
    act(() => {
      rootStore.sequencerStore.patch = {
        ...patch(),
        voices: patch().voices.map((voice, index) =>
          index === 1 ? { ...voice, patternLength: 12 } : voice,
        ),
      }
    })
    expect(dot(2, 13)).toHaveAccessibleDescription(
      /Opens the voice\. Past the pattern's end\.$/,
    )
    expect(dot(2, 12)).not.toHaveAccessibleDescription(/Past/)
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
    pick(options, "Accent", "Louder")
    pick(options, "Ratchet", "Played 4 times")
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
    pick(options, "Ratchet", "Played 2 times")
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
    pick(options, "Ratchet", "Played 2 times")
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
          : this.matches("[data-dot-edits], [data-fold='edits']")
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

describe("the options of dots selected together (#310)", () => {
  // voice 1 open on dot 1, then shift-clicked through dot 4
  const selectFour = () => {
    fireEvent.contextMenu(dot(1, 1))
    fireEvent.pointerDown(dot(1, 4), { shiftKey: true })
    fireEvent.click(dot(1, 4), { shiftKey: true })
    return within(
      screen.getByRole("group", { name: "Voice 1, 4 selected dots" }),
    )
  }
  const firstFive = () => patch().voices[0].pattern.slice(0, 5)
  const undo = () => act(() => rootStore.history.undo())

  it("sets every option on every dot selected, each one undo, and not the dot after them", () => {
    const options = selectFour()
    expect(options.getByText("4 dots · of 16")).toBeInTheDocument()
    fireEvent.click(options.getByRole("switch", { name: "Selected dots on" }))
    pick(options, "Articulation", "Tie")
    pick(options, "Accent", "Louder")
    pick(options, "Ratchet", "Played 3 times")
    choose(options.getByLabelText("Probability"), "50%")
    choose(options.getByLabelText("Condition"), "1x")
    const set = {
      on: false,
      articulation: "tie",
      accent: "+",
      velocityOffset: 0,
      ratchet: 3,
      probability: 50,
      condition: "1x",
    }
    expect(firstFive().slice(0, 4)).toEqual(Array(4).fill(set))
    expect(firstFive()[4]).toMatchObject({ on: true, ratchet: 1 })
    // the condition, undone, from all four at once
    undo()
    expect(firstFive().map((each) => each.condition)).toEqual(
      Array(5).fill("always"),
    )
    expect(firstFive().map((each) => each.probability)).toEqual([
      50, 50, 50, 50, 100,
    ])
  })

  it("shows a mix as nothing lit, an empty field, Mixed by the switch, and the velocities' range", () => {
    act(() => {
      const base = patch()
      rootStore.sequencerStore.patch = {
        ...base,
        voices: base.voices.map((voice, index) =>
          index !== 0
            ? voice
            : {
                ...voice,
                pattern: voice.pattern.map((each, at) =>
                  at === 1
                    ? {
                        ...each,
                        on: false,
                        ratchet: 2,
                        probability: 50,
                        velocityOffset: 10,
                      }
                    : each,
                ),
              },
        ),
      }
    })
    const options = selectFour()
    const pressed = (bar: string) =>
      within(options.getByRole("group", { name: bar }))
        .getAllByRole("button")
        .filter((each) => each.getAttribute("aria-pressed") === "true")
    expect(pressed("Ratchet")).toEqual([])
    expect(pressed("Articulation")).toHaveLength(1)
    const probability = options.getByLabelText("Probability")
    expect(probability).toHaveValue("")
    expect(probability).toHaveAttribute("placeholder", "Mixed")
    const on = options.getByRole("switch", { name: "Selected dots on (Mixed)" })
    expect(on).not.toBeChecked()

    // the velocities 10 apart, moved together, one step each
    const voiceVelocity = patch().voices[0].velocity
    const velocity = options.getByRole("spinbutton", { name: "Velocity" })
    expect(velocity).toHaveAttribute(
      "aria-valuetext",
      `${voiceVelocity}–${voiceVelocity + 10}`,
    )
    fireEvent.click(options.getByRole("button", { name: "Velocity up" }))
    expect(firstFive().map((each) => each.velocityOffset)).toEqual([
      1, 11, 1, 1, 0,
    ])
    // switched on, all four are
    fireEvent.click(on)
    expect(firstFive().map((each) => each.on)).toEqual(Array(5).fill(true))
  })

  it("has no gear, as a CC drives one dot, and leaves the moves and copy to one dot", () => {
    const options = selectFour()
    expect(
      options.queryAllByRole("button", { name: /^Modulation settings: / }),
    ).toEqual([])
    expect(options.getByRole("button", { name: "Copy" })).toBeDisabled()
    expect(options.getByRole("button", { name: "Shift right" })).toBeDisabled()
  })
})

// Every control 100 px wide in the fold tests, a joined group as wide as
// what it holds
const partsWide = (element: HTMLElement) =>
  element.matches("[data-fold-group]")
    ? 100 * (1 + element.querySelectorAll(":scope > [data-fold]").length)
    : 100

describe("the voice's settings", () => {
  const open = (voice: number) => {
    fireEvent.contextMenu(dot(voice, 1))
    return within(settings(voice) as HTMLElement)
  }
  // #572: the voice's MIDI out port, the setting of Settings → MIDI
  it("choose a voice's MIDI out port, between the instrument and the channel", () => {
    const voice = open(1)
    const names = [
      ...(settings(1) as HTMLElement).querySelectorAll(
        "[aria-label='Instrument'], [data-voice-port], [aria-label='Channel']",
      ),
    ].map((each) => each.getAttribute("aria-label"))
    expect(names).toEqual(["Instrument", "MIDI out port", "Channel"])
    const button = voice.getByRole("button", { name: "MIDI out port" })
    expect(button).toHaveAttribute("title", "MIDI out port")
    fireEvent.click(button)
    const select = within(
      screen.getByRole("dialog", { name: "MIDI out port" }),
    ).getByRole("combobox", { name: "MIDI out port" })
    fireEvent.change(select, { target: { value: "Built-in synth" } })
    // the store Settings → MIDI's Voice outputs reads and saves
    expect(rootStore.midiDeviceStore.outputNames.voices[0]).toBe(
      "Built-in synth",
    )
    expect(button).toHaveAccessibleDescription("Built-in synth")
    expect(button).toHaveAttribute("title", "Built-in synth")
    // and the other way: a choice made in Settings lights the button
    act(() => rootStore.midiDeviceStore.setVoiceOutput(0, null))
    expect(button).toHaveAttribute("title", "MIDI out port")
  })

  it("sit over the dots, the pattern's length first", () => {
    const voice = open(1)
    for (const label of [
      "Pace",
      "Rule",
      "Gate",
      "Transpose",
      "Scale fit",
      "Velocity",
      "Instrument",
      "Channel",
    ]) {
      expect(voice.getByLabelText(label)).toBeInTheDocument()
    }
    // the gate's value in its name
    expect(voice.getByText(/^Gate/).textContent).toBe("Gate · 50%")
    // the pattern's length the strip's first control
    expect(voice.getAllByRole("spinbutton")[0]).toHaveAccessibleName("Pattern")
    expect(voice.getByRole("spinbutton", { name: "Pattern" })).toHaveValue("16")
    // the summary's values are controls now
    expect(lane(1).querySelector("[data-summary]")).toBeNull()
    // the name, mute and solo at the card's head
    expect(
      within(lane(1)).getByRole("button", { name: "Mute Voice 1" }),
    ).toBeInTheDocument()
  })

  it("edits the open voice, and only it", () => {
    const voice = open(2)
    choose(voice.getByLabelText("Pace"), "16th")
    choose(voice.getByLabelText("Rule"), "Rise")
    fireEvent.change(voice.getByLabelText("Gate"), {
      target: { value: "80" },
    })
    fireEvent.click(voice.getByRole("button", { name: "Transpose up" }))
    choose(voice.getByLabelText("Scale fit"), "Down")
    fireEvent.click(voice.getByRole("button", { name: "Velocity up" }))
    // stepping up passes over the channels the other voices are on
    fireEvent.click(voice.getByRole("button", { name: "Channel up" }))
    fireEvent.click(voice.getByRole("button", { name: "Pattern down" }))
    expect(patch().voices[1]).toMatchObject({
      pace: "16th",
      rule: "rise",
      gate: 0.8,
      transposeAmt: 1,
      transposeFit: "down",
      velocity: 65,
      channel: 5,
      patternLength: 15,
    })
    expect(voice.getByText(/^Gate/).textContent).toBe("Gate · 80%")
    expect(patch().voices[0]).toMatchObject({ pace: "8th", rule: "nth" })
  })

  it("has a gear on each setting a CC can drive, and none on the velocity", () => {
    const gears = open(1)
      .getAllByRole("button", { name: /^Modulation settings: / })
      .map((gear) => gear.getAttribute("aria-label"))
    expect(gears).toEqual(
      [
        "Enable",
        "Pattern",
        "Pace",
        "Rule",
        "Gate",
        "Transpose",
        "Transpose fit",
        "Instrument",
        "Channel",
      ].map((setting) => `Modulation settings: Voice 1 · ${setting}`),
    )
  })

  it("links the instruments, unlinked to start with, and gives each its own back", () => {
    const programs = () => patch().voices.map((voice) => voice.program)
    const own = programs()
    const voice = open(1)
    const link = voice.getByRole("button", {
      name: "Use this instrument on every voice",
    })
    expect(link).toHaveAttribute("aria-pressed", "false")
    fireEvent.click(link)
    expect(link).toHaveAttribute("aria-pressed", "true")
    expect(programs()).toEqual(own.map(() => own[0]))
    fireEvent.click(link)
    expect(link).toHaveAttribute("aria-pressed", "false")
    expect(programs()).toEqual(own)
  })

  it("puts its settings behind ⋯ one after another as the strip narrows", () => {
    // every control and ⋯ 100 px, in a strip of 750 px: the Presets wand,
    // the pattern's group of three and the gate and transpose stay beside ⋯
    const stripWidth = 750
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      function (this: HTMLElement) {
        const width = this.matches("[data-voice-options]")
          ? stripWidth
          : partsWide(this)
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
    const voice = open(1)
    for (const label of ["Pattern", "Pace", "Rule", "Gate", "Transpose"]) {
      expect(voice.getByLabelText(label)).toBeInTheDocument()
    }
    // the wand never folds away
    expect(voice.getByRole("button", { name: "Presets" })).toBeInTheDocument()
    // the least used first: channel, instrument, then velocity
    expect(voice.queryByLabelText("Velocity")).toBeNull()
    expect(voice.queryByLabelText("Instrument")).toBeNull()
    expect(voice.queryByLabelText("Channel")).toBeNull()
    const more = voice.getByRole("button", { name: "More voice settings" })
    expect(more).toHaveAttribute("aria-expanded", "false")

    fireEvent.click(more)
    const dialog = screen.getByRole("dialog", { name: "More voice settings" })
    const panel = within(dialog)
    // in the strip's order
    expect(
      [...dialog.querySelectorAll("input")].map((input) =>
        input.getAttribute("aria-label"),
      ),
    ).toEqual(["Velocity", "Instrument", "Channel"])
    expect(panel.getByLabelText("Instrument")).toBeInTheDocument()
    expect(
      panel.getByRole("button", {
        name: "Modulation settings: Voice 1 · Instrument",
      }),
    ).toBeInTheDocument()
    fireEvent.click(panel.getByRole("button", { name: "Channel up" }))
    expect(patch().voices[0].channel).toBe(5)

    // a press on ⋯ while it is open closes it, and doesn't reopen it
    fireEvent.pointerDown(more)
    fireEvent.click(more)
    expect(
      screen.queryByRole("dialog", { name: "More voice settings" }),
    ).toBeNull()
    fireEvent.click(more)

    // Escape closes the panel, giving ⋯ the focus back, and then the voice
    fireEvent.keyDown(window, { key: "Escape" })
    expect(
      screen.queryByRole("dialog", { name: "More voice settings" }),
    ).toBeNull()
    expect(more).toHaveFocus()
    expect(isOpen(1)).toBe("true")
    fireEvent.keyDown(window, { key: "Escape" })
    expect(isOpen(1)).toBe("false")
  })

  it("joins the pattern's length, pace, rule and velocity into one bar, the gate one of its own, and the transpose with its fit", () => {
    const voice = open(1)
    const strip = settings(1) as HTMLElement
    const names = (group: Element | null) =>
      [...(group?.querySelectorAll("input") ?? [])].map((input) =>
        input.getAttribute("aria-label"),
      )
    const groups = [...strip.querySelectorAll(":scope > .ds-joined")]
    expect(groups.map(names)).toEqual([["Pattern", "Pace", "Rule", "Velocity"]])
    expect(names(strip.querySelector("[data-transpose-group]"))).toEqual([
      "Transpose",
      "Scale fit",
    ])
    expect(strip.querySelector("[data-transpose-group]")?.classList).toContain(
      "ds-joined",
    )
    // the gate a group of one, framed as a field
    const gate = voice.getByLabelText("Gate")
    expect(gate.closest("[data-gate]")?.classList).toContain("ds-field-frame")
    expect(gate.closest(".ds-joined")).toBeNull()
  })

  it("folds the pattern's group from its far end, keeping what is left of it joined", () => {
    // in 450 px, past the gate and transpose its velocity and rule go too,
    // and the pattern's length and pace stay, one bar beside the wand
    const stripWidth = 450
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      function (this: HTMLElement) {
        const width = this.matches("[data-voice-options]")
          ? stripWidth
          : partsWide(this)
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
    const voice = open(1)
    const group = (settings(1) as HTMLElement).querySelector(
      "[data-fold-group]",
    )
    expect(
      [...(group?.querySelectorAll("input") ?? [])].map((input) =>
        input.getAttribute("aria-label"),
      ),
    ).toEqual(["Pattern", "Pace"])
    expect(voice.queryByLabelText("Rule")).toBeNull()
    expect(voice.queryByLabelText("Gate")).toBeNull()
    fireEvent.click(voice.getByRole("button", { name: "More voice settings" }))
    const dialog = screen.getByRole("dialog", { name: "More voice settings" })
    // in the strip's order
    expect(
      [...dialog.querySelectorAll("input")].map((input) =>
        input.getAttribute("aria-label"),
      ),
    ).toEqual([
      "Rule",
      "Velocity",
      "Gate",
      "Transpose",
      "Scale fit",
      "Instrument",
      "Channel",
    ])
  })

  it("gives ⋯ the focus when the control holding it folds away", () => {
    let stripWidth = 2000
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      function (this: HTMLElement) {
        const width = this.matches("[data-voice-options]")
          ? stripWidth
          : partsWide(this)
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
    const resized: (() => void)[] = []
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          resized.push(callback)
        }
        observe() {}
        disconnect() {}
      },
    )
    try {
      const voice = open(1)
      const channel = voice.getByLabelText("Channel")
      channel.focus()
      stripWidth = 750
      act(() => {
        for (const callback of resized) {
          callback()
        }
      })
      expect(voice.queryByLabelText("Channel")).toBeNull()
      expect(
        voice.getByRole("button", { name: "More voice settings" }),
      ).toHaveFocus()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
