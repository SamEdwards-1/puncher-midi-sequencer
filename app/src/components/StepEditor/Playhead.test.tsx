import {
  addEnvelope,
  createDefaultPatch,
  PatchJSON,
  setStepNotes,
} from "@midiseq/core"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import RootStore from "../../stores/RootStore"
import { FakeClock, immediateStepWork, ManualTicker } from "../../test/fakes"
import { stepName } from "../../test/names"
import { App } from "../App/App"

let rootStore: RootStore
let clock: FakeClock
let ticker: ManualTicker

// jsdom has no layout, so the graph is its fallback 480 wide, inset by 6
const X = (time: number) => 6 + time * 468

const step = (number: number) =>
  screen.getByRole("button", { name: stepName(number) })
const playhead = () =>
  document.querySelector("[data-envelope-playhead]") as SVGGElement
const shownAt = () =>
  playhead().getAttribute("visibility") === "visible"
    ? Number(playhead().getAttribute("data-time"))
    : null

// how far across the graph it is drawn
const x = () =>
  Number(
    /translate\(([^ ]+) 0\)/.exec(
      playhead().getAttribute("transform") ?? "",
    )?.[1],
  )

// Audition step is remembered between visits, so it is set explicitly.
const setAudition = (on: boolean) => {
  const toggle = screen.getByRole("switch", {
    name: "Audition step",
  }) as HTMLInputElement
  if (toggle.checked !== on) {
    fireEvent.click(toggle)
  }
}

const runFor = (ms: number) =>
  act(() => {
    const end = clock.time + ms
    while (clock.time < end) {
      clock.time += 25
      ticker.tick()
    }
  })

/**
 * A quarter-note sequencer at 120 BPM, so a step lasts 500 ms, with an
 * envelope on steps 1 and 3, and `notes` on step 1; the clock starts at
 * 1000 ms. Step 1 is opened on its CC's tab.
 */
const setup = ({
  audition,
  notes = [],
}: {
  audition: boolean
  notes?: number[]
}) => {
  clock = new FakeClock()
  clock.time = 1000
  ticker = new ManualTicker()
  rootStore = new RootStore({
    requestMIDIAccess: null,
    ticker,
    now: clock.now,
    storage: null,
    stepWork: immediateStepWork(),
  })
  let patch: PatchJSON = { ...createDefaultPatch(), pace: "4th" }
  for (const index of [0, 2]) {
    patch = addEnvelope(patch, index, {
      cc: 74,
      channel: 1,
      points: [{ time: 0, value: 64 }],
    })
  }
  rootStore.sequencerStore.patch = setStepNotes(patch, 0, notes)
  render(<App rootStore={rootStore} />)
  setAudition(audition)
  fireEvent.click(step(1))
  fireEvent.click(screen.getByRole("tab", { name: "CC 74" }))
}

describe("the envelope editor's playhead", () => {
  it("is hidden while nothing sounds", () => {
    setup({ audition: false })
    expect(shownAt()).toBeNull()
  })

  it("crosses a clicked step as it sounds, then goes", async () => {
    setup({ audition: true })
    await act(async () => {})
    // the click in setup sounded step 1, and the clock hasn't moved since
    expect(shownAt()).toBe(0)
    expect(x()).toBeCloseTo(X(0))

    clock.time += 250
    await waitFor(() => expect(shownAt()).toBeCloseTo(0.5))
    expect(x()).toBeCloseTo(X(0.5))

    clock.time += 250
    await waitFor(() => expect(shownAt()).toBeNull())
  })

  it("stops drawing offscreen and comes back where the sound is now", async () => {
    // the roll's observer, called as the roll leaves and re-enters the view
    const seen: ((entries: { isIntersecting: boolean }[]) => void)[] = []
    const frames = new Map<number, FrameRequestCallback>()
    let nextFrame = 0
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      frames.set(++nextFrame, callback)
      return nextFrame
    })
    vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id))
    const drawFrame = () =>
      act(() => {
        const callbacks = [...frames.values()]
        frames.clear()
        for (const callback of callbacks) callback(clock.time)
      })
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: (typeof seen)[number]) {
          seen.push(callback)
        }
        observe() {}
        disconnect() {}
      },
    )
    try {
      setup({ audition: true })
      await act(async () => {})
      expect(shownAt()).toBe(0)
      const roll = (onscreen: boolean) =>
        act(() => {
          for (const callback of seen) {
            callback([{ isIntersecting: onscreen }])
          }
        })

      clock.time += 100
      drawFrame()
      expect(shownAt()).toBeCloseTo(0.2)
      expect(x()).toBeCloseTo(X(0.2))

      roll(false)
      clock.time += 150
      drawFrame()
      // A scheduled frame ran, but the hidden roll's drawing stayed put.
      expect(shownAt()).toBeCloseTo(0.2)
      expect(x()).toBeCloseTo(X(0.2))

      roll(true)
      expect(shownAt()).toBeCloseTo(0.5)
      clock.time += 100
      drawFrame()
      expect(shownAt()).toBeCloseTo(0.7)
      expect(x()).toBeCloseTo(X(0.7))
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it("follows the sequence from step to step, keeping the tab open", () => {
    setup({ audition: true })
    act(() => rootStore.player.play())

    // step 2 lands at 1550 ms; at 1600 it is a tenth through
    runFor(600)
    expect(step(2)).toHaveAttribute("data-selected", "true")
    expect(shownAt()).toBeCloseTo(0.1)
    expect(x()).toBeCloseTo(X(0.1))
    // step 2 has no envelope for it, but its tab is left open
    expect(screen.getByRole("tab", { name: "CC 74" })).toHaveAttribute(
      "aria-selected",
      "true",
    )

    runFor(500)
    expect(step(3)).toHaveAttribute("data-selected", "true")
    expect(screen.getByRole("tab", { name: "CC 74" })).toHaveAttribute(
      "aria-selected",
      "true",
    )
    expect(document.querySelector("[data-envelope-line]")).not.toBeNull()

    act(() => rootStore.player.stop())
    expect(shownAt()).toBeNull()
    // the step selected before Play is open again, not the last played
    expect(step(1)).toHaveAttribute("data-selected", "true")
    expect(step(3)).toHaveAttribute("data-selected", "false")
  })

  it("follows the sequence whether or not Audition step is on", () => {
    setup({ audition: false })
    act(() => rootStore.player.play())

    // step 2 lands at 1550 ms; at 1600 it is a tenth through
    runFor(600)
    expect(step(2)).toHaveAttribute("data-selected", "true")
    expect(shownAt()).toBeCloseTo(0.1)

    runFor(500)
    expect(step(3)).toHaveAttribute("data-selected", "true")
    expect(document.querySelector("[data-envelope-line]")).not.toBeNull()
    act(() => rootStore.player.stop())
  })

  it("shows the step clicked while playing once it plays", () => {
    setup({ audition: true })
    act(() => rootStore.player.play())
    runFor(100)

    // step 3, which has something in it, is queued, not sounded over the
    // sequence; an empty one would only be selected
    const preview = vi.spyOn(rootStore.player, "previewStep")
    fireEvent.click(step(3))
    expect(preview).not.toHaveBeenCalled()
    runFor(500)
    expect(step(3)).toHaveAttribute("data-selected", "true")
    act(() => rootStore.player.stop())
  })
})

