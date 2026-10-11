import { createDefaultPatch, PatchJSON } from "@midiseq/core"
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import RootStore from "../../stores/RootStore"
import { choose, comboOptions } from "../../test/combobox"
import { ManualTicker } from "../../test/fakes"
import { App } from "../App/App"

let rootStore: RootStore

const CHORDS = [
  [60, 64, 67],
  [62, 65, 69],
  [64, 67, 71],
  [65, 69, 72],
]

const patch = () => rootStore.sequencerStore.patch

// the sequencer's settings, in the row over the grid
const row = () => within(screen.getByRole("group", { name: "Sequencer" }))
const scaleNames = () => comboOptions(row().getByLabelText("Scale"))
const detect = () => row().getByRole("button", { name: "Detect the scale" })
const more = () =>
  row().queryByRole("button", { name: "More sequencer settings" })
const panel = () =>
  within(screen.getByRole("dialog", { name: "More sequencer settings" }))
// the names of what is behind ⋯, in the panel's order
const panelNames = () =>
  [
    ...screen
      .getByRole("dialog", { name: "More sequencer settings" })
      .querySelectorAll(":scope > div > span[aria-hidden]"),
  ].map((name) => name.textContent)
// what is in the row, not behind ⋯
const shown = () =>
  [...document.querySelectorAll("[data-sequence-row] > [data-fold]")].map(
    (each) => each.getAttribute("data-fold"),
  )

const setup = (change: (patch: PatchJSON) => PatchJSON = (each) => each) => {
  rootStore = new RootStore({
    requestMIDIAccess: null,
    ticker: new ManualTicker(),
    now: () => 0,
    storage: null,
  })
  const blank = createDefaultPatch()
  rootStore.sequencerStore.patch = change({
    ...blank,
    scale: null,
    // C major's notes, one chord a step, so there is something to detect
    steps: blank.steps.map((step, index) => ({
      ...step,
      notes: CHORDS[index] ?? step.notes,
    })),
  })
  render(<App rootStore={rootStore} />)
}

// The row is `width` across, and all else in it 100: each control, each
// hairline, ⋯ and the copy of the step Audition step puts at its end. jsdom
// lays nothing out, so this is all the row measures.
const rowWidth = (width: number) =>
  vi
    .spyOn(HTMLElement.prototype, "getBoundingClientRect")
    .mockImplementation(function (this: HTMLElement) {
      const across = this.matches("[data-sequence-row]") ? width : 100
      return {
        left: 0,
        top: 0,
        right: across,
        bottom: 40,
        width: across,
        height: 40,
      } as DOMRect
    })

afterEach(() => {
  vi.restoreAllMocks()
})

describe("the sequence row's scale", () => {
  it("heads its menu with the scales found in the notes, each with how well it fits", () => {
    setup()
    const options = scaleNames()
    const found = options.filter((option) =>
      option.querySelector("[data-scale-fit]"),
    )
    expect(found.length).toBeGreaterThan(1)
    // first in the list, with their tonics
    expect(options.slice(0, found.length)).toEqual(found)
    expect(found[0].textContent).toBe("C major")
    // C major holds every note; a key-finding guess may leave some out
    expect(
      found[0]
        .querySelector("[data-scale-fit]")
        ?.getAttribute("data-scale-fit"),
    ).toBe("100")
    expect(screen.getByText("Detected in the notes")).toBeInTheDocument()
    // chromatic, no scale at all, last
    expect(options.at(-1)?.textContent).toBe("Chromatic")
  })

  it("starts on the best of them, when the patch has none", () => {
    setup()
    expect(patch().scale).toMatchObject({ tonic: 0, name: "major" })
    expect(row().getByLabelText("Scale tonic")).toHaveDisplayValue("C")
    expect(row().getByLabelText("Scale")).toHaveDisplayValue("major")
  })

  it("takes one found in the notes, tonic and all, and chromatic takes the scale away", () => {
    setup()
    const second = scaleNames().filter((option) =>
      option.querySelector("[data-scale-fit]"),
    )[1]
    const label = second.textContent as string
    fireEvent.click(second)
    const [tonic, ...name] = label.split(" ")
    expect(row().getByLabelText("Scale tonic")).toHaveDisplayValue(tonic)
    expect(row().getByLabelText("Scale")).toHaveDisplayValue(name.join(" "))

    choose(row().getByLabelText("Scale"), "Chromatic")
    expect(patch().scale).toBeNull()
  })

  it("detects the best fitting scale with the wand, keeping the fit", () => {
    setup((each) => ({
      ...each,
      scale: {
        tonic: 1,
        name: "major",
        steps: [0, 2, 4, 5, 7, 9, 11],
        fit: "down",
      },
    }))
    fireEvent.click(detect())
    expect(patch().scale).toMatchObject({
      tonic: 0,
      name: "major",
      fit: "down",
    })
  })

  it("has nothing to detect, and finds nothing, without notes", () => {
    setup((each) => ({
      ...each,
      steps: each.steps.map((step) => ({ ...step, notes: [] })),
    }))
    expect(detect()).toBeDisabled()
    expect(
      scaleNames().filter((option) => option.querySelector("[data-scale-fit]")),
    ).toEqual([])
    expect(screen.queryByText("Detected in the notes")).toBeNull()
  })
})

