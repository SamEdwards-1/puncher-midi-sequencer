import { createDefaultPatch, setScale, setStepNotes } from "@midiseq/core"
import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { Provider } from "jotai"
import { describe, expect, it, vi } from "vitest"
import RootStore from "../../stores/RootStore"
import { ManualTicker } from "../../test/fakes"
import { App } from "../App/App"

const setup = () => {
  const root = new RootStore({
    requestMIDIAccess: null,
    ticker: new ManualTicker(),
    storage: null,
  })
  const first = setStepNotes(
    { ...createDefaultPatch(), size: 17 },
    0,
    [50, 53, 57, 60],
  )
  root.sequencerStore.patch = setStepNotes(first, 1, [45, 52, 55, 60])
  render(
    <Provider>
      <App rootStore={root} />
    </Provider>,
  )
  fireEvent.click(pad(0))
  return root
}
const pad = (index: number) =>
  document.querySelector(`[data-step-index="${index}"]`) as HTMLButtonElement
const button = (name: string) =>
  within(screen.getByRole("region", { name: "Grid" })).getByRole("button", {
    name,
  })
const choose = (name: string) => fireEvent.click(button(name))

const viewTab = (name: string) =>
  within(screen.getByRole("tablist", { name: "Step view" })).getByRole("tab", {
    name,
  })
const showView = (name: string) => fireEvent.click(viewTab(name))

