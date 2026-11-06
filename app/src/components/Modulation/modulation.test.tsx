import {
  addEnvelope,
  createDefaultPatch,
  ModulationJSON,
  PatchJSON,
} from "@midiseq/core"
import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import RootStore from "../../stores/RootStore"
import { choose as chooseIn, comboOptions } from "../../test/combobox"
import { frame, queryFrame } from "../../test/envelopeEditor"
import { ManualTicker } from "../../test/fakes"
import { editItem } from "../../test/menus"
import { stepName } from "../../test/names"
import { openVoice, selectVoice, voiceSettings } from "../../test/voices"
import { App } from "../App/App"

let rootStore: RootStore
let ticker: ManualTicker
let now = 0

const patch = () => rootStore.sequencerStore.patch

// jsdom has no layout, so the graph is its fallback 480 by 240, inset by 6
const X = (time: number) => 6 + time * 468
const Y = (value: number) => 6 + (1 - value / 127) * 228

// a voice's settings, in its open card
const voices = (voice = 1) => voiceSettings(voice)
// the sequencer's settings, in the row over the grid
const sequencer = () => within(screen.getByRole("group", { name: "Sequencer" }))
// by the setting alone: a modulated one's name goes on to say by which CC
const gear = (name: string) =>
  screen.getByRole("button", {
    name: (accessible) =>
      accessible === `Modulation settings: ${name}` ||
      accessible.startsWith(`Modulation settings: ${name}, `),
  })
const popover = (name: string) =>
  within(screen.getByRole("dialog", { name: `Modulation: ${name}` }))
const choose = (label: string, text: string) => {
  const select = screen.getByLabelText(label) as HTMLSelectElement
  const option = [...select.options].find((each) => each.text === text)
  fireEvent.change(select, { target: { value: option?.value } })
}
const typeInto = (label: string, text: string) => {
  const field = screen.getByLabelText(label)
  fireEvent.focus(field)
  fireEvent.change(field, { target: { value: text } })
  fireEvent.keyDown(field, { key: "Enter" })
}
const selectedTab = () =>
  screen
    .getAllByRole("tab")
    .filter((tab) => tab.getAttribute("aria-selected") === "true")
    .map((tab) => tab.textContent)
const svg = () => frame().querySelector("svg") as SVGSVGElement
const axis = () =>
  [...document.querySelectorAll("[data-axis-value]")].map(
    (each) => each.textContent,
  )

const setup = (change: (patch: PatchJSON) => PatchJSON = (each) => each) => {
  now = 0
  ticker = new ManualTicker()
  rootStore = new RootStore({
    requestMIDIAccess: null,
    ticker,
    now: () => now,
    storage: null,
  })
  rootStore.sequencerStore.patch = change({
    ...createDefaultPatch(),
    pace: "1bar",
  })
  render(<App rootStore={rootStore} />)
  // the voice, step and lane are view state and live on past a render;
  // voice 1 is open, its settings in its card
  openVoice(1)
  fireEvent.click(screen.getByRole("button", { name: stepName(5) }))
  fireEvent.click(screen.getByRole("tab", { name: "Velocity 1" }))
}

// Voice 1's pace over seven paces, 16th to 4th: CC 64 is an 8th, the
// voice's own pace.
const modulatePace = () => {
  fireEvent.click(gear("Voice 1 · Pace"))
  choose("Voice 1 · Pace From", "16th")
  choose("Voice 1 · Pace To", "4th")
  fireEvent.click(
    popover("Voice 1 · Pace").getByRole("button", { name: "Modulate" }),
  )
}

const scrolled = vi.fn()

