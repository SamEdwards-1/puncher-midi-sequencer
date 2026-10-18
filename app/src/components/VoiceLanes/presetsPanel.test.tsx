import {
  createDefaultPatch,
  dotsPerStep,
  PACE_LABELS,
  parseRhythm,
  RHYTHM_PRESET_SECTIONS,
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
import { runInAction } from "mobx"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import RootStore from "../../stores/RootStore"
import { choose } from "../../test/combobox"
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

const openWand = async () => {
  await act(async () => {
    fireEvent.click(wand())
    // The cold React.lazy import can outlast findByRole's DOM retry window
    // under suite contention. Settle that work and its React commit first.
    await vi.dynamicImportSettled()
  })
  return screen.findByRole("dialog", { name: "Voice 1 · Presets" })
}

// opens voice 1, then its Presets panel
const openPanel = async () => {
  fireEvent.contextMenu(lanes().getByRole("button", { name: "Voice 1 Dot 1" }))
  return within(await openWand())
}
const foot = () =>
  (dialog() as HTMLElement).querySelector("[data-presets-foot]")?.textContent
// what the panel names the dots beside Preset: a preset, or Custom
const current = () =>
  (dialog() as HTMLElement).querySelector("[data-preset-current]")?.textContent
const list = () =>
  within(dialog() as HTMLElement).getByRole("listbox", { name: "Preset" })
const options = () => within(list()).getAllByRole("option")
// an option of the list by the preset's name
const option = (name: string) => {
  const found = options().find(
    (each) => each.querySelector("[data-preset-name]")?.textContent === name,
  )
  if (found === undefined) throw new Error(`No preset "${name}"`)
  return found
}
// the presets the list marks as the one the dots are
const selectedPresets = () =>
  options()
    .filter((each) => each.getAttribute("aria-selected") === "true")
    .map((each) => each.getAttribute("data-preset"))

describe("the Presets panel", () => {
  it("opens from the wand that leads the strip, before Pattern", async () => {
    fireEvent.contextMenu(
      lanes().getByRole("button", { name: "Voice 1 Dot 1" }),
    )
    const settings = within(lane()).getByRole("group", {
      name: "Voice 1 settings",
    })
    const pattern = within(settings).getByRole("spinbutton", {
      name: "Pattern",
    })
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

    await openWand()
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

  it("reads the dots: hits, length, a turn of 0, and Custom", async () => {
    const panel = await openPanel()
    expect(panel.getByRole("spinbutton", { name: "Hits" })).toHaveValue("4")
    expect(panel.getByRole("spinbutton", { name: "Length" })).toHaveValue("8")
    expect(panel.getByRole("spinbutton", { name: "Rotate" })).toHaveValue("0")
    expect(current()).toBe("Custom")
    expect(selectedPresets()).toEqual([])
    expect(foot()).toBe(
      "4 of 8 dots on · not a Euclidean rhythm. Stepping Hits, Length or Rotate redraws the dots.One step reaches 1 of 8 dots",
    )
  })

  it("redraws the dots as each stepper changes, a held run one undo", async () => {
    // the clock still, so a slow run can't part the steps of one stepper
    vi.spyOn(Date, "now").mockReturnValue(1_000_000)
    const panel = await openPanel()
    fireEvent.click(panel.getByRole("button", { name: "Hits down" }))
    // E(3, 8), the tresillo
    expect(shape()).toBe("x..x..x.")
    expect(current()).toBe("Tresillo")
    expect(selectedPresets()).toEqual(["tresillo"])
    expect(foot()).toMatch(/^E\(3, 8\) · Tresillo/)

    fireEvent.click(panel.getByRole("button", { name: "Rotate up" }))
    fireEvent.click(panel.getByRole("button", { name: "Rotate up" }))
    expect(shape()).toBe(".x..x.x.")
    expect(panel.getByRole("spinbutton", { name: "Rotate" })).toHaveValue("2")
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

  it("keeps counting a turn on where the rhythm repeats", async () => {
    const panel = await openPanel()
    // x.x.x.x. turned 2 is itself; stepping on from 2 reaches 3
    fireEvent.click(panel.getByRole("button", { name: "Rotate up" }))
    fireEvent.click(panel.getByRole("button", { name: "Rotate up" }))
    expect(shape()).toBe("x.x.x.x.")
    expect(panel.getByRole("spinbutton", { name: "Rotate" })).toHaveValue("2")
    fireEvent.click(panel.getByRole("button", { name: "Rotate up" }))
    expect(shape()).toBe(".x.x.x.x")
    expect(panel.getByRole("spinbutton", { name: "Rotate" })).toHaveValue("3")
  })

  it("reshapes the dots from the Edit buttons, each one undo", async () => {
    const panel = await openPanel()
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

  it("puts a preset on, and sets the voice's pace", async () => {
    const panel = await openPanel()
    fireEvent.click(option("Bossa nova"))
    expect(shape()).toBe("x..x..x...x..x..")
    expect(patch().voices[0].pace).toBe("16th")
    expect(current()).toBe("Bossa nova")
    expect(selectedPresets()).toEqual(["bossa-nova"])
    expect(foot()).toMatch(/^E\(5, 16\) rotated 6 · Bossa nova/)
    undo()
    expect(shape()).toBe("x..xx.x.")

    choose(panel.getByLabelText("Pace"), "4th")
    expect(patch().voices[0].pace).toBe("4th")
  })

  it("closes on Escape, giving the wand the focus, and then the voice", async () => {
    await openPanel()
    fireEvent.keyDown(window, { key: "Escape" })
    expect(dialog()).toBeNull()
    expect(wand()).toHaveFocus()
    expect(lane()).toHaveAttribute("data-open", "true")
    fireEvent.keyDown(window, { key: "Escape" })
    expect(lane()).toHaveAttribute("data-open", "false")
  })

  it("closes on a press outside it, and on the wand", async () => {
    await openPanel()
    fireEvent.pointerDown(document.body)
    expect(dialog()).toBeNull()
    await openWand()
    expect(dialog()).not.toBeNull()
    // the wand's press is the panel's to close, not to reopen
    fireEvent.pointerDown(wand())
    fireEvent.click(wand())
    expect(dialog()).toBeNull()
  })

  it("stays shut as its voice closes and opens again", async () => {
    await openPanel()
    fireEvent.click(
      within(lane()).getByRole("button", { name: "Close voice 1" }),
    )
    fireEvent.contextMenu(
      lanes().getByRole("button", { name: "Voice 1 Dot 1" }),
    )
    expect(dialog()).toBeNull()
  })
})

describe("the Presets panel's modulation", () => {
  const gear = (setting: string) =>
    within(dialog() as HTMLElement).getByRole("button", {
      name: `Modulation settings: Voice 1 · ${setting}`,
    })

  it("gives Preset, Hits, Length and Rotate a gear, Preset's running through the presets as a select's does", async () => {
    await openPanel()
    for (const setting of [
      "Euclidean hits",
      "Euclidean length",
      "Euclidean rotate",
      "Pace",
    ]) {
      expect(gear(setting)).toBeInTheDocument()
    }
    fireEvent.click(gear("Preset"))
    const from = screen.getByLabelText("Voice 1 · Preset From")
    const values = Array.from(
      from.querySelectorAll("option"),
      (each) => each.textContent,
    )
    expect(values).toHaveLength(RHYTHM_PRESETS.length + 1)
    expect(values[0]).toBe("As drawn")
    expect(values).toContain("Tresillo")
  })

  it("shows the preset a playing step has it at, and the voice's own while the list is pointed at", async () => {
    await openPanel()
    act(() =>
      runInAction(() => {
        rootStore.player.modulated = [
          {
            target: { kind: "voice", voice: 0, setting: "preset" },
            cc: 20,
            ccValue: 127,
            value: "tresillo",
          },
        ]
      }),
    )
    expect(current()).toBe("Tresillo")
    expect(selectedPresets()).toEqual(["tresillo"])
    expect(list()).toHaveAttribute("data-live", "true")

    fireEvent.mouseEnter(list())
    expect(current()).toBe("Custom")
    expect(selectedPresets()).toEqual([])
  })
})

describe("the Presets list", () => {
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
  const lit = () =>
    document
      .getElementById(list().getAttribute("aria-activedescendant") ?? "")
      ?.getAttribute("data-preset")
  const key = (name: string) => fireEvent.keyDown(list(), { key: name })

  it("shows every preset at the top of the panel, under Percussion and Melody and its group, with its dots and its pace", async () => {
    await openPanel()
    // first in the panel, before the steppers
    expect(
      list().compareDocumentPosition(
        within(dialog() as HTMLElement).getByRole("spinbutton", {
          name: "Hits",
        }),
      ) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    // the list scrolls in a frame with its rows' actions
    expect(
      (list().closest("[data-presets-scroller]") as HTMLElement).style
        .maxHeight,
    ).toBe("384px")
    const sections = [...list().querySelectorAll("[data-preset-section]")]
    expect(sections.map((each) => each.firstChild?.textContent)).toEqual([
      "Percussion",
      "Melody",
    ])
    // each group named with its section
    const groups = [
      "Percussion Drums",
      "Percussion Clave & Latin",
      "Percussion Polymeters",
      "Percussion Variations",
      "Melody Pulses",
      "Melody Phrases",
    ]
    expect(within(list()).getAllByRole("group")).toEqual(
      groups.map((name) => within(list()).getByRole("group", { name })),
    )
    // every preset once, section by section and group by group
    const order = RHYTHM_PRESET_SECTIONS.flatMap((section) =>
      section.groups.flatMap((group) =>
        RHYTHM_PRESETS.filter((preset) => preset.group === group),
      ),
    )
    expect(order).toHaveLength(RHYTHM_PRESETS.length)
    expect(options().map((each) => each.getAttribute("data-preset"))).toEqual(
      order.map((preset) => preset.id),
    )
    const rules: Record<string, string> = { ends: "Ends", up: "Up" }
    for (const preset of RHYTHM_PRESETS) {
      const each = option(preset.name)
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
    }
  })

  it("previews the preset pointed at on the card, dashed, and restores it", async () => {
    await openPanel()
    const before = patch()
    const undoable = rootStore.history.canUndo
    expect(cardShape()).toBe(OWN)
    const reach = () => Number(lane().getAttribute("data-reach"))
    const ownReach = reach()

    fireEvent.mouseMove(option("Son clave 3–2"))
    // the card's own dots show the preset, sixteen of them dashed, and the
    // band reaches as far as its 16th pace does against the step
    expect(cardShape()).toBe("x..x..x...x.x...")
    expect(previewed()).toHaveLength(16)
    expect(dot(0)).toHaveAttribute("data-accent", "+")
    expect(reach()).toBe(dotsPerStep(stepPace(patch(), 0), "16th", 16))
    // but nothing is set: the patch, the strip's Pattern, the panel's
    // reading of the dots and its reach
    expect(patch()).toBe(before)
    const settings = within(lane()).getByRole("group", {
      name: "Voice 1 settings",
    })
    expect(
      within(settings).getByRole("spinbutton", { name: "Pattern" }),
    ).toHaveValue("8")
    expect(current()).toBe("Custom")
    expect(foot()).toMatch(/One step reaches 1 of 8 dots$/)

    // leaving the list puts the dots back, with nothing to undo
    fireEvent.mouseLeave(list())
    expect(cardShape()).toBe(OWN)
    expect(previewed()).toHaveLength(0)
    expect(reach()).toBe(ownReach)
    expect(patch()).toBe(before)
    expect(rootStore.history.canUndo).toBe(undoable)
  })

  it("moves through the list on the keys, across the sections on Left and Right, previewing what it lights", async () => {
    await openPanel()
    act(() => list().focus())
    // the focus lights the first preset, and shows nothing new yet
    expect(lit()).toBe("four-on-the-floor")
    expect(previewed()).toHaveLength(0)

    key("ArrowDown")
    expect(lit()).toBe("backbeat")
    expect(cardShape()).toBe("....x.......x...")
    expect(previewed()).toHaveLength(16)
    // across to the same place under Melody, and back
    key("ArrowRight")
    expect(lit()).toBe("quarters")
    expect(cardShape().slice(0, 4)).toBe("xxxx")
    expect(previewed()).toEqual([0, 1, 2, 3])
    key("ArrowRight")
    expect(lit()).toBe("quarters")
    key("ArrowLeft")
    expect(lit()).toBe("backbeat")
    key("End")
    expect(lit()).toBe("call-and-rest")
    key("Home")
    expect(lit()).toBe("four-on-the-floor")
    key("ArrowUp")
    expect(lit()).toBe("four-on-the-floor")
    // a letter finds the next preset whose name starts so
    key("t")
    expect(lit()).toBe("tresillo")
    expect(patch().voices[0].patternLength).toBe(8)

    // Escape ends the look, leaving the panel open; then closes it
    key("Escape")
    expect(cardShape()).toBe(OWN)
    expect(previewed()).toHaveLength(0)
    expect(dialog()).not.toBeNull()
    fireEvent.keyDown(window, { key: "Escape" })
    expect(dialog()).toBeNull()
  })

  it("lights the preset the dots are as the list takes the focus", async () => {
    const panel = await openPanel()
    fireEvent.click(panel.getByRole("button", { name: "Hits down" }))
    expect(selectedPresets()).toEqual(["tresillo"])
    act(() => list().focus())
    expect(lit()).toBe("tresillo")
    // and the focus leaving ends a look
    key("ArrowDown")
    expect(previewed()).not.toHaveLength(0)
    act(() => list().blur())
    expect(previewed()).toHaveLength(0)
  })

  it("puts the preset chosen on, its dots, length, pace and rule one undo", async () => {
    await openPanel()
    fireEvent.mouseMove(option("Arpeggio run"))
    fireEvent.click(option("Arpeggio run"))
    expect(previewed()).toHaveLength(0)
    expect(patch().voices[0]).toMatchObject({
      patternLength: 8,
      pace: "16th",
      rule: "up",
    })
    expect(cardShape().slice(0, 8)).toBe("xxxxxxxx")
    expect(current()).toBe("Arpeggio run")
    expect(selectedPresets()).toEqual(["arpeggio-run"])
    undo()
    expect(shape()).toBe("x..xx.x.")
    expect(patch().voices[0].rule).not.toBe("up")

    // and from the keys, Enter on the lit one
    act(() => list().focus())
    key("Home")
    key("Enter")
    expect(shape()).toBe("x...x...x...x...")
    expect(current()).toBe("Four on the floor")
    expect(previewed()).toHaveLength(0)
    undo()
    expect(shape()).toBe("x..xx.x.")
  })

  it("shows no preview once the panel has closed", async () => {
    await openPanel()
    fireEvent.mouseMove(option("Tresillo"))
    expect(previewed()).toHaveLength(8)
    fireEvent.pointerDown(document.body)
    expect(dialog()).toBeNull()
    expect(previewed()).toHaveLength(0)
    expect(cardShape()).toBe(OWN)
  })
})

describe("pattern automation and dots selected together (#310)", () => {
  const dot = (index: number) =>
    lanes().getByRole("button", { name: `Voice 1 Dot ${index + 1}` })
  // a modulated setting's gear goes on to name its CC (4.1.2)
  const gear = (setting: string) =>
    within(dialog() as HTMLElement).getByRole("button", {
      name: (accessible) =>
        accessible === `Modulation settings: Voice 1 · ${setting}` ||
        accessible.startsWith(`Modulation settings: Voice 1 · ${setting}, `),
    })
  const modulate = (setting: "preset" | "euclidHits") =>
    act(() => {
      rootStore.sequencerStore.patch = {
        ...patch(),
        modulations: [
          {
            target: { kind: "voice", voice: 0, setting },
            cc: 20,
            from: setting === "preset" ? null : 0,
            to: setting === "preset" ? "tresillo" : 8,
          },
        ],
      }
    })

  it("turns off the Pace, Hits, Length and Rotate gears while Preset is modulated, saying why", async () => {
    modulate("preset")
    await openPanel()
    const note = (dialog() as HTMLElement).querySelector(
      "[data-presets-automated]",
    )
    expect(note).toHaveTextContent(/^Preset is modulated/)
    for (const setting of [
      "Euclidean hits",
      "Euclidean length",
      "Euclidean rotate",
    ]) {
      expect(gear(setting)).toHaveAttribute("aria-disabled", "true")
      expect(gear(setting)).toHaveAttribute(
        "title",
        "Not while Preset is modulated",
      )
      expect(gear(setting)).toHaveAttribute("aria-describedby", note?.id)
    }
    expect(gear("Pace")).toHaveAttribute("aria-disabled", "true")
    expect(gear("Pace")).toHaveAttribute(
      "title",
      "Pace keeps its own modulation, in the voice's strip",
    )
    fireEvent.click(gear("Euclidean hits"))
    expect(
      screen.queryByRole("dialog", {
        name: "Modulation: Voice 1 · Euclidean hits",
      }),
    ).toBeNull()
    // the strip's Pace keeps its gear (the panel hangs in the strip's
    // tree), and Preset its own
    const strips = within(lane())
      .getAllByRole("button", { name: "Modulation settings: Voice 1 · Pace" })
      .filter((each) => !dialog()?.contains(each))
    expect(strips).toHaveLength(1)
    expect(strips[0]).not.toHaveAttribute("aria-disabled")
    expect(gear("Preset")).not.toHaveAttribute("aria-disabled")
  })

  it("turns off Preset's gear while Hits is modulated", async () => {
    modulate("euclidHits")
    await openPanel()
    expect(gear("Preset")).toHaveAttribute("aria-disabled", "true")
    expect(gear("Preset")).toHaveAttribute(
      "title",
      "Not while Hits, Length or Rotate is modulated",
    )
    expect(gear("Pace")).not.toHaveAttribute("aria-disabled")
  })

  // the dots of a voice drawn selected, ringed as the open dot is
  const ringed = (voice: number) =>
    Array.from(
      lanes()
        .getByRole("group", { name: `Voice ${voice + 1} pattern` })
        .querySelectorAll("[data-dot-of]"),
    ).flatMap((each, index) =>
      each.getAttribute("data-selected") === "true" ? [index] : [],
    )

  it("puts a preset on the dots shift-clicked through, and on those alone", async () => {
    // voice 1 open on its first dot, its Presets open, then through its
    // fourth, which leaves them open
    await openPanel()
    fireEvent.pointerDown(dot(3), { shiftKey: true })
    fireEvent.click(dot(3), { shiftKey: true })
    expect(dialog()).not.toBeNull()
    expect(shape()).toBe("x..xx.x.")
    expect(ringed(0)).toEqual([0, 1, 2, 3])
    expect(
      (dialog() as HTMLElement).querySelector("[data-presets-selection]"),
    ).toHaveTextContent("On the 4 selected dots only")

    // Quarters, xxxx at 4ths: on the four dots, the length and pace kept
    fireEvent.mouseMove(option("Quarters"))
    expect(
      Array.from({ length: 16 }, (_, index) => index).filter(
        (index) => dot(index).getAttribute("data-previewed") === "true",
      ),
    ).toEqual([0, 1, 2, 3])
    fireEvent.click(option("Quarters"))
    expect(shape()).toBe("xxxxx.x.")
    expect(patch().voices[0]).toMatchObject({ patternLength: 8, pace: "8th" })
  })

  // jsdom lays nothing out: each voice's row 28 px tall, 30 px apart, its
  // dots 12 px wide every 20 px across it
  const layOut = () =>
    vi
      .spyOn(Element.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: Element) {
        const box = (x: number, y: number, width: number, height: number) =>
          ({
            x,
            y,
            left: x,
            top: y,
            width,
            height,
            right: x + width,
            bottom: y + height,
            toJSON: () => ({}),
          }) as DOMRect
        const [voice, dot] = (this.getAttribute("data-dot-of") ?? "")
          .split(":")
          .map(Number)
        if (dot !== undefined && !Number.isNaN(dot)) {
          return box(dot * 20, voice * 30 + 8, 12, 12)
        }
        const row = this.getAttribute("data-dot-row")
        return row === null
          ? box(0, 0, 0, 0)
          : box(0, Number(row) * 30, 320, 28)
      })
  const mouse = { pointerId: 1, pointerType: "mouse", button: 0 }
  const dotOf = (voice: number, index: number) =>
    lanes().getByRole("button", {
      name: `Voice ${voice + 1} Dot ${index + 1}`,
    })

  it("selects the dots a plain drag crosses in a closed voice, opening it on the first once let go", () => {
    layOut()
    const voice2 = () => lanes().getByRole("group", { name: "Voice 2 pattern" })
    expect(voice2()).toHaveAttribute("data-open", "false")
    const before = patch().voices[1].pattern.map((dot) => dot.on)
    // from dot 2 across to dot 5, along the row
    fireEvent.pointerDown(dotOf(1, 1), { ...mouse, clientX: 25, clientY: 44 })
    fireEvent.pointerMove(dotOf(1, 1), { ...mouse, clientX: 85, clientY: 46 })
    // the pips ringed while the box is held, the voice not yet open
    expect(ringed(1)).toEqual([1, 2, 3, 4])
    expect(voice2()).toHaveAttribute("data-open", "false")
    fireEvent.pointerUp(dotOf(1, 4), mouse)
    fireEvent.click(dotOf(1, 4))
    expect(voice2()).toHaveAttribute("data-open", "true")
    expect(ringed(1)).toEqual([1, 2, 3, 4])
    // the click the box ended with switched nothing
    expect(patch().voices[1].pattern.map((dot) => dot.on)).toEqual(before)
  })

  it("keeps a click that wobbles within its dot a click, switching that dot", async () => {
    layOut()
    await openPanel()
    // a first click selects the dot; the wobbling one then switches it
    fireEvent.click(dot(4))
    fireEvent.pointerDown(dot(4), { ...mouse, clientX: 82, clientY: 14 })
    fireEvent.pointerMove(dot(4), { ...mouse, clientX: 88, clientY: 16 })
    fireEvent.pointerUp(dot(4), mouse)
    fireEvent.click(dot(4))
    expect(shape()).toBe("x..x..x.")
    // a click, which opens the dot it switched: none selected together
    expect(ringed(0)).toEqual([4])
  })

  it("lets go of the dots selected together as any dot is selected, a right-click too", async () => {
    await openPanel()
    fireEvent.pointerDown(dot(3), { ...mouse, shiftKey: true })
    fireEvent.click(dot(3), { shiftKey: true })
    expect(ringed(0)).toEqual([0, 1, 2, 3])
    fireEvent.contextMenu(dot(6))
    expect(ringed(0)).toEqual([6])
    expect(
      (dialog() as HTMLElement).querySelector("[data-presets-selection]"),
    ).toBeNull()
  })

  it("lets the next click through after a box drag is cancelled", async () => {
    // a box dragged from dot 6, then cancelled: no click follows it
    await openPanel()
    const mouse = { pointerId: 1, pointerType: "mouse", button: 0 }
    fireEvent.pointerDown(dot(5), { ...mouse, clientX: 0, clientY: 0 })
    fireEvent.pointerMove(dot(5), { ...mouse, clientX: 20, clientY: 0 })
    fireEvent.pointerCancel(dot(5), mouse)
    // a shift-click, which starts no box, still selects
    fireEvent.pointerDown(dot(3), { ...mouse, shiftKey: true })
    fireEvent.click(dot(3), { shiftKey: true })
    expect(ringed(0)).toEqual([0, 1, 2, 3])
  })

  it("starts a box on the open card's own ground, beside its dots, ringing those it reaches and not the open dot", () => {
    layOut()
    fireEvent.contextMenu(dot(0))
    expect(ringed(0)).toEqual([0])
    // pressed on the card itself, not on its row of dots, then across
    // dots 2 to 5
    fireEvent.pointerDown(lane(), { ...mouse, clientX: 25, clientY: 2 })
    fireEvent.pointerMove(lane(), { ...mouse, clientX: 85, clientY: 20 })
    expect(ringed(0)).toEqual([1, 2, 3, 4])
    expect(dot(0)).not.toHaveAttribute("aria-current")
    fireEvent.pointerUp(lane(), mouse)
    fireEvent.click(lane())
    expect(ringed(0)).toEqual([1, 2, 3, 4])
    expect(shape()).toBe("x..xx.x.")
  })

  it("lets go of the open dot's ring as a box starts, before it reaches a dot", () => {
    layOut()
    fireEvent.contextMenu(dot(0))
    // between dots 2 and 3, not yet reaching either
    fireEvent.pointerDown(lane(), { ...mouse, clientX: 33, clientY: 2 })
    fireEvent.pointerMove(lane(), { ...mouse, clientX: 39, clientY: 2 })
    expect(ringed(0)).toEqual([])
    // let go of with none in it, the open dot is ringed again
    fireEvent.pointerUp(lane(), mouse)
    expect(ringed(0)).toEqual([0])
  })

  it("starts a box between the lanes, in the voice whose row it reaches", () => {
    layOut()
    const header = lanes()
      .getByRole("heading", { name: "Patterns" })
      .closest("[data-lanes-header]") as HTMLElement
    // from the gap under voice 1's row down into voice 2's
    fireEvent.pointerDown(header, { ...mouse, clientX: 25, clientY: 29 })
    fireEvent.pointerMove(header, { ...mouse, clientX: 85, clientY: 45 })
    expect(ringed(0)).toEqual([])
    expect(ringed(1)).toEqual([1, 2, 3, 4])
  })

  it("starts no box from a control in the card, which keeps its own drag", () => {
    layOut()
    fireEvent.contextMenu(dot(0))
    const length = within(lane()).getByRole("spinbutton", {
      name: "Pattern",
    })
    fireEvent.pointerDown(length, { ...mouse, clientX: 25, clientY: 2 })
    fireEvent.pointerMove(length, { ...mouse, clientX: 85, clientY: 20 })
    expect(document.querySelector("[data-dot-block]")).toBeNull()
    expect(ringed(0)).toEqual([0])
  })

  it("keeps the Presets panel open for a box started on the card's ground", async () => {
    await openPanel()
    layOut()
    fireEvent.pointerDown(lane(), { ...mouse, clientX: 25, clientY: 2 })
    fireEvent.pointerMove(lane(), { ...mouse, clientX: 85, clientY: 20 })
    expect(dialog()).not.toBeNull()
    expect(ringed(0)).toEqual([1, 2, 3, 4])
    expect(
      (dialog() as HTMLElement).querySelector("[data-presets-selection]"),
    ).toHaveTextContent("On the 4 selected dots only")
  })

  it("selects the dots past the pattern's end with a box, as the others", () => {
    layOut()
    fireEvent.contextMenu(dot(0))
    // voice 1's pattern is 8 long: across dots 6 to 11, the last four
    // drawn faint past its end
    fireEvent.pointerDown(lane(), { ...mouse, clientX: 105, clientY: 2 })
    fireEvent.pointerMove(lane(), { ...mouse, clientX: 205, clientY: 20 })
    expect(ringed(0)).toEqual([5, 6, 7, 8, 9, 10])
  })
})

describe("Preset's gear on the list's rows, and custom presets", () => {
  const panel = () => within(dialog() as HTMLElement)
  const presetGear = () =>
    panel().getByRole("button", {
      name: "Modulation settings: Voice 1 · Preset",
    })
  // the row whose actions hold an element
  const rowOf = (element: HTMLElement) =>
    element
      .closest("[data-preset-actions-of]")
      ?.getAttribute("data-preset-actions-of")
  const save = (name: string) => {
    fireEvent.click(
      panel().getByRole("button", { name: "Save current pattern as preset" }),
    )
    const field = panel().getByRole("textbox", { name: "Preset name" })
    fireEvent.change(field, { target: { value: name } })
    fireEvent.submit(field)
  }

  it("puts Preset's one gear on the row pointed at, or lit, held there while its popover is open", async () => {
    await openPanel()
    // none checked yet: the first row's, until the list is pointed at
    expect(rowOf(presetGear())).toBe("four-on-the-floor")
    fireEvent.mouseMove(option("Tresillo"))
    expect(rowOf(presetGear())).toBe("tresillo")
    fireEvent.click(presetGear())
    expect(
      screen.getByRole("dialog", { name: "Modulation: Voice 1 · Preset" }),
    ).toBeInTheDocument()
    // the pointer on another row leaves it where its popover opened
    fireEvent.mouseMove(option("Quarters"))
    expect(rowOf(presetGear())).toBe("tresillo")
    // and from the keys, on the row lit
    fireEvent.keyDown(window, { key: "Escape" })
    act(() => list().focus())
    fireEvent.keyDown(list(), { key: "End" })
    expect(rowOf(presetGear())).toBe("call-and-rest")
    // only the one gear: Preset's no longer stands beside its name
    expect(
      panel().getAllByRole("button", {
        name: "Modulation settings: Voice 1 · Preset",
      }),
    ).toHaveLength(1)
  })

  it("saves the dots under Custom, checked, chosen and deleted like any preset, each one undo", async () => {
    await openPanel()
    save("  Groove ")
    expect(patch().customPresets).toEqual([
      {
        id: "custom-1",
        name: "Groove",
        pace: patch().voices[0].pace,
        dots: patch().voices[0].pattern.slice(0, 8),
      },
    ])
    // last in Melody, under its own group, the one the dots are
    const groove = option("Groove")
    expect(groove.closest("[data-preset-section]")).toHaveAttribute(
      "data-preset-section",
      "melody",
    )
    expect(groove.closest("[role='group']")).toHaveAccessibleName(
      "Melody Custom",
    )
    expect(selectedPresets()).toEqual(["custom-1"])
    expect(current()).toBe("Groove")

    // chosen on the dots of another rhythm, it puts them back
    fireEvent.click(option("Quarters"))
    expect(shape()).toBe("xxxx")
    fireEvent.click(option("Groove"))
    expect(shape()).toBe("x..xx.x.")

    // deleted from its row, which undo brings back
    fireEvent.click(
      panel().getByRole("button", { name: "Delete preset Groove" }),
    )
    expect(patch().customPresets).toBeUndefined()
    expect(options().some((each) => each.textContent?.includes("Groove"))).toBe(
      false,
    )
    expect(document.activeElement).toBe(list())
    undo()
    expect(option("Groove")).toBeInTheDocument()
  })

  it("lets the gear follow the pointer again after an undo takes away the row its open popover was on", async () => {
    await openPanel()
    save("Groove")
    expect(rowOf(presetGear())).toBe("custom-1")
    fireEvent.click(presetGear())
    undo()
    fireEvent.mouseMove(option("Tresillo"))
    expect(rowOf(presetGear())).toBe("tresillo")
  })

  it("leaves the name on Escape, not the panel, and saves nothing", async () => {
    await openPanel()
    fireEvent.click(
      panel().getByRole("button", { name: "Save current pattern as preset" }),
    )
    const field = panel().getByRole("textbox", { name: "Preset name" })
    expect(field).toHaveValue("Pattern 1")
    expect(document.activeElement).toBe(field)
    fireEvent.keyDown(field, { key: "Escape" })
    expect(dialog()).not.toBeNull()
    expect(panel().queryByRole("textbox", { name: "Preset name" })).toBeNull()
    expect(patch().customPresets).toBeUndefined()
  })

  it("offers a custom preset as a value of Preset's modulation", async () => {
    await openPanel()
    save("Groove")
    fireEvent.click(presetGear())
    const popover = within(
      screen.getByRole("dialog", { name: "Modulation: Voice 1 · Preset" }),
    )
    const to = popover.getByRole("combobox", { name: /Preset To$/ })
    // the range runs to it, and empty slots aren't offered
    expect(to).toHaveDisplayValue("Groove")
    expect(
      within(to)
        .getAllByRole("option")
        .map((each) => each.textContent)
        .filter((text) => text === "Groove" || text === "As drawn"),
    ).toEqual(["As drawn", "Groove"])
  })
})
