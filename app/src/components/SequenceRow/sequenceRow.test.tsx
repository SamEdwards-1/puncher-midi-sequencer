import { createDefaultPatch, PatchJSON } from "@midiseq/core"
import { fireEvent, render, screen, within } from "@testing-library/react"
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
  row().queryByRole("button", { name: "Step notes, sync voices" })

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

// The row is `width` across; each of its controls 100, and the two set once
// together 200. jsdom lays nothing out, so this is all the row measures.
const rowWidth = (width: number) =>
  vi
    .spyOn(HTMLElement.prototype, "getBoundingClientRect")
    .mockImplementation(function (this: HTMLElement) {
      const across = this.matches("[data-sequence-row]")
        ? width
        : this.matches("[data-row-set-once]")
          ? 200
          : 100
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
  vi.unstubAllGlobals()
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

  it("keeps the scale taken away when the grid's tab is shown again", () => {
    // one column, the grid's tab and the voices'
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: Number(/min-width: (\d+)px/.exec(query)?.[1] ?? 0) <= 1000,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    setup()
    choose(row().getByLabelText("Scale"), "Chromatic")
    expect(patch().scale).toBeNull()

    fireEvent.click(screen.getByRole("tab", { name: "Voices" }))
    fireEvent.click(screen.getByRole("tab", { name: "Grid" }))
    expect(patch().scale).toBeNull()
    expect(row().getByLabelText("Scale")).toHaveDisplayValue("Chromatic")
  })

  it("names the whole scale in the name's tooltip, which a narrow field cuts short", () => {
    setup((each) => ({
      ...each,
      scale: {
        tonic: 9,
        name: "minorPentatonic",
        steps: [0, 3, 5, 7, 10],
        fit: "up",
      },
    }))
    const name = row().getByLabelText("Scale") as HTMLInputElement
    expect(name.value).toMatch(/pentatonic/)
    expect(name).toHaveAttribute("title", name.value)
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
  it("keeps every setting in one row where it has the room", () => {
    rowWidth(1100)
    setup()
    expect(more()).toBeNull()
    expect(row().getByRole("group", { name: "Step notes" })).toBeInTheDocument()
    expect(row().getByRole("switch", { name: "Sync voices" })).toBeVisible()
    for (const rule of document.querySelectorAll("[data-strip-rule]")) {
      expect(rule).not.toHaveClass("invisible")
    }
  })

  it("folds step notes and sync voices behind ⋯, into a panel of the same controls", () => {
    rowWidth(950)
    setup()
    expect(row().queryByRole("group", { name: "Step notes" })).toBeNull()
    const button = more() as HTMLElement
    expect(button).toHaveAttribute("aria-expanded", "false")

    fireEvent.click(button)
    const panel = within(
      screen.getByRole("dialog", { name: "More sequencer settings" }),
    )
    expect(button).toHaveAttribute("aria-expanded", "true")
    // the same controls, gears and all
    fireEvent.click(
      within(panel.getByRole("group", { name: "Step notes" })).getByRole(
        "button",
        { name: "2" },
      ),
    )
    expect(patch().maxNotesPerStep).toBe(2)
    fireEvent.click(panel.getByRole("switch", { name: "Sync voices" }))
    expect(patch().syncVoices).toBe(true)
    expect(
      panel.getByRole("button", {
        name: "Modulation settings: Sequencer · Step notes",
      }),
    ).toBeInTheDocument()
    expect(
      panel.getByRole("button", {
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

  it("wraps where even folded it doesn't fit, and its hairlines go", () => {
    rowWidth(850)
    setup()
    expect(more()).toBeInTheDocument()
    const rules = [...document.querySelectorAll("[data-strip-rule]")]
    expect(rules.length).toBeGreaterThan(0)
    for (const rule of rules) {
      expect(rule).toHaveClass("invisible")
    }
  })
})