beforeEach(() => {
  scrolled.mockClear()
  // jsdom lays nothing out, so it has no scrolling to do
  Element.prototype.scrollIntoView = scrolled
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("modulating a setting", () => {
  it.each([
    ["Notes per step", "maxNotesPerStep", "1", "4"],
  ])("creates a modulation for %s with its full range", (label, setting, from, to) => {
    setup()
    const name = `Sequencer · ${label}`
    fireEvent.click(gear(name))
    const shown = popover(name)
    expect(shown.getByLabelText(`${name} From`)).toHaveDisplayValue(from)
    expect(shown.getByLabelText(`${name} To`)).toHaveDisplayValue(to)
    fireEvent.click(shown.getByRole("button", { name: "Modulate" }))
    expect(patch().modulations).toEqual([
      expect.objectContaining({ target: { kind: "sequencer", setting } }),
    ])
    fireEvent.click(editItem("Undo"))
    expect(patch().modulations).toEqual([])
  })
  it("offers a gear beside each setting a CC can drive", () => {
    setup()
    for (const setting of [
      "Pace",
      "Gate",
      "Rule",
      "Transpose",
      "Transpose fit",
      "Instrument",
      "Channel",
    ]) {
      expect(
        voices().getByRole("button", {
          name: `Modulation settings: Voice 1 · ${setting}`,
        }),
      ).toBeInTheDocument()
    }
    // the pattern's length at the head of the dots, and Enable on the mute
    const card = within(screen.getByRole("group", { name: "Voice 1 pattern" }))
    for (const setting of ["Pattern", "Enable"]) {
      expect(
        card.getByRole("button", {
          name: `Modulation settings: Voice 1 · ${setting}`,
        }),
      ).toBeInTheDocument()
    }
    // the velocity is the voice's own
    expect(
      card.queryByRole("button", {
        name: "Modulation settings: Voice 1 · Velocity",
      }),
    ).toBeNull()
    for (const setting of ["Pace", "Notes per step"]) {
      expect(
        sequencer().getByRole("button", {
          name: `Modulation settings: Sequencer · ${setting}`,
        }),
      ).toBeInTheDocument()
    }
    // set once and left: a step moving them has no use
    for (const setting of [
      "Scale",
      "Scale tonic",
      "Recording fit",
      "Size",
      "Direction",
      "Loop",
      "Transpose",
    ]) {
      expect(
        sequencer().queryByRole("button", {
          name: `Modulation settings: Sequencer · ${setting}`,
        }),
        setting,
      ).toBeNull()
    }
    // the gear takes no part in naming its field
    expect(voices().getByLabelText("Pace")).toHaveValue("8th")
  })

  it("offers the next undefined CC, across all of the setting's values", () => {
    setup()
    fireEvent.click(gear("Voice 1 · Pace"))
    const shown = popover("Voice 1 · Pace")
    expect(shown.getByLabelText("Voice 1 · Pace CC")).toHaveValue("3")
    expect(shown.getByText("Undefined (MSB)")).toBeInTheDocument()
    expect(shown.getByLabelText("Voice 1 · Pace From")).toHaveDisplayValue(
      "32nd T",
    )
    expect(shown.getByLabelText("Voice 1 · Pace To")).toHaveDisplayValue(
      "16 Bars",
    )
    expect(shown.getByText(/24 values/)).toBeInTheDocument()
  })

  it("doesn't let From go above To, or To below From", () => {
    setup()
    modulatePace()
    const shown = popover("Voice 1 · Pace")
    const offered = (label: string) =>
      within(shown.getByLabelText(label))
        .getAllByRole("option")
        .map((option) => option.textContent)
    const from = offered("Voice 1 · Pace From")
    expect(from).toContain("16th")
    expect(from).toContain("4th")
    expect(from).not.toContain("2nd")
    const to = offered("Voice 1 · Pace To")
    expect(to).toContain("4th")
    expect(to).toContain("16th")
    expect(to).not.toContain("32nd")
  })

  it("explains nothing in a paragraph under the range", () => {
    setup()
    fireEvent.click(gear("Voice 1 · Pace"))
    expect(
      document.querySelector("[data-modulation-popover] p"),
    ).not.toBeInTheDocument()
  })

  it("skips a CC the patch already uses", () => {
    setup((each) => ({
      ...each,
      modulations: [
        {
          target: { kind: "voice", voice: 1, setting: "rule" },
          cc: 3,
          from: "nth",
          to: "fall",
        },
      ],
    }))
    fireEvent.click(gear("Voice 1 · Pace"))
    expect(screen.getByLabelText("Voice 1 · Pace CC")).toHaveValue("9")
  })

  it("drives the setting from the CC, and opens its envelope on the step in view", () => {
    setup()
    modulatePace()

    expect(patch().modulations).toEqual([
      {
        target: { kind: "voice", voice: 0, setting: "pace" },
        cc: 3,
        from: "16th",
        to: "4th",
      },
    ])
    // starting at the voice's own pace, so nothing changes yet
    expect(patch().steps[4].envelopes).toMatchObject([
      { cc: 3, channel: 1, points: [{ time: 0, value: 64 }] },
    ])
    expect(selectedTab()).toEqual(["Pace 1"])
    expect(screen.getByText("Modulates Voice 1 · Pace")).toBeInTheDocument()
    expect(scrolled).toHaveBeenCalledWith({ block: "nearest" })
    // lit, now it is modulated
    expect(gear("Voice 1 · Pace")).toHaveAttribute("data-modulated", "true")
    expect(gear("Voice 1 · Pace")).toHaveAttribute("title", "Modulated by CC 3")
    // and says so in its name, not only its fill and title
    expect(gear("Voice 1 · Pace")).toHaveAccessibleName(
      "Modulation settings: Voice 1 · Pace, modulated by CC 3",
    )
  })

  it("names the setting's values down the envelope's side", () => {
    setup()
    modulatePace()
    expect(axis()).toEqual([
      "16th",
      "8th T",
      "16th D",
      "8th",
      "4th T",
      "8th D",
      "4th",
    ])
    // and the setting's own value, which a step without the envelope plays
    expect(svg().querySelector("[data-own-value]")).toHaveAttribute(
      "data-own-value",
      "64",
    )
  })

  it("keeps the axis at its width, its names reaching over the roll", () => {
    setup()
    modulatePace()
    // the keys share the voice lanes' fixed gutter; long names do not
    // widen the axis or shrink the roll
    const roll = document.querySelector("[data-roll] > div") as HTMLElement
    expect(roll.style.gridTemplateColumns).toBe("57px minmax(0, 1fr) 36px")
    for (const name of document.querySelectorAll("[data-axis-value]")) {
      expect(name).toHaveClass("pointer-events-none", "right-0")
    }
  })

  it("snaps the envelope's points to the setting's values", () => {
    setup()
    modulatePace()
    fireEvent.mouseDown(svg(), {
      clientX: X(0),
      clientY: Y(64),
      button: 0,
      detail: 1,
    })
    fireEvent.mouseMove(document, { clientX: X(0), clientY: Y(30) })
    fireEvent.mouseUp(document, { clientX: X(0), clientY: Y(30) })
    // 30 lies nearest the 8th T's 21
    expect(patch().steps[4].envelopes[0].points).toEqual([
      { time: 0, value: 21 },
    ])
  })

  it("reads a value out by name", () => {
    setup()
    modulatePace()
    fireEvent.mouseMove(svg(), { clientX: X(0), clientY: Y(64) })
    expect(svg().querySelector("[data-envelope-label]")).toHaveAttribute(
      "data-envelope-label",
      "8th",
    )
  })

  it("changes as it is edited once it drives the setting, its envelopes kept where they were", () => {
    setup()
    modulatePace()
    // the popover stays open: 16th to 8th now, where the 8th is the last
    choose("Voice 1 · Pace To", "8th")
    expect(patch().modulations[0].to).toBe("8th")
    expect(patch().steps[4].envelopes[0].points).toEqual([
      { time: 0, value: 127 },
    ])
    expect(axis()).toEqual(["16th", "8th T", "16th D", "8th"])
  })

  it("won't drive two settings from one CC", () => {
    setup()
    modulatePace()
    fireEvent.click(gear("Voice 1 · Gate"))
    typeInto("Voice 1 · Gate CC", "3")
    const shown = popover("Voice 1 · Gate")
    expect(shown.getByRole("alert")).toHaveTextContent(
      "CC 3: Already modulates Voice 1 · Pace",
    )
    expect(shown.getByRole("button", { name: "Modulate" })).toBeDisabled()
  })

  it("takes a new modulation and its envelope back in one undo", () => {
    setup()
    modulatePace()
    fireEvent.click(editItem("Undo"))
    expect(patch().modulations).toEqual([])
    expect(patch().steps[4].envelopes).toEqual([])
  })

  it("stops, leaving its envelopes as CCs", () => {
    setup()
    modulatePace()
    fireEvent.click(
      popover("Voice 1 · Pace").getByRole("button", { name: "Remove" }),
    )
    expect(patch().modulations).toEqual([])
    expect(patch().steps[4].envelopes).toHaveLength(1)
    expect(gear("Voice 1 · Pace")).toHaveAttribute("data-modulated", "false")
    expect(screen.getByRole("tab", { name: "CC 3" })).toBeInTheDocument()
  })

  it("shows a modulated setting's envelope on another step, from its gear", () => {
    setup()
    modulatePace()
    fireEvent.click(screen.getByRole("button", { name: stepName(9) }))
    fireEvent.click(
      popover("Voice 1 · Pace").getByRole("button", {
        name: "Show on step 9",
      }),
    )
    expect(patch().steps[8].envelopes).toMatchObject([
      { cc: 3, points: [{ time: 0, value: 64 }] },
    ])
  })
})

describe("taking a modulation away in the envelope editor", () => {
  const removeCC = () => screen.getByRole("button", { name: "Clear all" })

  it("takes the modulation with the last envelope for its CC", () => {
    setup()
    modulatePace()
    // the popover is still open, and says where the CC is
    const shown = popover("Voice 1 · Pace")
    expect(shown.getByText("On step 5")).toBeInTheDocument()
    expect(removeCC()).toHaveAttribute(
      "title",
      "Remove CC, and the modulation of Voice 1 · Pace",
    )

    fireEvent.click(removeCC())
    expect(patch().steps[4].envelopes).toEqual([])
    expect(patch().modulations).toEqual([])
    // the popover follows, offering the setting its CC afresh
    expect(shown.getByRole("button", { name: "Modulate" })).toBeInTheDocument()
    expect(shown.getByLabelText("Voice 1 · Pace CC")).toHaveValue("3")
    // and once it is shut, the gear hides again until its label is hovered
    fireEvent.keyDown(window, { key: "Escape" })
    expect(gear("Voice 1 · Pace")).toHaveAttribute("data-modulated", "false")
    expect(gear("Voice 1 · Pace").className).toContain("opacity-0")

    // one undo brings both back
    fireEvent.click(editItem("Undo"))
    expect(patch().modulations).toHaveLength(1)
    expect(patch().steps[4].envelopes).toHaveLength(1)
  })

  it("keeps the modulation while another step has its envelope", () => {
    setup()
    modulatePace()
    fireEvent.click(screen.getByRole("button", { name: stepName(9) }))
    fireEvent.click(
      popover("Voice 1 · Pace").getByRole("button", {
        name: "Show on step 9",
      }),
    )
    expect(
      popover("Voice 1 · Pace").getByText("On steps 5, 9"),
    ).toBeInTheDocument()
    expect(removeCC()).toHaveAttribute("title", "Remove CC")

    fireEvent.click(removeCC())
    expect(patch().modulations).toHaveLength(1)
    expect(gear("Voice 1 · Pace")).toHaveAttribute("data-modulated", "true")
    expect(popover("Voice 1 · Pace").getByText("On step 5")).toBeInTheDocument()
  })
})

describe("a modulated setting while the sequence plays", () => {
  // Voice 1's pace, 4th to 16th on CC 3, which the first step holds at a
  // 4th; the voice's own pace is an 8th. A bar a step, at 120: two seconds.
  const PACE_BY_CC: ModulationJSON = {
    target: { kind: "voice", voice: 0, setting: "pace" },
    cc: 3,
    from: "16th",
    to: "4th",
  }
  const modulated = (each: PatchJSON): PatchJSON => {
    const next = addEnvelope({ ...each, modulations: [PACE_BY_CC] }, 0, {
      cc: 3,
      channel: 1,
      points: [{ time: 0, value: 127 }],
    })
    next.steps[0].notes = [60]
    next.steps[1].notes = [64]
    return next
  }
  const pace = (voice = 1) => voices(voice).getByLabelText("Pace")
  const live = (control: HTMLElement) =>
    control.closest("[data-live]")?.getAttribute("data-live")
  const play = () => act(() => rootStore.player.play())
  const playFor = (ms: number) =>
    act(() => {
      const end = now + ms
      while (now < end) {
        now += 25
        ticker.tick()
      }
    })

  it("shows the value the sounding step's envelope has it at", () => {
    setup(modulated)
    expect(pace()).toHaveDisplayValue("8th")
    expect(live(pace())).toBe("false")

    play()
    playFor(100)
    expect(pace()).toHaveDisplayValue("4th")
    expect(live(pace())).toBe("true")

    // the second step leaves the setting its own
    playFor(2000)
    expect(pace()).toHaveDisplayValue("8th")
    expect(live(pace())).toBe("false")

    act(() => rootStore.player.stop())
    expect(pace()).toHaveDisplayValue("8th")
  })

  it("shows its own value, the one it changes, while it is pointed at or used", () => {
    setup(modulated)
    play()
    playFor(100)

    fireEvent.mouseEnter(pace())
    expect(pace()).toHaveDisplayValue("8th")
    expect(live(pace())).toBe("false")
    chooseIn(pace(), "16th")
    expect(patch().voices[0].pace).toBe("16th")
    fireEvent.mouseLeave(pace())
    expect(pace()).toHaveDisplayValue("4th")

    // focused, as from the keyboard, it is the setting's own again
    act(() => pace().focus())
    expect(pace()).toHaveDisplayValue("16th")
    act(() => pace().blur())
    expect(pace()).toHaveDisplayValue("4th")

    // its label, and its gear, leave it showing the step's
    fireEvent.mouseEnter(voices().getByText("Pace"))
    expect(pace()).toHaveDisplayValue("4th")
    fireEvent.click(gear("Voice 1 · Pace"))
    expect(pace()).toHaveDisplayValue("4th")
  })

  it("shows another voice's settings as they are, and follows the voice shown", () => {
    setup(modulated)
    play()
    playFor(100)
    openVoice(2)
    expect(pace(2)).toHaveDisplayValue("8th")
    expect(live(pace(2))).toBe("false")
    openVoice(1)
    expect(pace()).toHaveDisplayValue("4th")
  })
})

describe("modulating an action", () => {
  const grid = () => within(screen.getByRole("region", { name: "Grid" }))
  // the row's button: the title bar's icons are out of reach at the top
  const action = (name: string) => grid().getByRole("button", { name })
  const icons = () =>
    document.querySelector("[data-action-icons]") as HTMLElement

  it("offers a gear on each action's button under the grid, and on the title bar's icons", () => {
    setup()
    for (const name of [
      "Actions · Hold",
      "Voice 1 · Sync",
      "Actions · Flip",
      "Actions · Transpose",
    ]) {
      expect(
        grid().getByRole("button", { name: `Modulation settings: ${name}` }),
      ).toBeInTheDocument()
    }
    expect(
      within(icons()).queryAllByRole("button", {
        name: /Modulation settings/,
        hidden: true,
      }),
    ).toHaveLength(4)
  })

  it("turns an action on or off on the steps with its CC, starting off", () => {
    setup()
    fireEvent.click(gear("Actions · Flip"))
    const shown = popover("Actions · Flip")
    expect(shown.getByLabelText("Actions · Flip From")).toHaveDisplayValue(
      "Off",
    )
    expect(shown.getByLabelText("Actions · Flip To")).toHaveDisplayValue("On")
    expect(shown.getByText(/2 values/)).toBeInTheDocument()
    fireEvent.click(shown.getByRole("button", { name: "Modulate" }))

    expect(patch().modulations).toEqual([
      {
        target: { kind: "action", setting: "flip" },
        cc: 3,
        from: false,
        to: true,
      },
    ])
    // the step in the editor is given the envelope, off until drawn on
    expect(patch().steps[4].envelopes).toMatchObject([
      { cc: 3, points: [{ time: 0, value: 0 }] },
    ])
    expect(selectedTab()).toEqual(["Flip"])
    expect(axis()).toEqual(["Off", "On"])
    expect(gear("Actions · Flip")).toHaveAttribute("data-modulated", "true")
  })

  it("keeps a modulated gear from fading into the page: the voice's colour, or the selected step's", () => {
    setup((each) => ({
      ...each,
      modulations: [
        {
          target: { kind: "voice", voice: 0, setting: "rule" },
          cc: 3,
          from: "nth",
          to: "up",
        },
        {
          target: { kind: "sequencer", setting: "pace" },
          cc: 9,
          from: "4th",
          to: "1bar",
        },
        {
          target: { kind: "action", setting: "flip" },
          cc: 14,
          from: false,
          to: true,
        },
      ],
    }))
    // the colours count from 0: Voice 1's is voice-0
    expect(gear("Voice 1 · Rule").style.color).toBe("var(--midiseq-voice-0)")
    for (const name of ["Sequencer · Pace", "Actions · Flip"]) {
      expect(gear(name).style.color).toBe(
        "var(--midiseq-step-ring, var(--midiseq-step-selected, var(--midiseq-theme)))",
      )
    }
    // one not modulated keeps the quiet colour
    expect(gear("Voice 1 · Pace").style.color).toBe("")
  })

  it("keeps a gear right after its setting's name, the name in the gear's colour when modulated", () => {
    setup((each) => ({
      ...each,
      modulations: [
        {
          target: { kind: "voice", voice: 0, setting: "rule" },
          cc: 3,
          from: "nth",
          to: "up",
        },
      ],
    }))
    const name = (setting: string) =>
      gear(setting).previousElementSibling as HTMLElement
    expect(name("Voice 1 · Rule")).toHaveTextContent("Rule")
    expect(name("Voice 1 · Rule").style.color).toBe("var(--midiseq-voice-0)")
    expect(name("Voice 1 · Pace")).toHaveTextContent("Pace")
    expect(name("Voice 1 · Pace").style.color).toBe("")
    expect(name("Sequencer · Pace")).toHaveTextContent("Pace")
  })

  it("gives Sync to the voice selected, so each voice has its own", () => {
    setup()
    fireEvent.click(gear("Voice 1 · Sync"))
    fireEvent.click(
      popover("Voice 1 · Sync").getByRole("button", { name: "Modulate" }),
    )
    expect(patch().modulations[0].target).toEqual({
      kind: "action",
      setting: "sync",
      voice: 0,
    })
    expect(selectedTab()).toEqual(["Sync 1"])

    // Voice 2's is another, not yet modulated, on a CC of its own
    selectVoice(2)
    expect(gear("Voice 2 · Sync")).toHaveAttribute("data-modulated", "false")
    fireEvent.click(gear("Voice 2 · Sync"))
    expect(
      popover("Voice 2 · Sync").getByLabelText("Voice 2 · Sync CC"),
    ).toHaveValue("9")
  })

  describe("while the sequence plays", () => {
    // Hold on CC 3, which the first step has on
    const hung = (each: PatchJSON): PatchJSON => {
      const next = addEnvelope(
        {
          ...each,
          modulations: [
            {
              target: { kind: "action", setting: "hold" },
              cc: 3,
              from: false,
              to: true,
            },
          ],
        },
        0,
        { cc: 3, channel: 1, points: [{ time: 0, value: 127 }] },
      )
      next.steps[0].notes = [60]
      next.steps[1].notes = [64]
      return next
    }
    const live = (button: HTMLElement) => button.getAttribute("data-live")

    it("shows the action as the sounding step has it, and the button's own while pointed at", () => {
      setup(hung)
      // closed, so its dot's Hold isn't the action's
      selectVoice(1)
      const hold = action("Hold")
      expect(live(hold)).toBe("false")

      act(() => rootStore.player.play())
      act(() => {
        for (let tick = 0; tick < 4; tick++) {
          now += 25
          ticker.tick()
        }
      })
      expect(live(hold)).toBe("true")
      expect(hold.className).toContain("bg-envelope")
      // the title bar's icon shows it too, its name then saying so (#298)
      expect(
        within(icons()).getByRole("button", {
          name: /^Hold(,|$)/,
          hidden: true,
        }),
      ).toHaveAttribute("data-live", "true")

      fireEvent.mouseEnter(hold)
      expect(live(hold)).toBe("false")
      expect(hold.className).not.toContain("bg-theme")
      fireEvent.mouseLeave(hold)
      expect(live(hold)).toBe("true")

      act(() => rootStore.player.stop())
      expect(live(hold)).toBe("false")
    })
  })
})

describe("the sequencer's scale", () => {
  it("offers the ten scales, and chromatic last", () => {
    setup()
    // with no notes, nothing found in them heads the list; chromatic, no
    // scale at all, ends it
    const names = comboOptions(sequencer().getByLabelText("Scale"))
    expect(names.map((option) => option.textContent)).toEqual([
      "major",
      "minor",
      "dorian",
      "phrygian",
      "lydian",
      "mixolydian",
      "harmonic minor",
      "major pentatonic",
      "minor pentatonic",
      "minor blues",
      "Chromatic",
    ])
  })
})

describe("on a phone", () => {
  it("brings the envelope editor forward from the Sequence sheet", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: Number(/min-width: (\d+)px/.exec(query)?.[1] ?? 0) <= 375,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    rootStore = new RootStore({
      requestMIDIAccess: null,
      ticker: new ManualTicker(),
      storage: null,
    })
    rootStore.sequencerStore.patch = createDefaultPatch()
    render(<App rootStore={rootStore} />)
    fireEvent.click(
      screen.getByRole("button", { name: /^Sequencer settings:/ }),
    )
    expect(queryFrame()).toBeNull()

    fireEvent.click(gear("Sequencer · Pace"))
    fireEvent.click(screen.getByRole("button", { name: "Modulate" }))

    // the sheet goes with the grid's tab
    expect(
      screen.queryByRole("dialog", { name: "Sequencer settings" }),
    ).toBeNull()
    expect(screen.getByRole("tab", { name: "Step" })).toHaveAttribute(
      "aria-selected",
      "true",
    )
    expect(screen.getByRole("tab", { name: "Seq pace" })).toHaveAttribute(
      "aria-selected",
      "true",
    )
    expect(scrolled).toHaveBeenCalled()
  })
})
