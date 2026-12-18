import {
  controlChange,
  createDefaultPatch,
  MidiFileTrack,
  noteOff,
  noteOn,
  writeMidiFile,
} from "@midiseq/core"
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { FileService } from "../../services/FileService"
import { MidiImportSession } from "../../services/MidiImportSession"
import RootStore from "../../stores/RootStore"
import { opened } from "../../test/dialogs"
import { immediateMidiImportSession, ManualTicker } from "../../test/fakes"
import { editItem, fileItem } from "../../test/menus"
import { stepName } from "../../test/names"
import { App } from "../App/App"

const interact = Object.fromEntries(
  ["click", "mouseDown", "mouseMove", "mouseUp", "keyDown"].map((key) => [
    key,
    async (...args: Parameters<typeof fireEvent.click>) => {
      await act(async () => {
        fireEvent[key as "click"](...args)
      })
    },
  ]),
) as Record<
  "click" | "mouseDown" | "mouseMove" | "mouseUp" | "keyDown",
  (...args: Parameters<typeof fireEvent.click>) => Promise<void>
>

const PPQ = 480
const note = (channel: number, key: number, start: number, length: number) => [
  { tick: start * PPQ, data: noteOn(channel, key, 100) },
  { tick: (start + length) * PPQ, data: noteOff(channel, key) },
]

/**
 * Four bars at 100: a lead in quarters on channel 1, a bass a bar at a time
 * on channel 2, drums on 10, and the lead's filter opening.
 */
const groove = (): MidiFileTrack[] => [
  {
    name: "Lead",
    events: [
      ...Array.from({ length: 16 }, (_, beat) =>
        note(1, 60 + (beat % 4) * 2, beat, 0.9),
      ).flat(),
      ...Array.from({ length: 4 }, (_, bar) => ({
        tick: bar * 4 * PPQ,
        data: controlChange(1, 74, 20 + bar * 30),
      })),
    ],
  },
  {
    name: "Bass",
    events: [36, 41, 43, 36].flatMap((key, bar) => note(2, key, bar * 4, 3.5)),
  },
  {
    name: "Drums",
    events: Array.from({ length: 16 }, (_, beat) =>
      note(10, beat % 2 === 0 ? 36 : 38, beat, 0.25),
    ).flat(),
  },
]

let rootStore: RootStore
let picked: Uint8Array

const patch = () => rootStore.sequencerStore.patch
const dialog = () => within(screen.getByRole("dialog", { name: /Import MIDI/ }))
const box = (name: string | RegExp) => dialog().getByRole("checkbox", { name })
const summary = () =>
  document.querySelector("[data-import-summary]")?.textContent

// what the preview found: its canvas says, as jsdom draws nothing
const preview = () => {
  const canvas = document.querySelector("[data-preview]") as HTMLElement
  const count = (name: string) => Number(canvas.getAttribute(`data-${name}`))
  return {
    steps: count("steps"),
    dealt: count("dealt"),
    cut: count("cut"),
    filtered: count("filtered"),
  }
}

// a file read only when the test says, to see what shows meanwhile
let hold: Promise<void> | null = null

const setup = (tracks = groove()) => {
  picked = writeMidiFile({ ppq: PPQ, bpm: 100, tracks })
  hold = null
  rootStore = new RootStore({
    requestMIDIAccess: null,
    ticker: new ManualTicker(),
    createMidiImportSession: immediateMidiImportSession,
    storage: null,
    fileService: new FileService({
      showOpenFilePicker: async () => [
        {
          getFile: async () => ({
            name: "groove.mid",
            arrayBuffer: async () => {
              await hold
              return picked.buffer
            },
          }),
        } as unknown as FileSystemFileHandle,
      ],
    }),
  })
  rootStore.sequencerStore.patch = createDefaultPatch()
  render(<App rootStore={rootStore} />)
}

const openImport = async () => {
  await interact.click(fileItem("Import MIDI…"))
  await opened(/Import MIDI/)
  await waitFor(() =>
    expect(
      document.querySelector("[data-import-status]:not(:empty)"),
    ).toBeNull(),
  )
}

beforeEach(() => {
  vi.spyOn(window, "alert").mockImplementation(() => {})
})

