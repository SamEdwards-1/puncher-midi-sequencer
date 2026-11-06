import {
  createDefaultPatch,
  setJump,
  setStepNotes,
  setStepState,
} from "@midiseq/core"
import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import RootStore from "../../stores/RootStore"
import { ManualTicker } from "../../test/fakes"
import { stepName } from "../../test/names"
import { App } from "../App/App"

let rootStore: RootStore

const patch = () => rootStore.sequencerStore.patch
// the first ten steps' notes, each step holding one, or null for none
const notes = () =>
  patch()
    .steps.slice(0, 10)
    .map((step) => step.notes[0] ?? null)

const grid = () => within(screen.getByRole("region", { name: "Grid" }))
const step = (number: number) =>
  grid().getByRole("button", { name: stepName(number) })
const selected = () =>
  Array.from({ length: 12 }, (_, index) => index + 1).filter(
    (number) => step(number).getAttribute("data-selected") === "true",
  )
const shiftClick = (number: number) =>
  fireEvent.click(step(number), { shiftKey: true })

const choose = (number: number, item: string, menu = `Step ${number}`) => {
  fireEvent.contextMenu(step(number))
  fireEvent.click(
    within(screen.getByRole("menu", { name: menu })).getByRole("menuitem", {
      name: item,
    }),
  )
}

// steps 1 to 8 hold 60 to 67
const setup = () => {
  rootStore = new RootStore({
    requestMIDIAccess: null,
    ticker: new ManualTicker(),
  })
  let numbered = createDefaultPatch()
  for (let index = 0; index < 8; index++) {
    numbered = setStepNotes(numbered, index, [60 + index])
  }
  rootStore.sequencerStore.patch = numbered
  render(<App rootStore={rootStore} />)
  // the selection outlasts a test, so start from one step
  fireEvent.click(step(1))
}

describe("selecting several steps", () => {
  it("shift-clicking selects every step between the selected one and it", () => {
    setup()
    fireEvent.click(step(2))
    shiftClick(5)
    expect(selected()).toEqual([2, 3, 4, 5])
    // the editor still shows the step clicked first
    expect(screen.getByRole("heading", { name: "Step 02" })).toBeInTheDocument()

    // a second extends from the same step, backwards or forwards
    shiftClick(1)
    expect(selected()).toEqual([1, 2])
    shiftClick(4)
    expect(selected()).toEqual([2, 3, 4])
  })

  it("selects without sounding, queueing or moving the record target", () => {
    setup()
    fireEvent.click(step(2))
    const target = rootStore.recorder.target
    shiftClick(5)
    expect(rootStore.recorder.target).toBe(target)
  })

  it("goes back to one step on a plain click", () => {
    setup()
    fireEvent.click(step(2))
    shiftClick(5)
    fireEvent.click(step(4))
    expect(selected()).toEqual([4])
  })

  it("copies a group with Ctrl+C and pastes it in, shifting the rest", () => {
    setup()
    fireEvent.click(step(2))
    shiftClick(4)
    fireEvent.keyDown(window, { code: "KeyC", ctrlKey: true })

    fireEvent.click(step(7))
    fireEvent.keyDown(window, { code: "KeyV", ctrlKey: true })
    expect(notes()).toEqual([60, 61, 62, 63, 64, 65, 61, 62, 63, 66])
    // the run pasted is the selection, and one undo takes it back
    expect(selected()).toEqual([7, 8, 9])
    rootStore.history.undo()
    expect(notes().slice(0, 8)).toEqual([60, 61, 62, 63, 64, 65, 66, 67])
  })

  it("pastes a group wherever it is chosen from the menu", () => {
    setup()
    fireEvent.click(step(1))
    shiftClick(2)
    choose(1, "Copy", "2 steps")

    choose(4, "Paste")
    expect(notes().slice(0, 7)).toEqual([60, 61, 62, 60, 61, 63, 64])
  })

  it("keeps one copied step pasting over the step it lands on", () => {
    setup()
    choose(1, "Copy")
    choose(5, "Paste")
    expect(notes().slice(0, 6)).toEqual([60, 61, 62, 63, 60, 65])
  })

  it("has the menu act on the group right-clicked in", () => {
    setup()
    fireEvent.click(step(2))
    shiftClick(4)
    fireEvent.contextMenu(step(3))
    expect(screen.getByRole("menu", { name: "3 steps" })).toBeInTheDocument()
    expect(selected()).toEqual([2, 3, 4])
    fireEvent.keyDown(window, { key: "Escape" })

    // a step outside it is the one the menu is for
    fireEvent.contextMenu(step(7))
    expect(screen.getByRole("menu", { name: "Step 7" })).toBeInTheDocument()
    expect(selected()).toEqual([7])
  })

  it("clears the group", () => {
    setup()
    fireEvent.click(step(2))
    shiftClick(4)
    choose(3, "Clear", "3 steps")
    expect(notes().slice(0, 6)).toEqual([60, null, null, null, 64, 65])
  })

  it("deletes the group, closing the gap, as one undo", () => {
    setup()
    fireEvent.click(step(2))
    shiftClick(4)
    choose(3, "Delete", "3 steps")
    expect(notes().slice(0, 6)).toEqual([60, 64, 65, 66, 67, null])
    rootStore.history.undo()
    expect(notes().slice(0, 6)).toEqual([60, 61, 62, 63, 64, 65])
  })

  it("makes room for as many steps as are selected, and selects it", () => {
    setup()
    fireEvent.click(step(2))
    shiftClick(3)
    choose(2, "Insert before", "2 steps")
    expect(notes().slice(0, 7)).toEqual([60, null, null, 61, 62, 63, 64])
    expect(selected()).toEqual([2, 3])

    fireEvent.click(step(6))
    shiftClick(7)
    choose(6, "Insert after", "2 steps")
    expect(notes()).toEqual([60, null, null, 61, 62, 63, 64, null, null, 65])
    expect(selected()).toEqual([8, 9])
  })

  it("bounces a pasted group in, a step to each", () => {
    setup()
    fireEvent.click(step(1))
    shiftClick(2)
    fireEvent.keyDown(window, { code: "KeyC", ctrlKey: true })
    fireEvent.click(step(5))
    fireEvent.keyDown(window, { code: "KeyV", ctrlKey: true })
    for (const number of [5, 6]) {
      expect(step(number).className).toMatch(/\bstep-land(-again)?\b/)
    }
    expect(step(7).className).toMatch(/\bstep-shift-on(-again)?\b/)
  })
})

