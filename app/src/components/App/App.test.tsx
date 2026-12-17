import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import RootStore from "../../stores/RootStore"
import { opened } from "../../test/dialogs"
import { ManualTicker } from "../../test/fakes"
import { stepName } from "../../test/names"
import { openVoice } from "../../test/voices"
import * as avatarGenerator from "../SequenceGrid/stepAvatar"
import { App } from "./App"

const createStore = () =>
  new RootStore({ requestMIDIAccess: null, ticker: new ManualTicker() })

describe("App", () => {
  it("opens the edited Afterglow with violin holds and CC automation but without avatars on first use", () => {
    const store = createStore()
    render(<App rootStore={store} />)
    const { patch } = store.sequencerStore
    expect(patch.name).toBe("Bitter Flare • Afterglow")
    expect(patch.tempo).toBe(112)
    expect(patch.steps.flatMap((step) => step.envelopes)).toHaveLength(80)
    expect(patch.steps[7].jump.dest).toBe(12)
    expect(patch.voices.map((voice) => voice.program)).toEqual([27, 33, 4, 40])
    expect(
      patch.voices[3].pattern.slice(0, 8).map((dot) => dot.articulation),
    ).toEqual(["none", "none", "none", "hold", "none", "none", "none", "hold"])
    expect(document.querySelectorAll(".ds-step-avatar")).toHaveLength(0)
  })

  it("keeps the swatch pane inside the shrinking sequence frame above the editors", () => {
    render(<App rootStore={createStore()} />)
    const pane = screen.getByRole("complementary", { name: "Chords" })
    expect(pane.closest("[data-grid-frame]")).not.toBeNull()
  })

  it("starts the swatch pane closed even on wide screens", () => {
    localStorage.removeItem("midiseq.tileSwatches")
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("min-width"),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))
    try {
      render(<App rootStore={createStore()} />)
      expect(screen.getByRole("button", { name: "Chords" })).toHaveAttribute(
        "aria-expanded",
        "false",
      )
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it("enables grid avatars on every swatch opening and allows turning them off while open", () => {
    localStorage.setItem("midiseq.stepAvatars", "false")
    localStorage.setItem("midiseq.tileSwatches", "false")
    render(<App rootStore={createStore()} />)
    const toggle = screen.getByRole("button", { name: "Chords" })
    const avatars = screen.getByRole("checkbox", { name: "Step avatars" })
    expect(toggle.querySelector("svg")?.innerHTML).toBe(
      avatars.closest("label")?.querySelector("svg")?.innerHTML,
    )
    expect(avatars).not.toBeChecked()
    fireEvent.click(toggle)
    expect(avatars).toBeChecked()
    fireEvent.click(avatars)
    expect(avatars).not.toBeChecked()
    fireEvent.click(toggle)
    expect(avatars).not.toBeChecked()
    fireEvent.click(toggle)
    expect(avatars).toBeChecked()
    fireEvent.click(toggle)
    expect(avatars).toBeChecked()
    fireEvent.click(avatars)
  })

  it("groups swatches by color and selects steps independently of grid avatars", () => {
    render(<App rootStore={createStore()} />)
    const toggle = screen.getByRole("button", { name: "Chords" })
    if (toggle.getAttribute("aria-expanded") === "false")
      fireEvent.click(toggle)
    const pane = screen.getByRole("complementary", { name: "Chords" })
    fireEvent.click(screen.getByRole("checkbox", { name: "Step avatars" }))
    const groups = within(pane).getAllByRole("group")
    expect(groups.length).toBeGreaterThan(1)
    const colors = groups.map((group) => {
      const fills = [...group.querySelectorAll("path")].map((path) =>
        path.getAttribute("fill"),
      )
      expect(new Set(fills).size).toBe(1)
      return fills[0]
    })
    expect(new Set(colors).size).toBe(groups.length)
    fireEvent.click(
      within(pane).getByRole("button", { name: "Select tile 04" }),
    )
    expect(screen.getByRole("button", { name: stepName(4) })).toHaveAttribute(
      "aria-pressed",
      "true",
    )
    expect(document.querySelectorAll(".ds-step-avatar")).toHaveLength(0)
    fireEvent.click(toggle)
    expect(within(pane).queryByRole("group")).toBeNull()
  })

  it("keeps the swatch pane as it was left after a reload", () => {
    localStorage.removeItem("midiseq.tileSwatches")
    const toggle = () => screen.getByRole("button", { name: "Chords" })
    const first = render(<App rootStore={createStore()} />)
    const was = toggle().getAttribute("aria-expanded")
    fireEvent.click(toggle())
    const left = toggle().getAttribute("aria-expanded")
    expect(left).not.toBe(was)
    first.unmount()
    render(<App rootStore={createStore()} />)
    expect(toggle()).toHaveAttribute("aria-expanded", left)
    fireEvent.click(toggle())
  })

  it("draws only the edited step's tile again, not every tile", () => {
    const store = createStore()
    render(<App rootStore={store} />)
    const toggle = screen.getByRole("button", { name: "Chords" })
    if (toggle.getAttribute("aria-expanded") === "false")
      fireEvent.click(toggle)
    const drawn = vi.spyOn(avatarGenerator, "stepAvatar")
    try {
      act(() => {
        const { patch } = store.sequencerStore
        store.sequencerStore.patch = {
          ...patch,
          steps: patch.steps.map((step, index) =>
            index === 2 ? { ...step, notes: [61] } : step,
          ),
        }
      })
      expect(drawn).toHaveBeenCalledTimes(1)
    } finally {
      drawn.mockRestore()
      fireEvent.click(toggle)
    }
  })

  it("renders the sequencer editor layout", () => {
    render(<App rootStore={createStore()} />)

    expect(screen.getByRole("banner")).toBeInTheDocument()
    expect(screen.getByRole("group", { name: "Sequencer" })).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "Jump rule" }),
    ).toBeInTheDocument()
    expect(screen.getByRole("region", { name: "Grid" })).toBeInTheDocument()
    expect(screen.getByRole("region", { name: "Patterns" })).toBeInTheDocument()
    for (const action of ["Hold", "Sync", "Flip", "Transpose"]) {
      expect(screen.getByRole("button", { name: action })).toBeInTheDocument()
    }
    // the first patch, Afterglow, has a grid of 16 steps
    expect(
      screen.getByRole("button", { name: stepName(16) }),
    ).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: stepName(17) })).toBeNull()
  })

  it("has a main landmark, an h1, and a heading on each panel", () => {
    render(<App rootStore={createStore()} />)
    const main = screen.getByRole("main")
    expect(
      within(main).getByRole("heading", { level: 1, name: "Puncher" }),
    ).toBeInTheDocument()
    for (const panel of ["Grid", "Patterns"]) {
      expect(
        within(screen.getByRole("region", { name: panel })).getByRole(
          "heading",
          { level: 2, name: panel },
        ),
      ).toBeInTheDocument()
    }
  })

  it("names a voice's head by what it shows first, so it can be spoken", () => {
    render(<App rootStore={createStore()} />)
    // Afterglow's first voice
    const head = screen.getByRole("button", { name: /^1 .+, select voice$/ })
    const shown = head.textContent ?? ""
    expect(head).toHaveAccessibleName(
      `${shown.replace(/^1/, "1 ")}, select voice`,
    )
  })

  it("plays, pauses and plays on, and stops", () => {
    const rootStore = createStore()
    render(<App rootStore={rootStore} />)
    const audition = () => screen.getByRole("switch", { name: "Audition step" })
    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "Play" }))
    expect(rootStore.player.isPlaying).toBe(true)
    // Stop comes in to Pause's left
    const pause = screen.getByRole("button", { name: "Pause" })
    const stop = screen.getByRole("button", { name: "Stop" })
    expect(stop.compareDocumentPosition(pause)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
    expect(audition()).toBeDisabled()

    fireEvent.click(pause)
    expect(rootStore.player.isPaused).toBe(true)
    expect(screen.getByRole("button", { name: "Stop" })).toBeInTheDocument()
    // still no auditioning until it is stopped
    expect(audition()).toBeDisabled()

    fireEvent.click(screen.getByRole("button", { name: "Play" }))
    expect(rootStore.player.isPaused).toBe(false)
    expect(rootStore.player.isPlaying).toBe(true)

    fireEvent.click(screen.getByRole("button", { name: "Stop" }))
    expect(rootStore.player.isPlaying).toBe(false)
    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull()
    expect(audition()).toBeEnabled()
  })

  it("plays the step selected from Step, until the sequence plays", () => {
    const rootStore = createStore()
    render(<App rootStore={rootStore} />)
    const previewStep = vi.spyOn(rootStore.player, "previewStep")
    const playStep = () => screen.getByRole("button", { name: "Step" })

    fireEvent.click(screen.getByRole("button", { name: stepName(3) }))
    previewStep.mockClear()
    fireEvent.click(playStep())
    expect(previewStep).toHaveBeenCalledWith(2)

    fireEvent.click(screen.getByRole("button", { name: "Play" }))
    expect(playStep()).toBeDisabled()
  })

  it("records what is played on the chosen step", () => {
    const rootStore = createStore()
    render(<App rootStore={rootStore} />)

    fireEvent.click(screen.getByRole("button", { name: "Record" }))
    fireEvent.click(screen.getByRole("button", { name: stepName(3) }))

    act(() => {
      for (const note of [60, 64, 67, 71]) {
        rootStore.midiInput.handleMessage([0x90, note, 100])
        rootStore.midiInput.handleMessage([0x80, note, 0])
      }
    })

    expect(rootStore.sequencerStore.patch.steps[2].notes).toEqual([
      60, 64, 67, 71,
    ])
    // the step is full, so recording moves on to the next one
    expect(rootStore.recorder.target).toBe(3)
  })

  it("asks for MIDI access when the app starts, and again on request", async () => {
    let attempts = 0
    const rootStore = new RootStore({
      ticker: new ManualTicker(),
      requestMIDIAccess: async () => {
        attempts++
        throw new Error("Permission denied")
      },
    })
    await act(async () => {
      rootStore.init()
    })
    expect(attempts).toBe(1)

    render(<App rootStore={rootStore} />)
    fireEvent.click(screen.getByRole("button", { name: "Settings" }))
    await opened("Settings")
    fireEvent.click(screen.getByRole("button", { name: "MIDI" }))
    expect(screen.getByText(/Permission denied/)).toBeInTheDocument()

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Try again" }))
    })
    expect(attempts).toBe(2)
    rootStore.dispose()
  })

  it("closes a menu on a click elsewhere, or on Escape", () => {
    render(<App rootStore={createStore()} />)
    const file = screen.getByRole("button", { name: "File" })

    fireEvent.click(file)
    expect(screen.getByRole("menu", { name: "File" })).toBeInTheDocument()
    fireEvent.pointerDown(document.body)
    expect(screen.queryByRole("menu", { name: "File" })).toBeNull()

    fireEvent.click(file)
    // from the item the menu focuses as it opens, where a key press lands
    fireEvent.keyDown(document.activeElement as Element, { key: "Escape" })
    expect(screen.queryByRole("menu", { name: "File" })).toBeNull()
  })

  it("drags a typed-in number up and down, as one undo", () => {
    const rootStore = createStore()
    render(<App rootStore={rootStore} />)
    const initialTempo = rootStore.sequencerStore.patch.tempo
    const tempo = screen.getByRole("spinbutton", { name: "Tempo" })

    vi.useFakeTimers({ toFake: ["performance"] })
    try {
      // slowly, ten pixels a step
      fireEvent.mouseDown(tempo, { button: 0, clientY: 100 })
      vi.advanceTimersByTime(200)
      fireEvent.mouseMove(document, { clientY: 90 })
      vi.advanceTimersByTime(200)
      fireEvent.mouseMove(document, { clientY: 80 })
      fireEvent.mouseUp(document, { clientY: 80 })
      expect(rootStore.sequencerStore.patch.tempo).toBe(initialTempo + 2)
      expect(document.activeElement).not.toBe(tempo)

      // quickly, far past the bottom
      fireEvent.mouseDown(tempo, { button: 0, clientY: 100 })
      vi.advanceTimersByTime(20)
      fireEvent.mouseMove(document, { clientY: 400 })
      fireEvent.mouseUp(document, { clientY: 400 })
      expect(rootStore.sequencerStore.patch.tempo).toBe(20)
    } finally {
      vi.useRealTimers()
    }

    rootStore.history.undo()
    expect(rootStore.sequencerStore.patch.tempo).toBe(initialTempo + 2)
    rootStore.history.undo()
    expect(rootStore.sequencerStore.patch.tempo).toBe(initialTempo)
  })

  it("drags a number off its limit a few pixels at a time, the mouse hidden meanwhile", () => {
    const rootStore = createStore()
    // the first voice's pattern at its longest
    const { patch } = rootStore.sequencerStore
    rootStore.sequencerStore.patch = {
      ...patch,
      voices: patch.voices.map((voice, index) =>
        index === 0 ? { ...voice, patternLength: 16 } : voice,
      ),
    }
    render(<App rootStore={rootStore} />)
    // at the head of the open voice's dots
    openVoice(1)
    const pattern = screen.getByRole("spinbutton", { name: "Pattern" })
    const dragging = () => "midiseqDragging" in document.documentElement.dataset
    expect(rootStore.sequencerStore.patch.voices[0].patternLength).toBe(16)

    vi.useFakeTimers({ toFake: ["performance"] })
    try {
      fireEvent.mouseDown(pattern, { button: 0, clientY: 100 })
      // slowly down, two pixels a move, as a hand does
      for (let y = 102; y <= 124; y += 2) {
        vi.advanceTimersByTime(100)
        fireEvent.mouseMove(document, { clientY: y })
      }
      expect(dragging()).toBe(true)
      fireEvent.mouseUp(document, { clientY: 124 })
    } finally {
      vi.useRealTimers()
    }

    expect(rootStore.sequencerStore.patch.voices[0].patternLength).toBe(14)
    expect(dragging()).toBe(false)
  })

  it("types a plain number in, as a whole number", () => {
    const rootStore = createStore()
    render(<App rootStore={rootStore} />)
    const transpose = within(
      screen.getByRole("group", { name: "Sequencer" }),
    ).getByRole("spinbutton", { name: "Transpose" })

    const type = (text: string) => {
      fireEvent.focus(transpose)
      fireEvent.change(transpose, { target: { value: text } })
      fireEvent.keyDown(transpose, { key: "Enter" })
    }
    type("-7")
    expect(rootStore.sequencerStore.patch.transposeAmt).toBe(-7)
    type("6.6")
    expect(rootStore.sequencerStore.patch.transposeAmt).toBe(7)
    // within its limits
    type("30")
    expect(rootStore.sequencerStore.patch.transposeAmt).toBe(24)
  })

  it("focuses a typed-in number on a press that doesn't move", () => {
    render(<App rootStore={createStore()} />)
    const tempo = screen.getByRole("spinbutton", { name: "Tempo" })

    fireEvent.mouseDown(tempo, { button: 0, clientY: 100 })
    fireEvent.mouseUp(document, { clientY: 100 })
    expect(document.activeElement).toBe(tempo)
  })

  it("explains when Web MIDI is unavailable", async () => {
    render(<App rootStore={createStore()} />)
    fireEvent.click(screen.getByRole("button", { name: "Settings" }))
    const settings = await opened("Settings")
    fireEvent.click(screen.getByRole("button", { name: "MIDI" }))
    // the toast says so too, over the app
    expect(
      within(settings).getByText(/This browser doesn't support Web MIDI/),
    ).toBeInTheDocument()
  })
})
