import { createDefaultPatch, setStepNotes } from "@midiseq/core"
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