describe("a group's menu", () => {
  it("turns the steps into rests, or skips them", () => {
    setup()
    choose(2, "Convert to rest")
    expect(patch().steps[1].state).toBe("rest")
    // what it held is left as it was
    expect(patch().steps[1].notes).toEqual([61])

    fireEvent.click(step(3))
    shiftClick(5)
    choose(4, "Skip", "3 steps")
    expect(
      patch()
        .steps.slice(2, 5)
        .map((each) => each.state),
    ).toEqual(["skip", "skip", "skip"])
    expect(patch().steps[5].state).toBe("normal")
    rootStore.history.undo()
    expect(
      patch()
        .steps.slice(2, 5)
        .map((each) => each.state),
    ).toEqual(["normal", "normal", "normal"])
  })

  it("has nothing to clear on a rest, set or between steps with notes", () => {
    setup()
    const clear = () =>
      within(screen.getByRole("menu")).getByRole("menuitem", { name: "Clear" })
    fireEvent.contextMenu(step(2))
    expect(clear()).toBeEnabled()
    fireEvent.keyDown(window, { key: "Escape" })

    choose(2, "Convert to rest")
    fireEvent.contextMenu(step(2))
    expect(clear()).toBeDisabled()
    fireEvent.keyDown(window, { key: "Escape" })

    // step 9 is empty after step 8's notes, so only step 4's rest sits between
    choose(4, "Clear")
    fireEvent.contextMenu(step(4))
    expect(clear()).toBeDisabled()
    fireEvent.keyDown(window, { key: "Escape" })
    fireEvent.contextMenu(step(9))
    expect(clear()).toBeEnabled()
    fireEvent.keyDown(window, { key: "Escape" })

    // a group with a step that has something to clear can be cleared
    fireEvent.click(step(2))
    shiftClick(3)
    fireEvent.contextMenu(step(2))
    expect(clear()).toBeEnabled()
  })

  it("has nothing to copy on an empty step, unless it is a rest", () => {
    setup()
    const item = (name: string) =>
      within(screen.getByRole("menu")).getByRole("menuitem", { name })
    // step 10 holds nothing, and nothing is between notes
    fireEvent.contextMenu(step(10))
    expect(item("Copy")).toBeDisabled()
    expect(item("Delete")).toBeEnabled()
    expect(item("Convert to rest")).toBeEnabled()
    expect(item("Insert before")).toBeEnabled()
    fireEvent.keyDown(window, { key: "Escape" })

    // one empty step in a group of steps with notes is still copied
    fireEvent.click(step(8))
    shiftClick(10)
    fireEvent.contextMenu(step(9))
    expect(item("Copy")).toBeEnabled()
    expect(item("Delete")).toBeEnabled()
    fireEvent.keyDown(window, { key: "Escape" })

    // a rest, set or between steps with notes, can be
    choose(4, "Clear")
    fireEvent.contextMenu(step(4))
    expect(item("Copy")).toBeEnabled()
    expect(item("Delete")).toBeEnabled()
    // and is one already
    expect(item("Convert to rest")).toBeDisabled()
  })

  it("has nothing to convert on steps that already are", () => {
    setup()
    choose(2, "Convert to rest")
    fireEvent.contextMenu(step(2))
    const menu = screen.getByRole("menu", { name: "Step 2" })
    expect(
      within(menu).getByRole("menuitem", { name: "Convert to rest" }),
    ).toBeDisabled()
    expect(within(menu).getByRole("menuitem", { name: "Skip" })).toBeEnabled()
  })
})