describe("importing MIDI", () => {
  it("keeps planning feedback in the footer so pitch changes cannot add a row above the preview", async () => {
    setup()
    await openImport()
    const plan = vi
      .spyOn(MidiImportSession.prototype, "plan")
      .mockImplementationOnce(() => new Promise(() => {}))
    try {
      const low = document.querySelector("[data-note-handle=low]") as Element
      await interact.keyDown(low, { key: "ArrowUp" })
      const status = dialog().getByText("Preparing import…")
      const button = dialog().getByRole("button", { name: "Import" })
      expect(button.parentElement).toContainElement(status)
    } finally {
      plan.mockRestore()
    }
  })

  it("keeps preview range and note filters fixed while a worker import is applying", async () => {
    setup()
    await openImport()
    let finish!: (next: ReturnType<typeof patch>) => void
    const apply = vi
      .spyOn(MidiImportSession.prototype, "apply")
      .mockImplementation(
        () =>
          new Promise((resolve) => {
            finish = resolve
          }),
      )
    const end = dialog().getByRole("slider", { name: "Import end" })
    const low = document.querySelector("[data-note-handle=low]") as Element
    const endBefore = end.getAttribute("aria-valuenow")
    const lowBefore = low.getAttribute("aria-valuenow")
    // A drag already in flight must also be frozen when applying starts.
    await interact.mouseDown(end, { clientX: 300, clientY: 20, button: 0 })
    await interact.click(dialog().getByRole("button", { name: "Import" }))
    try {
      await interact.mouseMove(document, { clientX: 250, clientY: 20 })
      await interact.mouseUp(document, { clientX: 250, clientY: 20 })
      await interact.keyDown(end, { key: "ArrowLeft" })
      await interact.keyDown(low, { key: "ArrowUp" })
      expect(end).toHaveAttribute("aria-valuenow", endBefore)
      expect(low).toHaveAttribute("aria-valuenow", lowBefore)
    } finally {
      await interact.mouseUp(document)
      await act(async () => finish(patch()))
      apply.mockRestore()
    }
  })

  it("gives the range and note handles targets of at least 24 px (2.5.8)", async () => {
    setup()
    await openImport()
    const handles = document.querySelectorAll(
      "[data-handle], [data-note-handle]",
    )
    expect(handles).toHaveLength(4)
    for (const handle of handles) {
      const target = handle.querySelector("rect") as SVGRectElement
      expect(Number(target.getAttribute("width"))).toBeGreaterThanOrEqual(24)
      expect(Number(target.getAttribute("height"))).toBeGreaterThanOrEqual(24)
    }
  })

  it("offers the file's parts and CCs, drums and CCs left out to start", async () => {
    setup()
    await openImport()
    expect(
      screen.getByRole("dialog", { name: "Import MIDI: groove.mid" }),
    ).toBeTruthy()
    expect(box("Lead · ch 1")).toBeChecked()
    expect(box("Bass · ch 2")).toBeChecked()
    expect(box("Drums · ch 10")).not.toBeChecked()
    expect(box("CC 74 · ch 1")).not.toBeChecked()
    expect(box("Take the file's tempo")).toBeChecked()
    // the lead's sixteen notes and the bass's four, four to a step
    expect(summary()).toBe("Fills steps 1–5 of 64 · 5 steps of 4 notes")
  })

  it("shows the file on a piano roll, banded by the step each note goes to", async () => {
    setup()
    await openImport()
    expect(
      screen.getByRole("img", { name: "Preview: groove.mid" }),
    ).toBeTruthy()
    // the lead's sixteen notes and the bass's four, dealt into five steps
    expect(preview()).toEqual({ steps: 5, dealt: 20, cut: 0, filtered: 0 })
  })

  it("stops playback once a file is picked", async () => {
    setup()
    rootStore.player.play()
    expect(rootStore.player.isPlaying).toBe(true)
    await openImport()
    expect(rootStore.player.isPlaying).toBe(false)
  })

  it("says it is reading the file until it can show it", async () => {
    setup()
    let release = () => {}
    hold = new Promise((resolve) => {
      release = resolve
    })
    await interact.click(fileItem("Import MIDI…"))
    const reading = () =>
      screen
        .queryAllByRole("status")
        .find((status) => status.textContent === "Reading groove.mid…")
    await waitFor(() => expect(reading()).toBeTruthy())
    expect(screen.queryByRole("dialog")).toBeNull()

    release()
    await opened(/Import MIDI/)
    await waitFor(() =>
      expect(
        document.querySelector("[data-import-status]:not(:empty)"),
      ).toBeNull(),
    )
    expect(reading()).toBeUndefined()
  })

  it("zooms and scrolls the roll from its ruler, as the envelope editor does", async () => {
    setup()
    await openImport()
    const ruler = dialog()
      .getByTitle(/^Ruler/)
      .closest("svg") as SVGSVGElement
    expect(ruler).toHaveAttribute("data-view", "0-1")

    // up zooms in around where it was pressed
    await interact.mouseDown(ruler, { clientX: 300, clientY: 10, button: 0 })
    await interact.mouseMove(document, { clientX: 300, clientY: -50 })
    await interact.mouseUp(document, { clientX: 300, clientY: -50 })
    expect(ruler.getAttribute("data-view")).not.toBe("0-1")

    // a handle drags the range, and leaves the zoom be
    const zoomed = ruler.getAttribute("data-view")
    const end = dialog().getByRole("slider", { name: "Import end" })
    await interact.mouseDown(end, { clientX: 300, clientY: 20, button: 0 })
    await interact.mouseMove(document, { clientX: 250, clientY: -40 })
    await interact.mouseUp(document, { clientX: 250, clientY: -40 })
    expect(ruler.getAttribute("data-view")).toBe(zoomed)
  })

  it("filters the notes as the MIDI input does, leaving out what it keeps out", async () => {
    setup()
    await openImport()
    // folded away while it lets everything through
    const filter = dialog().getByRole("button", { name: /MIDI filter/ })
    expect(filter).toHaveAttribute("aria-expanded", "false")
    await interact.click(filter)
    await interact.click(dialog().getByRole("button", { name: "Channel 2" }))

    // the bass is filtered out: its four notes gray, and not dealt
    expect(preview()).toEqual({ steps: 4, dealt: 16, cut: 0, filtered: 4 })
    expect(summary()).toBe("Fills steps 1–4 of 64 · 4 steps of 4 notes")
    expect(dialog().getByText(/4 notes · C2–G2 · filtered out/)).toBeTruthy()

    await interact.click(dialog().getByRole("button", { name: "Import" }))
    expect(patch().steps[0].notes).toEqual([60, 62, 64, 66])
  })

  it("starts from the MIDI input's filter", async () => {
    setup()
    rootStore.midiDeviceStore.setFilter({ noteLow: 50, transpose: 12 })
    await openImport()
    // open, since it filters something
    expect(
      dialog().getByRole("button", { name: /MIDI filter/ }),
    ).toHaveAttribute("aria-expanded", "true")
    // the bass is below the range; the lead comes an octave up
    expect(preview().filtered).toBe(4)
    await interact.click(dialog().getByRole("button", { name: "Import" }))
    expect(patch().steps[0].notes).toEqual([72, 74, 76, 78])
    // and the input's own filter is left as it was
    expect(rootStore.midiDeviceStore.filter.transpose).toBe(12)
  })

  it("counts steps for the grid as it is, and marks what doesn't fit", async () => {
    setup()
    rootStore.sequencerStore.patch = {
      ...createDefaultPatch(),
      size: 16,
    }
    await openImport()
    await interact.click(
      dialog().getByRole("button", { name: "Notes a step down" }),
    )
    await interact.click(
      dialog().getByRole("button", { name: "Notes a step down" }),
    )
    await interact.click(
      dialog().getByRole("button", { name: "Notes a step down" }),
    )
    // a note a step: twenty steps' worth for sixteen
    expect(summary()).toBe(
      "Fills steps 1–16 of 16 · 20 steps of 1 note · 4 notes don't fit",
    )
    expect(preview()).toMatchObject({ steps: 20, cut: 4 })
    // looping can't make room for them either
    await interact.click(box("Loop until the grid is full"))
    expect(preview().cut).toBe(4)
  })

  it("takes as many notes a step as chosen", async () => {
    setup()
    await openImport()
    await interact.click(
      dialog().getByRole("button", { name: "Notes a step down" }),
    )
    expect(summary()).toBe("Fills steps 1–7 of 64 · 7 steps of 3 notes")
    await interact.click(dialog().getByRole("button", { name: "Import" }))
    expect(patch().steps[0].notes).toEqual([36, 60, 62])
    expect(patch().maxNotesPerStep).toBe(3)
  })

  it("sizes the sequence as chosen, or to the steps it fills", async () => {
    setup()
    await openImport()
    await interact.click(dialog().getByRole("button", { name: "Size down" }))
    expect(summary()).toBe("Fills steps 1–5 of 63 · 5 steps of 4 notes")
    await interact.click(dialog().getByRole("button", { name: "Fit" }))
    expect(summary()).toBe("Fills steps 1–5 of 5 · 5 steps of 4 notes")
    await interact.click(dialog().getByRole("button", { name: "Import" }))
    expect(patch().size).toBe(5)
  })

  it("sets the stretch with the handles on the ruler, a bar at a time", async () => {
    setup()
    await openImport()
    const start = dialog().getByRole("slider", { name: "Import start" })
    const end = dialog().getByRole("slider", { name: "Import end" })
    await interact.keyDown(start, { key: "ArrowRight" })
    await interact.keyDown(end, { key: "ArrowLeft" })
    expect(start).toHaveAttribute("aria-valuetext", "bar 2")
    expect(end).toHaveAttribute("aria-valuetext", "bar 4")
    // the notes starting in bars 2 and 3
    expect(summary()).toBe("Fills steps 1–3 of 64 · 3 steps of 4 notes")
  })

  it("sets the stretch with steppers, for a pointer that can't drag", async () => {
    setup()
    await openImport()
    await interact.click(dialog().getByRole("button", { name: "Start bar up" }))
    await interact.click(dialog().getByRole("button", { name: "End bar down" }))
    expect(
      dialog().getByRole("slider", { name: "Import start" }),
    ).toHaveAttribute("aria-valuetext", "bar 2")
    expect(
      dialog().getByRole("slider", { name: "Import end" }),
    ).toHaveAttribute("aria-valuetext", "bar 4")
    expect(summary()).toBe("Fills steps 1–3 of 64 · 3 steps of 4 notes")
  })

  it("goes round until the grid is full, from the step chosen", async () => {
    setup()
    await openImport()
    await interact.click(dialog().getByRole("button", { name: "From step up" }))
    await interact.click(box("Loop until the grid is full"))
    expect(summary()).toBe(
      "Fills steps 2–64 of 64 · round 12.6× · 5 steps of 4 notes",
    )
  })

  it("imports as one edit, and undoes as one", async () => {
    setup()
    await openImport()
    await interact.click(box("CC 74 · ch 1"))
    await interact.click(dialog().getByRole("button", { name: "Import" }))

    expect(screen.queryByRole("dialog")).toBeNull()
    // four notes a step, in the order they play
    expect(patch().steps[0].notes).toEqual([36, 60, 62, 64])
    expect(patch().steps[1].notes).toEqual([41, 60, 62, 66])
    expect(patch().steps[0].envelopes).toMatchObject([
      { cc: 74, channel: 1, points: [{ time: 0, value: 20 }] },
    ])
    expect(patch().steps[5].notes).toEqual([])
    expect(patch().tempo).toBe(100)

    await interact.click(editItem("Undo"))
    expect(patch().steps[0].notes).toEqual([])
    expect(patch().tempo).toBe(120)
  })

  it("settles imported steps in order within the 420ms motion budget", async () => {
    setup()
    const step = (number: number) =>
      screen.getByRole("button", { name: stepName(number) })
    expect(step(1).className).not.toContain("step-land")

    await openImport()
    await interact.click(dialog().getByRole("button", { name: "Import" }))
    // The delays are read while the class is seen, in the one check: the
    // wave's class is temporary, and waitFor resolves through a timer, so
    // under a busy suite the wave could end before the next line ran.
    const [first, middle, last] = await waitFor(() => {
      expect(step(1).className).toContain("step-land")
      return [1, 33, 64].map((number) => step(number).style.animationDelay)
    })
    // The last starts 160ms in, so its 260ms motion ends at 420ms.
    expect(first).toBe("0ms")
    expect(parseFloat(middle)).toBeCloseTo((160 * 32) / 63)
    expect(last).toBe("160ms")
    // and done with once it has run
    await waitFor(() => expect(step(1).className).not.toContain("step-land"), {
      timeout: 1500,
    })
  })

  it("scrolls the scale, the preview and the options as one page, not the options in a strip", async () => {
    setup()
    await openImport()
    const page = document.querySelector("[data-import-scroll]")
    expect(page?.className).toContain("overflow-y-auto")
    for (const part of ["scale", "preview", "options"]) {
      const inside = document.querySelector(`[data-import-${part}]`)
      expect(page?.contains(inside)).toBe(true)
      // nothing in the page scrolls on its own
      expect(inside?.className).not.toContain("overflow-y-auto")
    }
    expect(box("Lead · ch 1").closest("fieldset")?.className).not.toContain(
      "overflow-y-auto",
    )
  })

  it("fills the window under the top bar, leaving the menus in view", async () => {
    setup()
    await openImport()
    const panel = screen.getByRole("dialog", { name: /Import MIDI/ })
    expect(panel.parentElement?.className).toContain("top-12")
    expect(panel.className).toContain("size-full")
  })

  it("saves an import setting changed in the dialog, and this import takes it", async () => {
    setup()
    await openImport()
    expect(box("Drums · ch 10")).not.toBeChecked()
    await interact.click(dialog().getByRole("button", { name: /MIDI Import/ }))
    const defaults = within(
      document.querySelector("[data-import-defaults]") as HTMLElement,
    )
    await interact.click(
      defaults.getByRole("checkbox", { name: "Leave out the drum channel" }),
    )
    expect(rootStore.importSettings.skipDrums).toBe(false)
    expect(box("Drums · ch 10")).toBeChecked()
    await interact.click(
      defaults.getByRole("checkbox", { name: "Bring in the file's CCs" }),
    )
    expect(rootStore.importSettings.ccs).toBe(true)
    expect(box(/^CC 74/)).toBeChecked()
  })

  it("folds the options away, saying what they come to", async () => {
    setup()
    await openImport()
    const fold = dialog().getByRole("button", { name: /^Options/ })
    expect(fold).toHaveAttribute("aria-expanded", "true")
    expect(fold).toHaveTextContent(
      "2 of 3 tracks · 0 CCs · 4 notes a step · from step 1 · 100 BPM",
    )

    await interact.click(fold)
    expect(fold).toHaveAttribute("aria-expanded", "false")
    expect(dialog().queryByRole("checkbox", { name: "Lead · ch 1" })).toBeNull()
    // folded, the choices still stand
    expect(summary()).toBe("Fills steps 1–5 of 64 · 5 steps of 4 notes")

    await interact.click(fold)
    await interact.click(box("Loop until the grid is full"))
    expect(fold).toHaveTextContent("looping")
  })

  it("shortens the roll on a short screen, to leave the options room", async () => {
    const tall = window.innerHeight
    Object.defineProperty(window, "innerHeight", {
      value: 500,
      configurable: true,
    })
    try {
      setup()
      await openImport()
      const canvas = document.querySelector("[data-preview]") as HTMLElement
      expect(canvas.style.height).toBe("140px")
    } finally {
      Object.defineProperty(window, "innerHeight", {
        value: tall,
        configurable: true,
      })
    }
  })

  it("grows the roll on a tall screen, but not on a laptop's", async () => {
    const tall = window.innerHeight
    const resize = (height: number) =>
      Object.defineProperty(window, "innerHeight", {
        value: height,
        configurable: true,
      })
    try {
      resize(1080)
      setup()
      await openImport()
      const canvas = () =>
        document.querySelector("[data-preview]") as HTMLElement
      expect(canvas().style.height).toBe("290px")
      resize(768)
      fireEvent(window, new Event("resize"))
      expect(canvas().style.height).toBe("200px")
    } finally {
      resize(tall)
    }
  })

  it("leaves the patch alone on Cancel", async () => {
    setup()
    await openImport()
    await interact.click(dialog().getByRole("button", { name: "Cancel" }))
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(patch().steps[0].notes).toEqual([])
  })

  it("says why a file can't be imported", async () => {
    setup()
    picked = new TextEncoder().encode("not a MIDI file")
    await interact.click(fileItem("Import MIDI…"))
    await waitFor(() =>
      expect(window.alert).toHaveBeenCalledWith(
        "Couldn't import that file. That isn't a MIDI file.",
      ),
    )
    expect(screen.queryByRole("dialog")).toBeNull()
  })

  it("starts from the defaults in Settings → MIDI Import", async () => {
    setup()
    await interact.click(screen.getByRole("button", { name: "Settings" }))
    const settings = within(await opened("Settings"))
    await interact.click(settings.getByRole("button", { name: "MIDI Import" }))
    await interact.click(
      settings.getByRole("checkbox", { name: "Leave out the drum channel" }),
    )
    await interact.click(
      settings.getByRole("checkbox", { name: "Bring in the file's CCs" }),
    )
    await interact.click(
      settings.getByRole("checkbox", { name: "Loop until the grid is full" }),
    )
    await interact.click(settings.getByRole("button", { name: "Close" }))

    await openImport()
    expect(box("Drums · ch 10")).toBeChecked()
    expect(box("CC 74 · ch 1")).toBeChecked()
    expect(box("Loop until the grid is full")).toBeChecked()
  })
})
