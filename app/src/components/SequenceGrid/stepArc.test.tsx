import { createDefaultPatch } from "@midiseq/core"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import RootStore from "../../stores/RootStore"
import { FakeClock, immediateStepWork, ManualTicker } from "../../test/fakes"
import { stepName } from "../../test/names"
import { App } from "../App/App"

let rootStore: RootStore
let clock: FakeClock
let ticker: ManualTicker

const step = (number: number) =>
  screen.getByRole("button", { name: stepName(number) })
// the grid's own: the toolbar's copy of the selected step draws one as well
const arcs = () =>
  document.querySelectorAll<SVGElement>('[aria-label^="Step "] [data-step-arc]')
const progress = () => Number(arcs()[0]?.dataset.progress)

const runFor = (ms: number) =>
  act(() => {
    const end = clock.time + ms
    while (clock.time < end) {
      clock.time += 25
      ticker.tick()
    }
  })

// A quarter-note sequencer at 120 BPM, so a step lasts 500 ms, looping over
// the whole grid though it is empty; the clock starts at 1000 ms.
const setup = () => {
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
  rootStore.sequencerStore.patch = {
    ...createDefaultPatch(),
    pace: "4th",
    loop: { mode: "custom", end: 15 },
  }
  render(<App rootStore={rootStore} />)
}

describe("the playing step's arc", () => {
  it("permutes only the sounding shape by step number and phase without recoloring", async () => {
    localStorage.setItem("midiseq.stepAvatars", "true")
    localStorage.setItem("midiseq.avatarDance", "true")
    try {
      setup()
      act(() => {
        const patch = rootStore.sequencerStore.patch
        rootStore.sequencerStore.patch = {
          ...patch,
          steps: patch.steps.map((item) => ({ ...item, notes: [60] })),
        }
      })
      const avatar = (n: number) => step(n).querySelector(".ds-step-avatar")
      const shape = (n: number) =>
        avatar(n)?.querySelector("path")?.getAttribute("d")
      const idle = shape(1)
      expect(idle).toBeTruthy()
      const color = avatar(1)?.getAttribute("fill")
      expect(shape(2)).toBe(idle)
      act(() => rootStore.player.play())
      runFor(600)
      await waitFor(() => expect(shape(2)).not.toBe(idle))
      const first = shape(2)
      expect(shape(1)).toBe(idle)
      runFor(250)
      await waitFor(() => expect(shape(2)).not.toBe(first))
      expect(avatar(2)?.getAttribute("fill")).toBe(color)
      runFor(250)
      await waitFor(() => expect(shape(3)).not.toBe(idle))
      expect(shape(3)).not.toBe(first)
      expect(shape(2)).toBe(idle)
      act(() => rootStore.player.stop())
      expect(shape(3)).toBe(idle)
    } finally {
      localStorage.removeItem("midiseq.stepAvatars")
      localStorage.removeItem("midiseq.avatarDance")
    }
  })

  it("marks only the incoming jump pair before and after its landing", () => {
    setup()
    act(() => {
      const patch = rootStore.sequencerStore.patch
      rootStore.sequencerStore.patch = {
        ...patch,
        steps: patch.steps.map((item, i) =>
          i === 0 || i === 2
            ? { ...item, jump: { ...item.jump, dest: 3 } }
            : item,
        ),
      }
      rootStore.player.play()
    })
    const pair = (phase: string) => {
      const selector = `[data-jump-phase="${phase}"]`
      expect(
        step(1).querySelector(".ds-step-jump-source" + selector),
      ).not.toBeNull()
      expect(
        step(4).querySelectorAll(".ds-step-jump-tag" + selector),
      ).toHaveLength(1)
      expect(step(4).querySelector(selector)?.textContent).toBe("A")
      expect(step(3).querySelector(selector)).toBeNull()
    }
    runFor(500)
    pair("pending")
    runFor(100)
    pair("landed")
    runFor(500)
    expect(document.querySelector("[data-jump-phase]")).toBeNull()
    act(() => rootStore.player.stop())
  })

  it("only cues successful visits when normal playback reaches the same target", () => {
    setup()
    act(() => {
      const patch = rootStore.sequencerStore.patch
      rootStore.sequencerStore.patch = {
        ...patch,
        steps: patch.steps.map((item, i) =>
          i === 0
            ? {
                ...item,
                jump: { ...item.jump, dest: 1, rule: { kind: "every", n: 2 } },
              }
            : item,
        ),
      }
      rootStore.player.play()
    })
    runFor(500)
    expect(document.querySelector("[data-jump-phase]")).toBeNull()
    runFor(100)
    expect(rootStore.player.step).toBe(1)
    expect(document.querySelector("[data-jump-phase]")).toBeNull()
    runFor(7900)
    expect(step(1).querySelector('[data-jump-phase="pending"]')).not.toBeNull()
    act(() => rootStore.player.stop())
  })

  it("is not shown while stopped", () => {
    setup()
    expect(arcs()).toHaveLength(0)
  })

  it("spins around the number at the step pace, then moves on", async () => {
    setup()
    act(() => rootStore.player.play())

    // step 2 lands at 1550 ms; at 1600 it is a tenth through
    runFor(600)
    expect(arcs()).toHaveLength(1)
    expect(step(2).querySelector("[data-step-arc]")).not.toBeNull()
    await waitFor(() => expect(progress()).toBeCloseTo(0.1))
    expect(arcs()[0].style.strokeDashoffset).toBe(
      String(7.5 - progress() * 360),
    )

    runFor(250)
    await waitFor(() => expect(progress()).toBeCloseTo(0.6))

    runFor(250)
    expect(arcs()).toHaveLength(1)
    expect(step(3).querySelector("[data-step-arc]")).not.toBeNull()

    act(() => rootStore.player.stop())
    expect(arcs()).toHaveLength(0)
  })

  it("marks playback without growing the pad", () => {
    setup()
    act(() => rootStore.player.play())

    // step 2 lands at 1550 ms
    runFor(600)
    expect(step(2)).toHaveAttribute("data-playing", "true")
    expect(step(2)).not.toHaveClass("step-playing")
    expect(step(1)).not.toHaveClass("step-playing")

    act(() => rootStore.player.stop())
    expect(step(2)).not.toHaveClass("step-playing")
  })

  // Flip reads the loop, the 8 × 8 grid's first two rows, down its columns:
  // the playhead and the ring go to the step whose notes sound, not along the
  // row (#260), and stay in the loop rather than going on down the grid.
  it("lights and selects the step sounding, down the loop's columns with Flip latched", () => {
    setup()
    act(() => rootStore.player.setActions({ flip: true }))
    act(() => rootStore.player.play())

    // the second step lands at 1550 ms, the third at 2050
    for (const [ms, sounding] of [
      [600, 9],
      [500, 2],
    ]) {
      runFor(ms)
      expect(rootStore.player.step).toBe(sounding - 1)
      expect(step(sounding)).toHaveAttribute("data-playing", "true")
      expect(step(sounding)).toHaveAttribute("aria-pressed", "true")
      expect(step(sounding)).toHaveAttribute("data-active", "true")
      expect(document.querySelectorAll('[data-playing="true"]')).toHaveLength(1)
    }
    // the third row is past the loop's end
    expect(step(17)).toHaveAttribute("data-playing", "false")
  })

  it("shows on a step a click auditions, while it sounds", async () => {
    setup()
    const toggle = screen.getByRole("switch", {
      name: "Audition step",
    }) as HTMLInputElement
    if (!toggle.checked) {
      fireEvent.click(toggle)
    }
    fireEvent.click(step(3))

    await waitFor(() => expect(arcs()).toHaveLength(1))
    expect(step(3)).toHaveAttribute("data-active", "true")
    expect(step(3)).toHaveClass("ds-step")
    expect(step(3)).not.toHaveClass("step-playing")
    expect(step(3)).toHaveAttribute("data-playing", "true")
    expect(step(3).querySelector("[data-step-arc]")).not.toBeNull()

    clock.time += 250
    await waitFor(() => expect(progress()).toBeCloseTo(0.5))

    // the step lasts 500 ms
    clock.time += 250
    await waitFor(() => expect(arcs()).toHaveLength(0))
    expect(step(3)).toHaveAttribute("data-active", "false")
    expect(step(3)).not.toHaveClass("step-playing")
  })
})

