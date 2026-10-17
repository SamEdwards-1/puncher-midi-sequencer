import { createDefaultPatch, PACE_LABELS } from "@midiseq/core"
import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import RootStore from "../../stores/RootStore"
import { choose } from "../../test/combobox"
import { ManualTicker } from "../../test/fakes"
import { App } from "../App/App"

let rootStore: RootStore

// C major's notes, one chord a step, so there is something to detect
const CHORDS = [
  [60, 64, 67],
  [62, 65, 69],
  [64, 67, 71],
  [65, 69, 72],
]

const patch = () => rootStore.sequencerStore.patch

// a phone's window, as far as media queries go
const phone = () =>
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: Number(/min-width: (\d+)px/.exec(query)?.[1] ?? 0) <= 375,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))

const summary = () =>
  screen.getByRole("button", { name: /^Sequencer settings:/ })
const sheet = () => screen.queryByRole("dialog", { name: "Sequencer settings" })
const opened = () => within(sheet() as HTMLElement)
const bar = (name: string) => within(opened().getByRole("group", { name }))
const tab = (name: string) => screen.getByRole("tab", { name })

beforeEach(() => {
  phone()
  rootStore = new RootStore({
    requestMIDIAccess: null,
    ticker: new ManualTicker(),
    now: () => 0,
    storage: null,
  })
  const blank = createDefaultPatch()
  rootStore.sequencerStore.patch = {
    ...blank,
    scale: null,
    steps: blank.steps.map((step, index) => ({
      ...step,
      notes: CHORDS[index] ?? step.notes,
    })),
  }
  render(<App rootStore={rootStore} />)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("a phone's sequence summary", () => {
  it("takes the Setup tab's place, a line over the grid", () => {
    expect(
      within(screen.getByRole("tablist", { name: "Settings panes" }))
        .getAllByRole("tab")
        .map((each) => each.textContent),
    ).toEqual(["Grid", "Step"])
    expect(
      within(screen.getByRole("region", { name: "Grid" })).getByRole("button", {
        name: /^Sequencer settings:/,
      }),
    ).toHaveAttribute("aria-haspopup", "dialog")
  })

  it("says what the settings are, and keeps up with them", () => {
    const { size, pace, transposeAmt } = patch()
    // the patch, with no scale, took the best found in the notes
    expect(patch().scale).toMatchObject({ tonic: 0, name: "major" })
    expect(summary()).toHaveTextContent(
      `${size}·${PACE_LABELS[pace]}··Rec·C major·+${transposeAmt}`,
    )
    expect(summary()).toHaveAccessibleName(
      `Sequencer settings: ${size} steps, ${PACE_LABELS[pace]}, Forwards, loop Recorded, C major, transpose +${transposeAmt}`,
    )

    act(() => {
      rootStore.sequencerStore.patch = {
        ...patch(),
        size: 8,
        direction: "bwd",
        loop: { mode: "custom", end: 11 },
        scale: null,
        transposeAmt: -3,
      }
    })
    // a custom loop as the steps it plays, an end past the grid its last
    expect(summary()).toHaveTextContent(
      `8·${PACE_LABELS[pace]}··1–8·Chromatic·−3`,
    )
    expect(summary()).toHaveAccessibleName(
      `Sequencer settings: 8 steps, ${PACE_LABELS[pace]}, Backwards, loop Custom 1–8, Chromatic, transpose −3`,
    )
  })
})

describe("a phone's Sequence sheet", () => {
  beforeEach(() => fireEvent.click(summary()))

  it("opens from the summary, over the rest, its close button bare", () => {
    expect(sheet()).toHaveAttribute("aria-modal", "true")
    expect(sheet()).toHaveAttribute("data-sheet", "sequence")
    expect(summary()).toHaveAttribute("aria-expanded", "true")
    expect(
      opened().getByRole("button", { name: "Close the sequencer settings" }),
    ).toHaveAttribute("data-bare", "true")
    expect(sheet()).toHaveTextContent(`${patch().size} steps · C major`)
  })

  it("edits the steps: size, pace, direction and loop", () => {
    const size = patch().size
    fireEvent.click(opened().getByRole("button", { name: "Size down" }))
    expect(patch().size).toBe(size - 1)
    choose(opened().getByLabelText("Pace"), "1 Bar")
    expect(patch().pace).toBe("1bar")

    // six glyphs, the one chosen named under its name
    expect(bar("Direction").getAllByRole("button")).toHaveLength(6)
    fireEvent.click(bar("Direction").getByRole("button", { name: "Random" }))
    expect(patch().direction).toBe("random")
    expect(sheet()).toHaveTextContent("DirectionRandom")

    // a custom loop brings its end in under it
    expect(opened().queryByLabelText("Loop end")).toBeNull()
    fireEvent.click(bar("Loop").getByRole("button", { name: "Custom" }))
    expect(patch().loop.mode).toBe("custom")
    // an end kept past the grid shows as its last step
    const end = Math.min(patch().loop.end, patch().size - 1)
    fireEvent.click(opened().getByRole("button", { name: "Loop end down" }))
    expect(patch().loop.end).toBe(end - 1)
  })

  it("edits the pitch: scale, transpose and recording fit", () => {
    // the scales found in the notes as chips, chromatic last
    const chips = opened()
      .getAllByRole("button")
      .filter((each) => each.closest("[data-scale-guesses]") !== null)
    expect(chips[0]).toHaveTextContent("C major")
    expect(chips[0]).toHaveAttribute("aria-pressed", "true")
    expect(chips.at(-1)).toHaveTextContent("Chromatic")
    fireEvent.click(chips[1])
    expect(patch().scale?.name).not.toBe("major")

    // the wand takes the best of them back
    fireEvent.click(opened().getByRole("button", { name: "Detect the scale" }))
    expect(patch().scale).toMatchObject({ tonic: 0, name: "major" })
    choose(opened().getByLabelText("Scale tonic"), "D")
    expect(patch().scale).toMatchObject({ tonic: 2, name: "major" })

    const transpose = patch().transposeAmt
    fireEvent.click(opened().getByRole("button", { name: "Transpose down" }))
    expect(patch().transposeAmt).toBe(transpose - 1)
    fireEvent.click(bar("Recording fit").getByRole("button", { name: "Down" }))
    expect(patch().transposeFit).toBe("down")
  })

  it("edits the two set once: step notes and sync voices", () => {
    fireEvent.click(bar("Notes per step").getByRole("button", { name: "2" }))
    expect(patch().maxNotesPerStep).toBe(2)
    const sync = patch().syncVoices
    fireEvent.click(opened().getByRole("switch", { name: "Sync voices" }))
    expect(patch().syncVoices).toBe(!sync)
  })

  it("has a gear on every setting a CC can drive", () => {
    for (const setting of ["Pace", "Notes per step", "Sync voices"]) {
      expect(
        opened().getByRole("button", {
          name: `Modulation settings: Sequencer · ${setting}`,
        }),
      ).toBeInTheDocument()
    }
  })

  it("has no gear on the settings that are set once and left", () => {
    for (const setting of [
      "Size",
      "Direction",
      "Loop",
      "Scale tonic",
      "Scale",
      "Transpose",
      "Recording fit",
    ]) {
      expect(
        opened().queryByRole("button", {
          name: `Modulation settings: Sequencer · ${setting}`,
        }),
        setting,
      ).toBeNull()
    }
  })

  it("closes on Done, giving the focus back to the summary", () => {
    fireEvent.click(opened().getByRole("button", { name: "Done" }))
    expect(sheet()).toBeNull()
    expect(summary()).toHaveFocus()
    expect(summary()).toHaveAttribute("aria-expanded", "false")
  })

  it("closes a gear's popover on Escape before itself", () => {
    fireEvent.click(
      opened().getByRole("button", {
        name: "Modulation settings: Sequencer · Pace",
      }),
    )
    fireEvent.keyDown(window, { key: "Escape" })
    expect(sheet()).not.toBeNull()
    fireEvent.keyDown(window, { key: "Escape" })
    expect(sheet()).toBeNull()
  })

  it("leaves a scale taken away so as the Grid tab comes and goes", () => {
    const chips = opened()
      .getAllByRole("button")
      .filter((each) => each.closest("[data-scale-guesses]") !== null)
    fireEvent.click(chips.at(-1) as HTMLElement)
    expect(patch().scale).toBeNull()
    fireEvent.click(opened().getByRole("button", { name: "Done" }))
    fireEvent.click(tab("Step"))
    fireEvent.click(tab("Grid"))
    expect(patch().scale).toBeNull()
    expect(summary()).toHaveTextContent("Chromatic")

    // nor is a file opened with no scale given one
    fireEvent.click(tab("Step"))
    act(() => {
      rootStore.sequencerStore.patch = { ...patch(), name: "Opened" }
    })
    fireEvent.click(tab("Grid"))
    expect(patch().scale).toBeNull()
  })
})
