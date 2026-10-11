import {
  createDefaultPatch,
  dotsPerStep,
  PACE_LABELS,
  parseRhythm,
  RHYTHM_PRESETS,
  setVoice,
  stepPace,
} from "@midiseq/core"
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
import { choose, comboOptions } from "../../test/combobox"
import { ManualTicker } from "../../test/fakes"
import { App } from "../App/App"

let rootStore: RootStore

// Voice 1's first eight dots x..xx.x., and its pattern eight long: four
// on, and no Euclidean rhythm.
beforeEach(() => {
  rootStore = new RootStore({
    requestMIDIAccess: null,
    ticker: new ManualTicker(),
    storage: null,
  })
  const patch = createDefaultPatch()
  const dots = parseRhythm("x..xx.x.")
  rootStore.sequencerStore.patch = setVoice(patch, 0, {
    pattern: patch.voices[0].pattern.map((dot, index) =>
      index < dots.length ? dots[index] : dot,
    ),
    patternLength: 8,
  })
  render(<App rootStore={rootStore} />)
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const patch = () => rootStore.sequencerStore.patch
const undo = () => act(() => rootStore.history.undo())
const shape = () =>
  patch()
    .voices[0].pattern.slice(0, patch().voices[0].patternLength)
    .map((dot) => (dot.on ? "x" : "."))
    .join("")
const lanes = () => within(screen.getByRole("region", { name: "Patterns" }))
const lane = () => lanes().getByRole("group", { name: "Voice 1 pattern" })
const wand = () =>
  within(lane()).getByRole("button", { name: "Presets" }) as HTMLButtonElement
const dialog = () => screen.queryByRole("dialog", { name: "Voice 1 · Presets" })

// opens voice 1, then its Presets panel
const openPanel = () => {
  fireEvent.contextMenu(lanes().getByRole("button", { name: "Voice 1 Dot 1" }))
  fireEvent.click(wand())
  return within(dialog() as HTMLElement)
}
const foot = () =>
  (dialog() as HTMLElement).querySelector("[data-presets-foot]")?.textContent

describe("the Presets panel", () => {
  it("opens from the wand that leads the strip, before Pattern", () => {
    fireEvent.contextMenu(
      lanes().getByRole("button", { name: "Voice 1 Dot 1" }),
    )
    const settings = within(lane()).getByRole("group", {
      name: "Voice 1 settings",
    })
    const pattern = within(settings).getByRole("textbox", { name: "Pattern" })
    expect(
      wand().compareDocumentPosition(pattern) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(wand()).toHaveAttribute("aria-expanded", "false")
    expect(dialog()).toBeNull()
    // a bare icon: Presets is its tooltip and the name it is read out by,
    // with no name drawn over it as the strip's other controls have
    expect(wand()).toHaveAttribute("title", "Presets")
    expect(within(settings).queryByText("Presets")).toBeNull()

    fireEvent.click(wand())
    expect(wand()).toHaveAttribute("aria-expanded", "true")
    expect(wand()).toHaveAttribute("data-active", "true")
    // the wand names the panel it opened, and the panel reads out what
    // the dots become as they change
    expect(wand().getAttribute("aria-controls")).toBe(dialog()?.id)
    expect(
      dialog()?.querySelector("[data-presets-foot] [aria-live='polite']"),
    ).not.toBeNull()
    // next in the tab order after the wand: its first control is the one
    // after the wand among the card's
    const tabbable = [
      ...lane().querySelectorAll<HTMLElement>("button, input"),
    ].filter((element) => element.tabIndex >= 0)
    const after = tabbable[tabbable.indexOf(wand()) + 1]
    expect(dialog()?.contains(after)).toBe(true)
  })

  it("reads the dots: hits, length, a turn of 0, and Custom", () => {
    const panel = openPanel()
    expect(panel.getByRole("textbox", { name: "Hits" })).toHaveValue("4")
    expect(panel.getByRole("textbox", { name: "Length" })).toHaveValue("8")
    expect(panel.getByRole("textbox", { name: "Rotate" })).toHaveValue("0")
    expect(panel.getByLabelText("Preset")).toHaveValue("Custom")
    expect(foot()).toBe(
      "4 of 8 dots on · not a Euclidean rhythm. Stepping Hits, Length or Rotate redraws the dots.One step reaches 1 of 8 dots",
    )
  })

  it("redraws the dots as each stepper changes, a held run one undo", () => {
    // the clock still, so a slow run can't part the steps of one stepper
    vi.spyOn(Date, "now").mockReturnValue(1_000_000)
    const panel = openPanel()
    fireEvent.click(panel.getByRole("button", { name: "Hits down" }))
    // E(3, 8), the tresillo
    expect(shape()).toBe("x..x..x.")
    expect(panel.getByLabelText("Preset")).toHaveValue("Tresillo")
    expect(foot()).toMatch(/^E\(3, 8\) · Tresillo/)

    fireEvent.click(panel.getByRole("button", { name: "Rotate up" }))
    fireEvent.click(panel.getByRole("button", { name: "Rotate up" }))
    expect(shape()).toBe(".x..x.x.")
    expect(panel.getByRole("textbox", { name: "Rotate" })).toHaveValue("2")
    // the two steps of Rotate are one undo
    undo()
    expect(shape()).toBe("x..x..x.")

    fireEvent.click(panel.getByRole("button", { name: "Length up" }))
    expect(patch().voices[0].patternLength).toBe(9)
    expect(shape()).toBe("x..x..x..")
    expect(foot()).toMatch(/^E\(3, 9\)/)
    undo()
    undo()
    expect(shape()).toBe("x..xx.x.")
  })

  it("keeps counting a turn on where the rhythm repeats", () => {
    const panel = openPanel()
    // x.x.x.x. turned 2 is itself; stepping on from 2 reaches 3
    fireEvent.click(panel.getByRole("button", { name: "Rotate up" }))
    fireEvent.click(panel.getByRole("button", { name: "Rotate up" }))
    expect(shape()).toBe("x.x.x.x.")
    expect(panel.getByRole("textbox", { name: "Rotate" })).toHaveValue("2")
    fireEvent.click(panel.getByRole("button", { name: "Rotate up" }))
    expect(shape()).toBe(".x.x.x.x")
    expect(panel.getByRole("textbox", { name: "Rotate" })).toHaveValue("3")
  })

  it("reshapes the dots from the Edit buttons, each one undo", () => {
    const panel = openPanel()
    fireEvent.click(panel.getByRole("button", { name: "Reverse" }))
    expect(shape()).toBe(".x.xx..x")
    fireEvent.click(panel.getByRole("button", { name: "Invert" }))
    expect(shape()).toBe("x.x..xx.")
    fireEvent.click(panel.getByRole("button", { name: "Double" }))
    expect(shape()).toBe("xx..xx....xxxx..")
    fireEvent.click(panel.getByRole("button", { name: "Halve" }))
    expect(shape()).toBe("x.x..xx.")
    fireEvent.click(panel.getByRole("button", { name: "Clear" }))
    expect(shape()).toBe("........")
    fireEvent.click(panel.getByRole("button", { name: "Fill" }))
    expect(shape()).toBe("xxxxxxxx")
    for (let count = 0; count < 6; count++) {
      undo()
    }
    expect(shape()).toBe("x..xx.x.")
    for (const name of ["Mirror", "Random"]) {
      expect(panel.getByRole("button", { name })).toBeInTheDocument()
    }
  })

  it("puts a preset on, and sets the voice's pace", () => {
    const panel = openPanel()
    choose(panel.getByLabelText("Preset"), "Bossa nova")
    expect(shape()).toBe("x..x..x...x..x..")
    expect(patch().voices[0].pace).toBe("16th")
    expect(panel.getByLabelText("Preset")).toHaveValue("Bossa nova")
    expect(foot()).toMatch(/^E\(5, 16\) rotated 6 · Bossa nova/)
    undo()
    expect(shape()).toBe("x..xx.x.")

    choose(panel.getByLabelText("Pace"), "4th")
    expect(patch().voices[0].pace).toBe("4th")
  })

  it("closes on Escape, giving the wand the focus, and then the voice", () => {
    openPanel()
    fireEvent.keyDown(window, { key: "Escape" })
    expect(dialog()).toBeNull()
    expect(wand()).toHaveFocus()
    expect(lane()).toHaveAttribute("data-open", "true")
    fireEvent.keyDown(window, { key: "Escape" })
    expect(lane()).toHaveAttribute("data-open", "false")
  })

  it("closes on a press outside it, and on the wand", () => {
    openPanel()
    fireEvent.pointerDown(document.body)
    expect(dialog()).toBeNull()
    fireEvent.click(wand())
    expect(dialog()).not.toBeNull()
    // the wand's press is the panel's to close, not to reopen
    fireEvent.pointerDown(wand())
    fireEvent.click(wand())
    expect(dialog()).toBeNull()
  })

  it("stays shut as its voice closes and opens again", () => {
    openPanel()
    fireEvent.click(
      within(lane()).getByRole("button", { name: "Close voice 1" }),
    )
    fireEvent.contextMenu(
      lanes().getByRole("button", { name: "Voice 1 Dot 1" }),
    )
    expect(dialog()).toBeNull()
  })
})

describe("the Presets list", () => {
  const field = (panel: ReturnType<typeof openPanel>) =>
    panel.getByRole("combobox", { name: "Preset" })
  const option = (panel: ReturnType<typeof openPanel>, label: string) => {
    const found = comboOptions(field(panel)).find(
      (each) =>
        each.querySelector("[data-option-label]")?.textContent === label,
    )
    if (found === undefined) throw new Error(`No option "${label}"`)
    return found
  }
  const dot = (index: number) =>
    lanes().getByRole("button", { name: `Voice 1 Dot ${index + 1}` })
  const cardShape = () =>
    Array.from({ length: 16 }, (_, index) =>
      dot(index).getAttribute("data-on") === "true" ? "x" : ".",
    ).join("")
  // the card's sixteen dots as the voice has them: its eight, and the
  // default dots past its length
  const OWN = "x..xx.x.xxxxxxxx"
  const previewed = () =>
    Array.from({ length: 16 }, (_, index) => index).filter(
      (index) => dot(index).getAttribute("data-previewed") === "true",
    )

  it("lists every preset under its group, with its dots and its pace", () => {
    const panel = openPanel()
    const options = comboOptions(field(panel))
    const list = document.getElementById(
      field(panel).getAttribute("aria-controls") ?? "",
    ) as HTMLElement
    expect(
      [...list.querySelectorAll("[data-combobox-group]")].map(
        (heading) => heading.textContent,
      ),
    ).toEqual([
      "Pulses",
      "Drums",
      "Clave & Latin",
      "Melody",
      "Polymeters",
      "Variations",
    ])
    // Custom first, then every preset in the table's order
    expect(options).toHaveLength(RHYTHM_PRESETS.length + 1)
    const rules: Record<string, string> = { ends: "Ends", up: "Up" }
    RHYTHM_PRESETS.forEach((preset, index) => {
      const each = options[index + 1]
      expect(each.querySelector("[data-option-label]")?.textContent).toBe(
        preset.name,
      )
      expect(
        [...each.querySelectorAll("[data-rhythm-dot]")]
          .map((mark) => mark.getAttribute("data-rhythm-dot"))
          .join(""),
      ).toBe(preset.dots)
      expect(each.querySelector("[data-preset-pace]")?.textContent).toBe(
        preset.rule === undefined
          ? PACE_LABELS[preset.pace]
          : `${PACE_LABELS[preset.pace]} · ${rules[preset.rule]}`,
      )
    })
  })

  it("narrows to the presets whose names hold what is typed", () => {
    const panel = openPanel()
    fireEvent.change(field(panel), { target: { value: "clave" } })
    expect(
      comboOptions(field(panel)).map(
        (each) => each.querySelector("[data-option-label]")?.textContent,
      ),
    ).toEqual(["Son clave 3–2", "Rumba clave"])
  })

  it("previews the preset pointed at on the card, dashed, and restores it", () => {
    const panel = openPanel()
    const before = patch()
    const undoable = rootStore.history.canUndo
    expect(cardShape()).toBe(OWN)
    const reach = () => Number(lane().getAttribute("data-reach"))
    const ownReach = reach()

    fireEvent.mouseMove(option(panel, "Son clave 3–2"))
    // the card's own dots show the preset, sixteen of them dashed, and the
    // band reaches as far as its 16th pace does against the step
    expect(cardShape()).toBe("x..x..x...x.x...")
    expect(previewed()).toHaveLength(16)
    expect(dot(0)).toHaveAttribute("data-accent", "+")
    expect(reach()).toBe(dotsPerStep(stepPace(patch(), 0), "16th", 16))
    // but nothing is set: the patch, the strip's Pattern, the panel's reach
    expect(patch()).toBe(before)
    const settings = within(lane()).getByRole("group", {
      name: "Voice 1 settings",
    })
    expect(
      within(settings).getByRole("textbox", { name: "Pattern" }),
    ).toHaveValue("8")
    expect(foot()).toMatch(/One step reaches 1 of 8 dots$/)

    // leaving the list puts the dots back, with nothing to undo
    fireEvent.mouseLeave(screen.getByRole("listbox"))
    expect(cardShape()).toBe(OWN)
    expect(previewed()).toHaveLength(0)
    expect(reach()).toBe(ownReach)
    expect(patch()).toBe(before)
    expect(rootStore.history.canUndo).toBe(undoable)
  })

  it("previews the option lit by the keys, and Escape restores the dots", () => {
    const panel = openPanel()
    fireEvent.keyDown(field(panel), { key: "ArrowDown" })
    // opened on Custom, which shows nothing new
    expect(previewed()).toHaveLength(0)
    fireEvent.keyDown(field(panel), { key: "ArrowDown" })
    // Every dot, eight of them
    expect(cardShape().slice(0, 8)).toBe("xxxxxxxx")
    expect(previewed()).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
    fireEvent.keyDown(field(panel), { key: "Escape" })
    expect(cardShape()).toBe(OWN)
    expect(previewed()).toHaveLength(0)
  })

  it("puts the preset chosen on, its dots, length, pace and rule one undo", () => {
    const panel = openPanel()
    fireEvent.mouseMove(option(panel, "Arpeggio run"))
    fireEvent.click(option(panel, "Arpeggio run"))
    expect(previewed()).toHaveLength(0)
    expect(patch().voices[0]).toMatchObject({
      patternLength: 8,
      pace: "16th",
      rule: "up",
    })
    expect(cardShape().slice(0, 8)).toBe("xxxxxxxx")
    expect(field(panel)).toHaveValue("Arpeggio run")
    undo()
    expect(shape()).toBe("x..xx.x.")
    expect(patch().voices[0].rule).not.toBe("up")
  })

  it("shows no preview once the panel has closed", () => {
    const panel = openPanel()
    fireEvent.mouseMove(option(panel, "Tresillo"))
    expect(previewed()).toHaveLength(8)
    fireEvent.pointerDown(document.body)
    expect(dialog()).toBeNull()
    expect(previewed()).toHaveLength(0)
    expect(cardShape()).toBe(OWN)
  })
})