describe("copying steps that jump", () => {
  const colour = (number: number, name: string) =>
    step(number).getAttribute(`data-jump-${name}`)

  it("has copies jump among the copies, in colours of their own", () => {
    setup()
    rootStore.sequencerStore.patch = setJump(patch(), 1, { dest: 2 })
    fireEvent.click(step(2))
    shiftClick(3)
    fireEvent.keyDown(window, { code: "KeyC", ctrlKey: true })
    fireEvent.click(step(10))
    fireEvent.keyDown(window, { code: "KeyV", ctrlKey: true })

    expect(patch().steps[1].jump.dest).toBe(2)
    expect(patch().steps[9].jump.dest).toBe(10)
    expect(colour(10, "source")).not.toBeNull()
    expect(colour(10, "source")).not.toBe(colour(2, "source"))
    // the copy's destination wears the copy's colour, on its own
    expect(colour(11, "dest")).toBe(colour(10, "source"))
    expect(colour(11, "dests")).toBeNull()
  })

  it("marks a step the copy leads to as well, with a second target icon", () => {
    setup()
    rootStore.sequencerStore.patch = setJump(patch(), 0, { dest: 6 })
    expect(colour(7, "dests")).toBeNull()

    choose(1, "Copy")
    choose(3, "Paste")
    expect(patch().steps[2].jump.dest).toBe(6)
    // an icon for each jump, the first jump's first
    expect(colour(7, "dest")).toBe(colour(1, "source"))
    expect(colour(7, "dests")).toBe(
      `${colour(1, "source")},${colour(3, "source")}`,
    )
    expect(step(7).querySelectorAll(".ds-step-jump-destination")).toHaveLength(
      2,
    )
  })
})

describe("an empty step between two with notes", () => {
  it("is a rest, the rest icon where the number was", () => {
    setup()
    choose(4, "Clear")
    expect(step(4)).toHaveAttribute("data-state", "rest")
    expect(step(4)).toHaveTextContent("")
    expect(step(4).querySelector(".ds-step-rest")).not.toBeNull()
    // the state the step holds is left as it is
    expect(patch().steps[3].state).toBe("normal")

    // the steps either side, and an empty one with no notes after it, are not
    expect(step(3)).toHaveTextContent("03")
    expect(step(9)).toHaveAttribute("data-state", "normal")
    expect(step(9)).toHaveTextContent("09")
  })

  it("goes back to a plain empty step once a neighbour is emptied", () => {
    setup()
    choose(4, "Clear")
    choose(5, "Clear")
    expect(step(4)).toHaveAttribute("data-state", "normal")
    expect(step(4)).toHaveTextContent("04")
  })
})

describe("dragging a block around steps", () => {
  const originalCapture = HTMLElement.prototype.setPointerCapture
  const originalRect = HTMLElement.prototype.getBoundingClientRect

  beforeEach(() => {
    HTMLElement.prototype.setPointerCapture = vi.fn()
    // a row of steps, 50px each, from x = 100
    HTMLElement.prototype.getBoundingClientRect = function () {
      const index = Number(this.dataset.stepIndex)
      const [left, top, width] = Number.isNaN(index)
        ? [0, 0, 1000]
        : [100 + index * 50, 100, 40]
      return {
        left,
        top,
        width,
        height: 40,
        right: left + width,
        bottom: top + 40,
        x: left,
        y: top,
        toJSON: () => ({}),
      }
    }
  })

  afterEach(() => {
    HTMLElement.prototype.setPointerCapture = originalCapture
    HTMLElement.prototype.getBoundingClientRect = originalRect
  })

  const frame = () => document.querySelector("[data-grid-frame]") as HTMLElement
  const pointer = (type: string, x: number, y: number) =>
    fireEvent(
      frame(),
      new MouseEvent(type, {
        bubbles: true,
        clientX: x,
        clientY: y,
        button: 0,
      }),
    )

  it("selects the steps it reaches, the first shown in the editor", () => {
    setup()
    pointer("pointerdown", 145, 90)
    pointer("pointermove", 260, 150)
    // steps 2 to 4 span x = 150 to 290
    expect(selected()).toEqual([2, 3, 4])
    expect(screen.getByRole("heading", { name: "Step 02" })).toBeInTheDocument()
    expect(document.querySelector("[data-step-block]")).not.toBeNull()

    // growing it reaches more, and shrinking it lets go of some
    pointer("pointermove", 360, 150)
    expect(selected()).toEqual([2, 3, 4, 5, 6])
    pointer("pointermove", 210, 150)
    expect(selected()).toEqual([2, 3])

    pointer("pointerup", 210, 150)
    expect(document.querySelector("[data-step-block]")).toBeNull()
    expect(selected()).toEqual([2, 3])
  })

  it("takes a press that goes nowhere back to the one step", () => {
    setup()
    fireEvent.click(step(2))
    shiftClick(4)
    pointer("pointerdown", 20, 20)
    pointer("pointerup", 20, 20)
    expect(selected()).toEqual([2])
  })
})