// #472: the record target shows how full it is and the last note recorded
describe("the record target's indicator", () => {
  const fills = () =>
    document.querySelectorAll<HTMLElement>(
      '[aria-label^="Step "] [data-record-fill]',
    )
  const note = (number: number) =>
    act(() =>
      rootStore.recorder.onMessage({
        type: "noteOn",
        channel: 1,
        note: number,
        velocity: 100,
      }),
    )

  it("fills 1/N a note with the last in the middle, and starts empty on the next step or one picked by hand", () => {
    setup()
    act(() => {
      rootStore.sequencerStore.patch = {
        ...rootStore.sequencerStore.patch,
        maxNotesPerStep: 3,
      }
      rootStore.recorder.setRecording(true)
    })
    // armed, nothing yet: an empty track on step 1, no note
    expect(fills()).toHaveLength(1)
    expect(step(1).querySelector("[data-record-fill]")?.textContent).toBe("")
    expect(fills()[0].dataset.recordFill).toBe("0/3")

    note(60)
    expect(fills()[0].dataset.recordFill).toBe("1/3")
    expect(fills()[0].textContent).toBe("C4")
    note(64)
    expect(fills()[0].dataset.recordFill).toBe("2/3")
    expect(
      screen.getByRole("button", {
        name: /recording target, 2 of 3 notes, last E4/,
      }),
    ).toBeDefined()

    // the third fills the step, and the target moves on, empty
    note(67)
    expect(step(2).querySelector("[data-record-fill]")?.textContent).toBe("")
    expect(fills()[0].dataset.recordFill).toBe("0/3")

    note(62)
    expect(fills()[0].textContent).toBe("D4")
    act(() => rootStore.recorder.setTarget(5))
    expect(fills()[0].dataset.recordFill).toBe("0/3")
    expect(fills()[0].textContent).toBe("")
  })
})