describe("the sequence row's width", () => {
  // how many of 100 the row holds with nothing folded: its controls, its
  // hairlines and the copy of the step at its end
  const everything = () => {
    rowWidth(5000)
    setup()
    const count = (document.querySelector("[data-sequence-row]") as HTMLElement)
      .childElementCount
    cleanup()
    vi.restoreAllMocks()
    return count
  }

  it("keeps every setting in one row where it has the room", () => {
    rowWidth(5000)
    setup()
    expect(more()).toBeNull()
    expect(row().getByRole("group", { name: "Step notes" })).toBeInTheDocument()
    expect(row().getByRole("switch", { name: "Sync voices" })).toBeVisible()
    for (const rule of document.querySelectorAll("[data-strip-rule]")) {
      expect(rule).not.toHaveClass("invisible")
    }
  })

  // ⋯ takes the room of one, so one short of everything folds two
  it("folds sync voices and step notes first, behind ⋯, into a panel of the same controls", () => {
    const width = (everything() - 1) * 100
    rowWidth(width)
    setup()
    // the copy of the step counted too, or one would do
    expect(document.querySelector("[data-strip-tail]")).not.toBeNull()
    expect(row().queryByRole("group", { name: "Step notes" })).toBeNull()
    expect(row().queryByRole("switch", { name: "Sync voices" })).toBeNull()
    expect(row().getByRole("group", { name: "Loop" })).toBeInTheDocument()
    const button = more() as HTMLElement
    expect(button).toHaveAttribute("aria-expanded", "false")

    fireEvent.click(button)
    expect(button).toHaveAttribute("aria-expanded", "true")
    expect(panelNames()).toEqual(["Step notes", "Sync voices"])
    // the same controls, gears and all
    fireEvent.click(
      within(panel().getByRole("group", { name: "Step notes" })).getByRole(
        "button",
        { name: "2" },
      ),
    )
    expect(patch().maxNotesPerStep).toBe(2)
    fireEvent.click(panel().getByRole("switch", { name: "Sync voices" }))
    expect(patch().syncVoices).toBe(true)
    expect(
      panel().getByRole("button", {
        name: "Modulation settings: Sequencer · Step notes",
      }),
    ).toBeInTheDocument()
    expect(
      panel().getByRole("button", {
        name: "Modulation settings: Sequencer · Sync voices",
      }),
    ).toBeInTheDocument()

    // Escape closes it, back to ⋯
    fireEvent.keyDown(window, { key: "Escape" })
    expect(
      screen.queryByRole("dialog", { name: "More sequencer settings" }),
    ).toBeNull()
    expect(button).toHaveFocus()

    // and so does a press elsewhere
    fireEvent.click(button)
    fireEvent.pointerDown(document.body)
    expect(
      screen.queryByRole("dialog", { name: "More sequencer settings" }),
    ).toBeNull()
  })

  it("folds more as it narrows rather than wrapping, the panel in the row's order", () => {
    const width = (everything() - 4) * 100
    rowWidth(width)
    setup()
    expect(shown()).toEqual(["size", "pace", "direction", "scale"])
    fireEvent.click(more() as HTMLElement)
    expect(panelNames()).toEqual([
      "Loop",
      "Transpose",
      "Recording fit",
      "Step notes",
      "Sync voices",
    ])
    // and they work there
    fireEvent.click(panel().getByRole("button", { name: "All" }))
    expect(patch().loop.mode).toBe("all")

    // the hairline after the pitch has nothing in the row past it, so it
    // goes, keeping its room; the one between the steps and the pitch stays
    const [between, after] = document.querySelectorAll("[data-strip-rule]")
    expect(between).not.toHaveClass("invisible")
    expect(after).toHaveClass("invisible")
  })

  it("keeps the size, all else behind ⋯, where nothing else fits", () => {
    // the size, ⋯, the two hairlines and the copy of the step
    rowWidth(500)
    setup()
    expect(shown()).toEqual(["size"])
    for (const rule of document.querySelectorAll("[data-strip-rule]")) {
      expect(rule).toHaveClass("invisible")
    }
  })

  // A hairline stands a group step clear of its neighbours, room the row
  // must count, or it would wrap rather than fold.
  it("counts its hairlines' margins in the room its controls take", () => {
    const width = everything() * 100

    // without them, everything fits, just
    rowWidth(width)
    setup()
    expect(more()).toBeNull()
    cleanup()
    vi.restoreAllMocks()

    const margins = document.createElement("style")
    margins.textContent = "[data-strip-rule] { margin: 0 6px; }"
    document.head.append(margins)
    try {
      rowWidth(width)
      setup()
      expect(more()).toBeInTheDocument()
    } finally {
      margins.remove()
    }
  })
})
