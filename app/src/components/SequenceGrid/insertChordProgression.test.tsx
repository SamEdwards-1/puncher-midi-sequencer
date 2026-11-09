import { createDefaultPatch, MAX_STEPS, PatchJSON } from "@midiseq/core"
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react"
import { describe, expect, it } from "vitest"
import RootStore from "../../stores/RootStore"
import { opened } from "../../test/dialogs"
import { ManualTicker } from "../../test/fakes"
import { fileItem } from "../../test/menus"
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

const start = (from: PatchJSON) => {
  rootStore = new RootStore({
    requestMIDIAccess: null,
    ticker: new ManualTicker(),
    storage: null,
  })
  rootStore.sequencerStore.patch = from
  render(<App rootStore={rootStore} />)
}

const step = (number: number) =>
  screen.getByRole("button", { name: stepName(number) })

const openDialog = async (item: () => HTMLElement) => {
  const chosen = item()
  await act(async () => {
    fireEvent.click(chosen)
  })
  return opened("Insert chord progression")
}

const fromStepMenu = (number: number) => {
  fireEvent.contextMenu(step(number))
  return openDialog(() =>
    screen.getByRole("menuitem", { name: "Insert chord progression…" }),
  )
}

const openFrom = (from: PatchJSON, number: number) => {
  start(from)
  return fromStepMenu(number)
}

// steps 3 to 6 selected, as a click and a shift-click do
const selectThreeToSix = () => {
  fireEvent.click(step(3))
  fireEvent.click(step(6), { shiftKey: true })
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

  it("filling empty steps after step 5 doesn't say the sequence grows, nor list notes per step", async () => {
    const base = createDefaultPatch()
    const steps = base.steps.map((step, index) =>
      index < 5 ? { ...step, notes: [60 + index] } : step,
    )
    const dialog = await openFrom({ ...base, size: 16, steps }, 5)
    expect(dialog.textContent).not.toContain("grows")
    expect(dialog.textContent).not.toContain("per step ·")
    expect(dialog.textContent).toContain("Sequence stays at 16 steps.")
    await insert(dialog)
    expect(patch().size).toBe(16)
    expect(patch().steps[5].notes.length).toBeGreaterThan(0)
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
    const base = filled()
    const steps = [...base.steps]
    steps[60] = { ...steps[60], notes: [60] }
    const before = { ...base, size: MAX_STEPS - 3, steps }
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

  it("replaces steps 3 to 6 when they are selected, a longer progression growing the sequence", async () => {
    start(filled())
    selectThreeToSix()
    const dialog = await fromStepMenu(4)
    expect(within(dialog).getByText("Replaces steps 3–6")).toBeTruthy()
    await act(async () => {
      fireEvent.click(
        within(dialog).getByRole("option", { name: /^Falling eight/ }),
      )
    })
    expect(dialog.textContent).toContain("Sequence grows to 12 steps.")
    await insert(dialog)
    expect(patch().size).toBe(12)
    expect(
      patch()
        .steps.slice(10, 12)
        .map(({ notes }) => notes),
    ).toEqual([[46], [47]])
  })

  it("replaces steps 3 to 6 with a shorter progression, shrinking the sequence", async () => {
    start(filled())
    selectThreeToSix()
    const dialog = await fromStepMenu(4)
    await act(async () => {
      fireEvent.click(
        within(dialog).getByRole("option", { name: /^Dorian vamp/ }),
      )
    })
    expect(dialog.textContent).toContain("Sequence shrinks to 6 steps.")
    await insert(dialog)
    expect(patch().size).toBe(6)
    expect(
      patch()
        .steps.slice(4, 6)
        .map(({ notes }) => notes),
    ).toEqual([[46], [47]])
  })

  it("the File menu and the step menu give the same result for the same selection", async () => {
    start(filled())
    selectThreeToSix()
    await insert(await fromStepMenu(4))
    const byStepMenu = patch()
    cleanup()

    start(filled())
    selectThreeToSix()
    await insert(await openDialog(() => fileItem("Insert chord progression…")))
    expect(patch()).toEqual(byStepMenu)
  })

  it("comes back whole with one undo", async () => {
    const dialog = await openFrom(filled(), 4)
    const from = patch()
    await insert(dialog)
    act(() => rootStore.history.undo())
    expect(patch()).toEqual(from)
  })
})