describe("stopping the sequence", () => {
  const press = (name: string) =>
    fireEvent.click(screen.getByRole("button", { name }))

  it("returns the selected step to the first when stopped", () => {
    setup({ audition: false })
    // step 6 is empty, so Play starts the sequence on step 1
    fireEvent.click(step(6))
    press("Play")
    runFor(100)
    expect(rootStore.player.step).toBe(0)
    expect(step(1)).toHaveAttribute("data-selected", "true")

    press("Stop")
    expect(rootStore.player.isPlaying).toBe(false)
    expect(step(6)).toHaveAttribute("data-selected", "false")
    expect(step(1)).toHaveAttribute("data-selected", "true")
  })

  it("keeps a step selected while playing", () => {
    setup({ audition: false })
    press("Play")
    runFor(100)
    // step 8 is empty, so it is selected without being queued
    fireEvent.click(step(8))
    expect(step(8)).toHaveAttribute("data-selected", "true")
    // the editor goes on following the sequence
    runFor(500)
    expect(step(2)).toHaveAttribute("data-selected", "true")

    press("Stop")
    expect(step(1)).toHaveAttribute("data-selected", "true")
  })

  it("holds a paused sequence's step until Stop returns to step 01", () => {
    setup({ audition: false })
    fireEvent.click(step(5))
    press("Play")
    runFor(600)
    expect(step(2)).toHaveAttribute("data-selected", "true")

    press("Pause")
    runFor(1000)
    expect(rootStore.player.isPaused).toBe(true)
    expect(step(2)).toHaveAttribute("data-selected", "true")

    press("Stop")
    expect(step(1)).toHaveAttribute("data-selected", "true")
  })

  it("keeps the step selected through a press on the grid's frame", () => {
    // jsdom has no pointer capture
    const capture = HTMLElement.prototype.setPointerCapture
    HTMLElement.prototype.setPointerCapture = () => {}
    try {
      setup({ audition: false })
      fireEvent.click(step(5))
      press("Play")
      runFor(600)
      expect(step(2)).toHaveAttribute("data-selected", "true")

      // a press on the space around the steps that goes nowhere
      const frame = document.querySelector("[data-grid-frame]") as HTMLElement
      for (const type of ["pointerdown", "pointerup"]) {
        fireEvent(
          frame,
          new MouseEvent(type, { bubbles: true, clientX: 5, clientY: 5 }),
        )
      }
      // the editor goes on following, and Stop returns to step 01
      expect(step(2)).toHaveAttribute("data-selected", "true")
      press("Stop")
      expect(step(1)).toHaveAttribute("data-selected", "true")
    } finally {
      HTMLElement.prototype.setPointerCapture = capture
    }
  })
})

describe("the notes under the playhead", () => {
  const glowing = () => [...document.querySelectorAll("[data-sounding]")]

  it("glow in their voice's colour while they sound, then go", async () => {
    setup({ audition: true, notes: [60] })
    await act(async () => {})
    // the click in setup sounded step 1, its first note from the start
    await waitFor(() => expect(glowing()).toHaveLength(1))
    expect(glowing()[0]).toHaveAttribute("data-sounding", "0")
    expect(glowing()[0]).toHaveAttribute("fill", "var(--midiseq-voice-0)")

    clock.time += 500
    await waitFor(() => expect(glowing()).toHaveLength(0))
  })

  it("leave the roll be while nothing sounds", () => {
    setup({ audition: false, notes: [60] })
    expect(document.querySelectorAll("[data-note]").length).toBeGreaterThan(0)
    expect(glowing()).toHaveLength(0)
  })
})