describe("a step's name", () => {
  it("says what the pad draws, not just its number", () => {
    setup()
    let next = setStepState(patch(), 2, "skip")
    next = setJump(next, 0, { dest: 5 })
    act(() => {
      rootStore.sequencerStore.patch = setStepNotes(next, 1, [60, 64, 67])
    })

    expect(step(1)).toHaveAccessibleName("Step 01, 1 note, jump A to step 06")
    expect(step(2)).toHaveAccessibleName("Step 02, 3 notes")
    expect(step(3)).toHaveAccessibleName("Step 03, Skip")
    expect(step(6)).toHaveAccessibleName("Step 06, 1 note, jump A from step 01")
    expect(step(12)).toHaveAccessibleName("Step 12, empty")
  })

  it("letters a jump's crosshairs, pairing source and destination without colour", () => {
    setup()
    act(() => {
      rootStore.sequencerStore.patch = setJump(patch(), 0, { dest: 5 })
    })
    const letters = (number: number) =>
      Array.from(
        step(number).querySelectorAll(".ds-step-jump-letter"),
        (letter) => letter.textContent,
      )
    expect(letters(1)).toEqual(["A"])
    expect(letters(6)).toEqual(["A"])
  })
})

describe("the grid from the keyboard", () => {
  it("is one Tab stop, on the step selected", () => {
    setup()
    fireEvent.click(step(3))
    const stops = grid()
      .getAllByRole("button", { name: /^Step \d+/ })
      .filter((button) => button.tabIndex === 0)
    expect(stops).toEqual([step(3)])
  })

  it("selects the next step with an arrow, and extends with Shift", () => {
    setup()
    fireEvent.click(step(2))
    fireEvent.keyDown(step(2), { key: "ArrowRight" })
    expect(selected()).toEqual([3])
    expect(document.activeElement).toBe(step(3))

    fireEvent.keyDown(step(3), { key: "ArrowRight", shiftKey: true })
    fireEvent.keyDown(step(4), { key: "ArrowRight", shiftKey: true })
    expect(selected()).toEqual([3, 4, 5])
    expect(document.activeElement).toBe(step(5))

    fireEvent.keyDown(step(5), { key: "Home" })
    expect(selected()).toEqual([1])
  })
})

describe("Delete and Backspace in the grid", () => {
  const size = () => patch().size
  const press = (number: number, key = "Delete") =>
    fireEvent.keyDown(step(number), { key })
  const selectLast = (from: number) => {
    // the last step is step `size`; Shift-click reaches it from `from`
    fireEvent.click(step(from))
    shiftClick(size())
  }

  it("removes steps before the end and shortens the sequence, as one undo", () => {
    setup()
    fireEvent.click(step(2))
    shiftClick(3)
    press(2)
    expect(notes().slice(0, 5)).toEqual([60, 63, 64, 65, 66])
    expect(size()).toBe(62)
    // the selection is the step now where the first removed one was
    expect(selected()).toEqual([2])

    rootStore.history.undo()
    expect(notes().slice(0, 5)).toEqual([60, 61, 62, 63, 64])
    expect(size()).toBe(64)
  })

  it("clears steps at the end and keeps the length, with Backspace too", () => {
    setup()
    rootStore.sequencerStore.patch = setStepNotes(patch(), 63, [90])
    selectLast(64)
    press(64, "Backspace")
    expect(patch().steps[63].notes).toEqual([])
    expect(size()).toBe(64)
  })

  it("leaves the steps alone when Delete is typed in a text field", () => {
    setup()
    const field = document.createElement("input")
    document.body.append(field)
    fireEvent.keyDown(field, { key: "Delete" })
    expect(size()).toBe(64)
    expect(notes().slice(0, 4)).toEqual([60, 61, 62, 63])
    field.remove()
  })
})