describe("Radar step view", () => {
  it("keeps the selected step view highlighted with the matching scale pill style", () => {
    setup()
    showView("Intervals")
    expect(screen.getByRole("tablist", { name: "Step view" })).toHaveClass(
      "gap-strip",
      "justify-center",
    )
    for (const tab of within(
      screen.getByRole("tablist", { name: "Step view" }),
    ).getAllByRole("tab")) {
      expect(tab).toHaveAttribute("data-size", "pill")
      expect(tab).toHaveAttribute(
        "data-active",
        String(tab.textContent === "Intervals"),
      )
    }
  })
  it("opens every step view directly and keeps keyboard focus on the active tab", () => {
    const root = setup()
    const before = root.sequencerStore.patch
    const row = screen.getByRole("tablist", { name: "Step view" })
    expect(
      within(row)
        .getAllByRole("tab")
        .map((t) => t.textContent),
    ).toEqual([
      "Grid",
      "Pitch classes",
      "Intervals",
      "Voice leading",
      "Scale wheel",
    ])
    expect(screen.queryByRole("button", { name: "Radar" })).toBeNull()
    const check = (name: string) => {
      const tab = viewTab(name)
      expect(tab).toHaveAttribute("aria-selected", "true")
      expect(tab).toHaveAttribute("tabindex", "0")
      expect(
        within(row)
          .getAllByRole("tab")
          .filter((t) => t.tabIndex === 0),
      ).toEqual([tab])
      expect(
        document.getElementById(tab.getAttribute("aria-controls") ?? ""),
      ).toHaveAccessibleName(name)
      expect(
        document.getElementById(tab.getAttribute("aria-controls") ?? ""),
      ).toContainElement(pad(0))
    }
    check("Grid")
    for (const [key, name] of [
      ["ArrowLeft", "Scale wheel"],
      ["ArrowRight", "Grid"],
      ["End", "Scale wheel"],
      ["Home", "Grid"],
      ["ArrowRight", "Pitch classes"],
    ]) {
      fireEvent.keyDown(within(row).getByRole("tab", { selected: true }), {
        key,
      })
      expect(viewTab(name)).toHaveFocus()
      check(name)
    }
    showView("Voice leading")
    check("Voice leading")
    expect(root.sequencerStore.patch).toBe(before)
  })
  it("auditions the following chord after an Intervals pad without moving the selection or crossing a gap", () => {
    const root = setup()
    act(() => {
      const patch = setStepNotes(root.sequencerStore.patch, 2, [48, 55])
      root.sequencerStore.patch = setStepNotes(patch, 4, [55])
    })
    showView("Intervals")
    const before = root.sequencerStore.patch
    const preview = vi.spyOn(root.player, "previewStep")
    vi.useFakeTimers()
    try {
      fireEvent.click(pad(1))
      expect(preview.mock.calls.map(([step]) => step)).toEqual([1])
      act(() => {
        vi.advanceTimersByTime(5000)
      })
      expect(preview.mock.calls.map(([step]) => step)).toEqual([1, 2])
      expect(pad(1)).toHaveAttribute("aria-pressed", "true")
      fireEvent.click(pad(2))
      act(() => {
        vi.advanceTimersByTime(5000)
      })
      expect(preview.mock.calls.map(([step]) => step)).toEqual([1, 2, 2])
      expect(root.sequencerStore.patch).toBe(before)
    } finally {
      vi.useRealTimers()
    }
  })
  it("hears both sides of an edited chord and never follows beyond the active grid or into a rest or skip", () => {
    const root = setup()
    act(() => {
      root.sequencerStore.patch = setStepNotes(
        root.sequencerStore.patch,
        2,
        [55],
      )
    })
    fireEvent.click(pad(1))
    showView("Intervals")
    const preview = vi.spyOn(root.player, "previewStep")
    vi.useFakeTimers()
    try {
      const hear = () => {
        preview.mockClear()
        choose("Hear change")
        act(() => {
          vi.advanceTimersByTime(5000)
        })
        return preview.mock.calls.map(([step]) => step)
      }
      expect(hear()).toEqual([0, 1, 2])
      const patch = root.sequencerStore.patch
      for (const state of ["rest", "skip"] as const) {
        act(() => {
          root.sequencerStore.patch = {
            ...patch,
            steps: patch.steps.map((s, i) => (i === 2 ? { ...s, state } : s)),
          }
        })
        expect(hear()).toEqual([0, 1])
      }
      act(() => {
        root.sequencerStore.patch = { ...patch, size: 2 }
      })
      expect(hear()).toEqual([0, 1])
    } finally {
      vi.useRealTimers()
    }
  })
  it("plays the resolution after a Voice leading draft and cancels it when the draft is discarded", () => {
    const root = setup()
    act(() => {
      root.sequencerStore.patch = setStepNotes(
        root.sequencerStore.patch,
        2,
        [55],
      )
    })
    const before = root.sequencerStore.patch
    fireEvent.click(pad(1))
    showView("Voice leading")
    choose("Movement up")
    const preview = vi.spyOn(root.player, "previewStep")
    vi.useFakeTimers()
    try {
      choose("Hear change")
      act(() => {
        vi.advanceTimersByTime(5000)
      })
      expect(preview.mock.calls.map(([step]) => step)).toEqual([0, 1, 2])
      expect(preview.mock.calls[1][1]?.steps[1].notes).not.toEqual(
        before.steps[1].notes,
      )
      expect(preview.mock.calls[2][1]?.steps[2]).toBe(before.steps[2])
      choose("Hear change")
      choose("Cancel")
      act(() => {
        vi.advanceTimersByTime(5000)
      })
      expect(preview.mock.calls.map(([step]) => step)).toEqual([0, 1, 2, 0])
      expect(root.sequencerStore.patch).toBe(before)
    } finally {
      vi.useRealTimers()
    }
  })
  it("stops auditioning the old scale when the target changes before the next selected step", () => {
    const root = setup()
    fireEvent.click(pad(1), { shiftKey: true })
    showView("Scale wheel")
    vi.useFakeTimers()
    try {
      const before = root.sequencerStore.patch
      const play = vi.spyOn(root.player, "previewStep")
      choose("Audition changes")
      expect(root.player.preview?.step).toBe(0)
      choose("Selected steps")
      act(() => {
        vi.advanceTimersByTime(5000)
      })
      expect(play).toHaveBeenCalledTimes(1)
      expect(root.player.preview).toBeNull()
      expect(root.sequencerStore.patch).toBe(before)
    } finally {
      vi.useRealTimers()
    }
  })
  it("previews only the selected steps and commits their nearest pitches in one undo without changing the sequence scale", () => {
    const root = setup()
    act(() => {
      const patch = setScale(root.sequencerStore.patch, {
        tonic: 0,
        name: "major",
        steps: [0, 2, 4, 5, 7, 9, 11],
        fit: "up",
      })
      root.sequencerStore.patch = setStepNotes(
        setStepNotes(patch, 1, [53, 55, 60]),
        2,
        [53],
      )
    })
    const before = root.sequencerStore.patch
    fireEvent.click(pad(1), { shiftKey: true })
    showView("Scale wheel")
    choose("Scale tonic G")
    choose("Selected steps")
    const preview = vi.spyOn(root.player, "previewStep")
    choose("Audition changes")
    const draft = preview.mock.calls.at(-1)?.[1]
    expect(draft?.steps[0].notes).toEqual([50, 52, 57, 60])
    expect(draft?.steps[1].notes).toEqual([52, 55, 60])
    expect(draft?.steps[2]).toBe(before.steps[2])
    expect(draft?.scale).toBe(before.scale)
    expect(draft?.voices).toBe(before.voices)
    expect(root.sequencerStore.patch).toBe(before)
    choose("Apply to steps")
    expect(root.sequencerStore.patch).toEqual(draft)
    act(() => root.history.undo())
    expect(root.sequencerStore.patch).toEqual(before)
  })
  it("previews and pins a scale on chosen voices, then restores inheritance without touching rhythm or stored pitches", () => {
    const root = setup()
    act(() => {
      root.sequencerStore.patch = setScale(root.sequencerStore.patch, {
        tonic: 0,
        name: "major",
        steps: [0, 2, 4, 5, 7, 9, 11],
        fit: "up",
      })
    })
    const before = root.sequencerStore.patch
    showView("Scale wheel")
    choose("Scale tonic G")
    choose("Selected voices")
    choose("Voice 2")
    const preview = vi.spyOn(root.player, "previewStep")
    choose("Audition changes")
    const draft = preview.mock.calls.at(-1)?.[1]
    expect(draft?.voices[0].scale?.tonic).toBe(7)
    expect(draft?.voices[1].scale?.tonic).toBe(7)
    expect(draft?.voices[2]).toBe(before.voices[2])
    expect(draft?.voices[1].pattern).toBe(before.voices[1].pattern)
    expect(draft?.steps).toBe(before.steps)
    expect(root.sequencerStore.patch).toBe(before)
    choose("Apply to voices")
    expect(root.sequencerStore.patch).toEqual(draft)
    choose("Follow sequence scale")
    choose("Apply to voices")
    expect(root.sequencerStore.patch).toEqual(before)
    choose("Scale tonic D")
    expect(button("Follow sequence scale").getAttribute("aria-pressed")).toBe(
      "false",
    )
    choose("Apply to voices")
    expect(root.sequencerStore.patch.voices[1].scale?.tonic).toBe(2)
  })
  it("uses distinct notes from the step or sequence as the wheel reference without assuming seven notes", () => {
    const root = setup()
    act(() => {
      root.sequencerStore.patch = setStepNotes(
        root.sequencerStore.patch,
        0,
        [60, 64, 67, 72],
      )
    })
    const before = root.sequencerStore.patch
    showView("Scale wheel")
    const outer = within(screen.getByRole("group", { name: "Outer ring" }))
    fireEvent.click(outer.getByRole("button", { name: "Step 01" }))
    expect(screen.getByTestId("wheel-source")).toHaveTextContent("C E G")
    fireEvent.click(outer.getByRole("button", { name: "Sequence" }))
    expect(screen.getByTestId("wheel-source")).toHaveTextContent("C E G A")
    expect(root.sequencerStore.patch).toBe(before)
  })
  it("compares neighboring scales without overwriting a chord or changing the patch until applied", () => {
    const root = setup()
    act(() => {
      root.sequencerStore.patch = setScale(root.sequencerStore.patch, {
        tonic: 0,
        name: "major",
        steps: [0, 2, 4, 5, 7, 9, 11],
        fit: "down",
      })
    })
    const before = root.sequencerStore.patch
    showView("Scale wheel")
    choose("Scale tonic G")
    expect(screen.getByText("C D E G A B")).toBeInTheDocument()
    expect(screen.getByText("− F")).toBeInTheDocument()
    expect(screen.getByText("+ F#")).toBeInTheDocument()
    expect(root.sequencerStore.patch).toBe(before)
    choose("Use for sequence")
    expect(root.sequencerStore.patch).toEqual(
      setScale(before, {
        tonic: 7,
        name: "major",
        steps: [0, 2, 4, 5, 7, 9, 11],
        fit: "down",
      }),
    )
    act(() => root.history.undo())
    expect(root.sequencerStore.patch).toEqual(before)
  })
  it("can move one note by a semitone even when both chords score zero tension", () => {
    const root = setup()
    act(() => {
      root.sequencerStore.patch = setStepNotes(
        root.sequencerStore.patch,
        0,
        [60, 64, 67],
      )
    })
    const before = root.sequencerStore.patch
    showView("Voice leading")
    choose("Tension")
    choose("E4 → D#4 · Cm")
    expect(root.sequencerStore.patch).toBe(before)
    expect(pad(0)).toHaveAccessibleName(/Cm$/)
    choose("D#4 → E4 · C")
    expect(button("Apply to step")).toBeDisabled()
    choose("E4 → D#4 · Cm")
    choose("Apply to step")
    expect(root.sequencerStore.patch.steps[0].notes).toEqual([60, 63, 67])
  })
  it("auditions a revoicing without writing it and applies only that step as one undo", () => {
    const root = setup()
    const before = root.sequencerStore.patch
    showView("Voice leading")
    fireEvent.click(pad(1))
    choose("Movement up")
    expect(root.sequencerStore.patch).toBe(before)
    const preview = vi.spyOn(root.player, "previewStep")
    choose("Hear change")
    const draft = preview.mock.calls.at(-1)?.[1]
    expect(draft?.steps[1].notes).not.toEqual(before.steps[1].notes)
    choose("Apply to step")
    expect(root.sequencerStore.patch).toEqual(draft)
    expect(root.sequencerStore.patch.voices).toEqual(before.voices)
    expect(root.sequencerStore.patch.steps[0]).toEqual(before.steps[0])
    act(() => root.history.undo())
    expect(root.sequencerStore.patch).toEqual(before)
  })
  it("can change tension after a gap and drops the draft on cancel or selection change", () => {
    const root = setup()
    const before = root.sequencerStore.patch
    showView("Voice leading")
    choose("Tension")
    choose("Tension up")
    expect(button("Apply to step")).toBeEnabled()
    choose("Cancel")
    expect(button("Apply to step")).toBeDisabled()
    choose("Tension up")
    fireEvent.click(pad(1))
    fireEvent.click(pad(0))
    expect(button("Apply to step")).toBeDisabled()
    expect(root.sequencerStore.patch).toBe(before)
  })
  it("still hears the second step when a ticker stall shifts the first preview", () => {
    const root = setup()
    act(() => {
      root.sequencerStore.patch = { ...root.sequencerStore.patch, pace: "1bar" }
    })
    showView("Voice leading")
    fireEvent.click(pad(1))
    vi.useFakeTimers()
    try {
      choose("Hear change")
      const first = root.player.preview
      if (!first) throw new Error("First step did not start")
      expect(first.step).toBe(0)
      act(() => {
        vi.advanceTimersByTime(600)
        root.player.tick()
      })
      expect(root.player.preview?.end).toBeGreaterThan(first.end)
      act(() => {
        vi.advanceTimersByTime(4000)
      })
      expect(root.player.preview?.step).toBe(1)
    } finally {
      vi.useRealTimers()
    }
  })
  it("extends the selection beyond step 16 without moving the voice-leading anchor", () => {
    const root = setup()
    act(() => {
      root.sequencerStore.patch = { ...root.sequencerStore.patch, size: 64 }
    })
    showView("Voice leading")
    fireEvent.click(pad(15))
    fireEvent.keyDown(pad(15), { key: "ArrowRight", shiftKey: true })
    expect(pad(16)).toHaveFocus()
    fireEvent.keyDown(pad(16), { key: "ArrowRight", shiftKey: true })
    expect(pad(17)).toHaveFocus()
    showView("Grid")
    for (const index of [15, 16, 17])
      expect(pad(index)).toHaveAttribute("aria-pressed", "true")
    expect(pad(15)).toHaveAttribute("tabindex", "0")
  })
  it("keeps the chosen step view after editing in the phone's Step tab", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: Number(/min-width: (\d+)px/.exec(query)?.[1] ?? 0) <= 375,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    try {
      setup()
      showView("Intervals")
      fireEvent.click(screen.getByRole("tab", { name: "Step" }))
      fireEvent.click(screen.getByRole("tab", { name: "Grid" }))
      expect(viewTab("Intervals")).toHaveAttribute("aria-selected", "true")
      showView("Grid")
    } finally {
      vi.unstubAllGlobals()
    }
  })
  it("keeps the selected group across analysis tabs and the numbered grid", () => {
    const root = setup()
    const before = root.sequencerStore.patch
    fireEvent.click(pad(1), { shiftKey: true })
    showView("Pitch classes")
    expect(viewTab("Pitch classes")).toHaveAttribute("aria-selected", "true")
    expect(pad(0)).toHaveAccessibleName(/Dm7/)
    showView("Intervals")
    expect(pad(1)).toHaveAttribute("data-match", "true")
    showView("Grid")
    expect(pad(0)).not.toHaveAccessibleName(/Dm7/)
    expect(pad(1)).toHaveAttribute("aria-pressed", "true")
    showView("Intervals")
    expect(viewTab("Intervals")).toHaveAttribute("aria-selected", "true")
    expect(root.sequencerStore.patch).toBe(before)
  })
  it("updates the chord after an edit and keeps keyboard and menu actions on the same pad", () => {
    const root = setup()
    showView("Pitch classes")
    act(() => {
      root.sequencerStore.patch = setStepNotes(
        root.sequencerStore.patch,
        1,
        [48, 52, 55],
      )
    })
    expect(pad(1)).toHaveAccessibleName(/C$/)
    fireEvent.keyDown(pad(0), { key: "ArrowRight" })
    expect(pad(1)).toHaveFocus()
    expect(pad(1)).toHaveAttribute("aria-pressed", "true")
    fireEvent.contextMenu(pad(1))
    expect(screen.getByRole("menu", { name: "Step 2" })).toBeInTheDocument()
  })
  it("keeps focus when keyboard navigation crosses a voice leading page boundary", () => {
    setup()
    showView("Voice leading")
    fireEvent.keyDown(pad(0), { key: "End" })
    expect(pad(16)).toHaveFocus()
    expect(pad(16)).toHaveAttribute("aria-pressed", "true")
    showView("Grid")
    expect(pad(16)).toHaveAttribute("aria-pressed", "true")
  })
})
