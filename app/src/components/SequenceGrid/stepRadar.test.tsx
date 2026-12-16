import { createDefaultPatch, setStepNotes } from "@midiseq/core"
import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"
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
  render(<App rootStore={root} />)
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
