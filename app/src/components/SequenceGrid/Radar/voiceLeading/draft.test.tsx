import { createDefaultPatch, setStepNotes } from "@midiseq/core"
import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { Provider } from "jotai"
import { describe, expect, it } from "vitest"
import RootStore from "../../../../stores/RootStore"
import { ManualTicker } from "../../../../test/fakes"
import { App } from "../../../App/App"

const totals = () =>
  [...document.querySelectorAll("[data-motion-total]")].map((n) =>
    n.getAttribute("data-motion-total"),
  )
const key = (n: number, key: string) =>
  fireEvent.keyDown(
    document.querySelector(`[data-roll-pitch="${n}"]`) as HTMLButtonElement,
    { key },
  )
describe("Voice Leading draft integration", () => {
  it("compares 16 directly to Jump 14 without changing incoming, projection, selection or patch", () => {
    const root = new RootStore({
      requestMIDIAccess: null,
      ticker: new ManualTicker(),
      storage: null,
    })
    const chords = [
      [48, 55, 59, 64],
      [45, 55, 60, 64],
      [50, 57, 60, 65],
      [43, 53, 59, 62],
      [52, 55, 59, 62],
      [41, 52, 57, 60],
      [41, 50, 56, 60],
      [43, 50, 53, 59],
    ]
    let patch = { ...createDefaultPatch(), size: 48 }
    for (let i = 0; i < patch.size; i++)
      patch = setStepNotes(patch, i, chords[(i + Math.floor(i / 8) * 2) % 8])
    patch.steps[15] = {
      ...patch.steps[15],
      jump: { ...patch.steps[15].jump, dest: 13 },
    }
    root.sequencerStore.patch = patch
    render(
      <Provider>
        <App rootStore={root} />
      </Provider>,
    )
    patch = root.sequencerStore.patch
    fireEvent.click(
      document.querySelector('[data-step-index="15"]') as HTMLButtonElement,
    )
    fireEvent.click(
      within(screen.getByRole("tablist", { name: "Step view" })).getByRole(
        "tab",
        { name: "Voice leading" },
      ),
    )
    expect(totals()).toEqual(["4", "10"])
    expect(document.querySelector("[data-continuation]")).toHaveAttribute(
      "data-continuation",
      "17",
    )
    const compare = screen.getByRole("button", { name: /Preview jump to 14/ })
    fireEvent.click(compare)
    expect(totals()).toEqual(["4", "19"])
    expect(document.querySelectorAll("[data-motion-step]")[2]).toHaveAttribute(
      "data-motion-step",
      "14",
    )
    expect(
      document.querySelector('.mini-ghost [data-ghost-pitch="43"]'),
    ).toBeInTheDocument()
    expect(document.querySelector("[data-continuation]")).toHaveAttribute(
      "data-continuation",
      "17",
    )
    expect(document.querySelector('[data-step-index="15"]')).toHaveAttribute(
      "aria-pressed",
      "true",
    )
    expect(root.sequencerStore.patch).toBe(patch)
    fireEvent.click(compare)
    expect(totals()).toEqual(["4", "10"])
  })
  it("compares full-grid neighbors at step 17 and restores both sides on Escape and Undo", () => {
    const root = new RootStore({
      requestMIDIAccess: null,
      ticker: new ManualTicker(),
      storage: null,
    })
    let patch = { ...createDefaultPatch(), size: 32 }
    patch = setStepNotes(patch, 15, [45, 55, 60, 64])
    patch = setStepNotes(patch, 16, [52, 55, 59, 62])
    patch = setStepNotes(patch, 17, [41, 52, 57, 60])
    root.sequencerStore.patch = patch
    render(
      <Provider>
        <App rootStore={root} />
      </Provider>,
    )
    // App initializes the current scale on mount, before any draft exists.
    patch = root.sequencerStore.patch
    const grid = screen.getByRole("region", { name: "Grid" })
    fireEvent.click(
      within(screen.getByRole("tablist", { name: "Step view" })).getByRole(
        "tab",
        { name: "Voice leading" },
      ),
    )
    fireEvent.click(within(grid).getByRole("button", { name: "Next page" }))
    expect(document.querySelector('[data-step-index="16"]')).toHaveAttribute(
      "aria-pressed",
      "true",
    )
    expect(totals()).toEqual(["10", "18"])
    key(62, "ArrowUp")
    expect(totals()).toEqual(["9", "19"])
    expect(root.sequencerStore.patch).toBe(patch)
    key(63, "Escape")
    expect(totals()).toEqual(["10", "18"])
    key(62, "ArrowUp")
    fireEvent.click(within(grid).getByRole("button", { name: "Apply to step" }))
    expect(root.sequencerStore.patch.steps[16].notes).toEqual([52, 55, 59, 63])
    expect(root.sequencerStore.patch.steps[15]).toEqual(patch.steps[15])
    expect(root.sequencerStore.patch.steps[17]).toEqual(patch.steps[17])
    act(() => root.history.undo())
    expect(root.sequencerStore.patch).toEqual(patch)
    expect(totals()).toEqual(["10", "18"])
  })
})
