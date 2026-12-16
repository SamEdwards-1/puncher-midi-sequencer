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

describe("Radar step view", () => {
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
    choose("Radar")
    choose("Scale wheel")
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
    choose("Radar")
    choose("Scale wheel")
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
    choose("Radar")
    choose("Voice leading")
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
    choose("Radar")
    choose("Voice leading")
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
    choose("Radar")
    choose("Voice leading")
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
    choose("Radar")
    choose("Voice leading")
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
    choose("Radar")
    choose("Voice leading")
    fireEvent.click(pad(15))
    fireEvent.keyDown(pad(15), { key: "ArrowRight", shiftKey: true })
    expect(pad(16)).toHaveFocus()
    fireEvent.keyDown(pad(16), { key: "ArrowRight", shiftKey: true })
    expect(pad(17)).toHaveFocus()
    choose("Grid")
    for (const index of [15, 16, 17])
      expect(pad(index)).toHaveAttribute("aria-pressed", "true")
    expect(pad(15)).toHaveAttribute("tabindex", "0")
  })
  it("keeps Radar and the chosen lens after editing in the phone's Step tab", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: Number(/min-width: (\d+)px/.exec(query)?.[1] ?? 0) <= 375,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    try {
      setup()
      choose("Radar")
      choose("Intervals")
      fireEvent.click(screen.getByRole("tab", { name: "Step" }))
      fireEvent.click(screen.getByRole("tab", { name: "Grid" }))
      expect(button("Radar")).toHaveAttribute("aria-pressed", "true")
      expect(button("Intervals")).toHaveAttribute("aria-pressed", "true")
      choose("Grid")
    } finally {
      vi.unstubAllGlobals()
    }
  })
  it("keeps the selected group and last lens when returning from the numbered grid", () => {
    const root = setup()
    const before = root.sequencerStore.patch
    fireEvent.click(pad(1), { shiftKey: true })
    choose("Radar")
    expect(button("Pitch classes")).toHaveAttribute("aria-pressed", "true")
    expect(pad(0)).toHaveAccessibleName(/Dm7/)
    choose("Intervals")
    expect(pad(1)).toHaveAttribute("data-match", "true")
    choose("Grid")
    expect(pad(0)).not.toHaveAccessibleName(/Dm7/)
    expect(pad(1)).toHaveAttribute("aria-pressed", "true")
    choose("Radar")
    expect(button("Intervals")).toHaveAttribute("aria-pressed", "true")
    expect(root.sequencerStore.patch).toBe(before)
  })
  it("updates the chord after an edit and keeps keyboard and menu actions on the same pad", () => {
    const root = setup()
    choose("Radar")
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
    choose("Radar")
    choose("Voice leading")
    fireEvent.keyDown(pad(0), { key: "End" })
    expect(pad(16)).toHaveFocus()
    expect(pad(16)).toHaveAttribute("aria-pressed", "true")
    choose("Grid")
    expect(pad(16)).toHaveAttribute("aria-pressed", "true")
  })
})
