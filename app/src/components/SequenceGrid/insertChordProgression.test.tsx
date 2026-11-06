import { createDefaultPatch, MAX_STEPS, PatchJSON } from "@midiseq/core"
import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import RootStore from "../../stores/RootStore"
import { opened } from "../../test/dialogs"
import { ManualTicker } from "../../test/fakes"
import { stepName } from "../../test/names"
import { App } from "../App/App"

let rootStore: RootStore

const patch = () => rootStore.sequencerStore.patch

// Notes on steps 5 to 8, from 1, and step 1 jumping to step 6.
const filled = (): PatchJSON => {
  const base = createDefaultPatch()
  const steps = base.steps.map((step, index) =>
    index >= 4 && index < 8 ? { ...step, notes: [40 + index] } : step,
  )
  steps[0] = { ...steps[0], jump: { ...steps[0].jump, dest: 5 } }
  return { ...base, size: 8, steps }
}

const openFrom = async (from: PatchJSON, step: number) => {
  rootStore = new RootStore({
    requestMIDIAccess: null,
    ticker: new ManualTicker(),
    storage: null,
  })
  rootStore.sequencerStore.patch = from
  render(<App rootStore={rootStore} />)
  fireEvent.contextMenu(screen.getByRole("button", { name: stepName(step) }))
  const item = screen.getByRole("menuitem", {
    name: "Insert chord progression…",
  })
  await act(async () => {
    fireEvent.click(item)
  })
  return opened("Insert chord progression")
}

const insertButton = (dialog: HTMLElement) =>
  within(dialog).getByRole<HTMLButtonElement>("button", { name: "Insert" })

const insert = (dialog: HTMLElement) =>
  act(async () => {
    fireEvent.click(insertButton(dialog))
  })

describe("insert chord progression from a step's menu", () => {
  it("moves later notes along by the progression's length, replacing none", async () => {
    const dialog = await openFrom(filled(), 4)
    expect(within(dialog).getByText("After step 4")).toBeTruthy()
    expect(
      within(dialog).queryByRole("spinbutton", { name: "From step" }),
    ).toBeNull()
    expect(dialog.textContent).toContain("Adds 4 steps")
    expect(dialog.textContent).toContain("Sequence grows to 12 steps.")
    await insert(dialog)
    const after = patch()
    expect(after.size).toBe(12)
    expect(after.steps[4].notes.length).toBe(after.maxNotesPerStep)
    expect(after.steps.slice(8, 12).map(({ notes }) => notes)).toEqual([
      [44],
      [45],
      [46],
      [47],
    ])
  })

  it("keeps a jump to a later step on that same step", async () => {
    const dialog = await openFrom(filled(), 4)
    await insert(dialog)
    expect(patch().steps[0].jump.dest).toBe(9)
    expect(patch().steps[9].notes).toEqual([45])
  })

  it("is offered on the grid's last step, extending the sequence", async () => {
    const dialog = await openFrom(filled(), 8)
    await insert(dialog)
    const after = patch()
    expect(after.size).toBe(12)
    expect(after.steps[7].notes).toEqual([47])
    expect(after.steps[8].notes.length).toBeGreaterThan(0)
  })

  it("disables Insert when it wouldn't fit, until a shorter one is chosen", async () => {
    const before = { ...filled(), size: MAX_STEPS - 3 }
    const dialog = await openFrom(before, 4)
    expect(insertButton(dialog).disabled).toBe(true)
    expect(dialog.textContent).toContain("this needs 4 steps")
    await act(async () => {
      fireEvent.click(
        within(dialog).getByRole("option", { name: /^Dorian vamp/ }),
      )
    })
    expect(insertButton(dialog).disabled).toBe(false)
  })

  it("comes back whole with one undo", async () => {
    const dialog = await openFrom(filled(), 4)
    const from = patch()
    await insert(dialog)
    act(() => rootStore.history.undo())
    expect(patch()).toEqual(from)
  })
})
