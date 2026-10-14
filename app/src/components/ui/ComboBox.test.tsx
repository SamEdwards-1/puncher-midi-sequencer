import { act, fireEvent, render, screen } from "@testing-library/react"
import { useState } from "react"
import { describe, expect, it, vi } from "vitest"
import { format } from "../../localize/format"
import { ComboBox, filterOptions, scrollWithin } from "./ComboBox"

const OPTIONS = [
  { value: "fwd", label: "Forwards" },
  { value: "bwd", label: "Backwards" },
  { value: "fwdbwd", label: "Fwd / Bwd" },
  { value: "bwdfwd", label: "Bwd / Fwd" },
  { value: "random", label: "Random" },
]

// a combo box holding its own value, as a field's setting would
const setup = (disabled = false) => {
  const onChange = vi.fn()
  const Holder = () => {
    const [value, setValue] = useState("bwd")
    return (
      <ComboBox
        aria-label="Direction"
        value={value}
        options={OPTIONS}
        disabled={disabled}
        onChange={(next) => {
          onChange(next)
          setValue(next)
        }}
      />
    )
  }
  render(<Holder />)
  return { field: screen.getByRole("combobox"), onChange }
}

const shownOptions = () =>
  screen.queryAllByRole("option").map((option) => option.textContent)
const lit = () =>
  screen
    .getAllByRole("option")
    .find((option) => option.className.includes("bg-theme"))?.textContent

describe("filterOptions", () => {
  it("matches displayed Persian substrings across bidi isolate boundaries", () => {
    const options = [
      { value: 1, label: format("fa", "صدای {name}", { name: "پیانو" }) },
    ]
    expect(filterOptions(options, "صدای پیانو")).toEqual(options)
    expect(filterOptions(options, "پیانو")).toEqual(options)
    expect(filterOptions(options, "\u2068صدای پیانو\u2069")).toEqual(options)
  })
  it("keeps the options holding the typed text, in their own order", () => {
    expect(filterOptions(OPTIONS, "bwd").map((each) => each.value)).toEqual([
      "fwdbwd",
      "bwdfwd",
    ])
    expect(filterOptions(OPTIONS, " ")).toBe(OPTIONS)
    expect(filterOptions(OPTIONS, null)).toBe(OPTIONS)
  })
})

describe("scrollWithin", () => {
  // a list showing 100px from 0, scrolled down by `scrollTop`, and an item
  // 20px tall at `at` in its content
  const scrolled = (scrollTop: number, at: number) => {
    const container = document.createElement("div")
    const item = document.createElement("div")
    Object.defineProperty(container, "clientHeight", { value: 100 })
    // jsdom's own never moves
    Object.defineProperty(container, "scrollTop", {
      value: scrollTop,
      writable: true,
    })
    container.getBoundingClientRect = () => new DOMRect(0, 0, 100, 100)
    item.getBoundingClientRect = () =>
      new DOMRect(0, at - container.scrollTop, 100, 20)
    scrollWithin(container, item)
    return container.scrollTop
  }

  it("scrolls the list the least it takes to show the item", () => {
    expect(scrolled(0, 40)).toBe(0)
    expect(scrolled(0, 150)).toBe(70)
    expect(scrolled(120, 50)).toBe(50)
  })
})

describe("ComboBox", () => {
  it("highlights the Persian prefix match despite leading bidi isolates", () => {
    render(
      <ComboBox
        aria-label="Voice"
        value={0}
        onChange={vi.fn()}
        options={[
          { value: 0, label: "یک پیانو" },
          { value: 1, label: format("fa", "{name} بزرگ", { name: "پیانو" }) },
        ]}
      />,
    )
    const field = screen.getByRole("combobox")
    act(() => field.focus())
    fireEvent.change(field, { target: { value: "پیانو" } })
    expect(lit()).toBe(format("fa", "{name} بزرگ", { name: "پیانو" }))
  })
  it("drags through the options, down the list as the mouse goes down", () => {
    const { field, onChange } = setup()
    fireEvent.mouseDown(field, { button: 0, clientY: 100 })
    fireEvent.mouseMove(document, { clientY: 110 })
    expect(onChange).toHaveBeenLastCalledWith("fwdbwd")
    // the list shows where the drag has got to
    expect(lit()).toBe("Fwd / Bwd")

    // past the end it stops there, and turns back at once
    fireEvent.mouseMove(document, { clientY: 400 })
    expect(field).toHaveValue("Random")
    fireEvent.mouseMove(document, { clientY: 390 })
    expect(field).toHaveValue("Bwd / Fwd")
    fireEvent.mouseUp(document, { clientY: 390 })

    expect(screen.queryByRole("listbox")).toBeNull()
    expect(field).not.toHaveFocus()
    expect(onChange).toHaveBeenCalledTimes(3)
  })

  it("opens the list on a click that doesn't drag, the value lit", () => {
    const { field, onChange } = setup()
    fireEvent.mouseDown(field, { button: 0, clientY: 100 })
    fireEvent.mouseUp(document, { clientY: 101 })
    expect(field).toHaveFocus()
    expect(field).toHaveAttribute("aria-expanded", "true")
    expect(shownOptions()).toHaveLength(5)
    expect(lit()).toBe("Backwards")
    expect(screen.getByRole("option", { name: "Backwards" })).toHaveAttribute(
      "aria-selected",
      "true",
    )
    expect(onChange).not.toHaveBeenCalled()
  })

  it("narrows the list to what is typed, and Enter picks the lit one", () => {
    const { field, onChange } = setup()
    act(() => field.focus())
    fireEvent.change(field, { target: { value: "bwd" } })
    expect(shownOptions()).toEqual(["Fwd / Bwd", "Bwd / Fwd"])
    // the first that starts with it
    expect(lit()).toBe("Bwd / Fwd")
    fireEvent.keyDown(field, { key: "ArrowUp" })
    expect(lit()).toBe("Fwd / Bwd")
    fireEvent.keyDown(field, { key: "Enter" })
    expect(onChange).toHaveBeenCalledWith("fwdbwd")
    expect(field).toHaveValue("Fwd / Bwd")
    expect(screen.queryByRole("listbox")).toBeNull()
    // not dropped to the page, which would send the keyboard back to the top
    expect(field).toHaveFocus()
  })

  it("takes the lit option when left after typing", () => {
    const { field, onChange } = setup()
    act(() => field.focus())
    fireEvent.change(field, { target: { value: "ran" } })
    act(() => field.blur())
    expect(onChange).toHaveBeenCalledWith("random")
  })

  it("leaves the value as it was on Escape", () => {
    const { field, onChange } = setup()
    act(() => field.focus())
    fireEvent.change(field, { target: { value: "for" } })
    fireEvent.keyDown(field, { key: "Escape" })
    expect(screen.queryByRole("listbox")).toBeNull()
    expect(field).toHaveValue("Backwards")
    act(() => field.blur())
    expect(onChange).not.toHaveBeenCalled()
  })

  it("opens the whole list from its arrow, and picks with a click", () => {
    const { field, onChange } = setup()
    const arrow = document.querySelector("[data-combobox-arrow]") as HTMLElement
    fireEvent.mouseDown(arrow, { button: 0 })
    expect(field).toHaveFocus()
    expect(shownOptions()).toHaveLength(5)
    fireEvent.click(screen.getByRole("option", { name: "Random" }))
    expect(onChange).toHaveBeenCalledWith("random")
    expect(screen.queryByRole("listbox")).toBeNull()

    // and closes it again
    fireEvent.mouseDown(arrow, { button: 0 })
    fireEvent.mouseDown(arrow, { button: 0 })
    expect(screen.queryByRole("listbox")).toBeNull()
  })

  // A field in a sticky toolbar, focused without preventScroll, scrolled the
  // page under it back to where the toolbar would be unstuck; scrollIntoView
  // on the lit option can scroll the page as well as the list.
  it("opens, and moves through the list, without scrolling the page", () => {
    const focus = vi.spyOn(HTMLElement.prototype, "focus")
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView
    try {
      const { field } = setup()
      fireEvent.mouseDown(field, { button: 0, clientY: 100 })
      fireEvent.mouseUp(document, { clientY: 101 })
      fireEvent.keyDown(field, { key: "Escape" })
      act(() => field.blur())
      fireEvent.mouseDown(
        document.querySelector("[data-combobox-arrow]") as HTMLElement,
        { button: 0 },
      )
      fireEvent.keyDown(field, { key: "ArrowDown" })
      fireEvent.keyDown(field, { key: "ArrowDown" })
      expect(lit()).toBe("Bwd / Fwd")

      expect(focus).toHaveBeenCalledTimes(2)
      for (const [options] of focus.mock.calls) {
        expect(options).toEqual({ preventScroll: true })
      }
      expect(scrollIntoView).not.toHaveBeenCalled()
    } finally {
      focus.mockRestore()
      // jsdom has none of its own
      delete (Element.prototype as Partial<Element>).scrollIntoView
    }
  })

  it("neither drags nor opens while disabled", () => {
    const { field, onChange } = setup(true)
    fireEvent.mouseDown(field, { button: 0, clientY: 100 })
    fireEvent.mouseMove(document, { clientY: 200 })
    fireEvent.mouseUp(document, { clientY: 200 })
    fireEvent.mouseDown(
      document.querySelector("[data-combobox-arrow]") as HTMLElement,
      { button: 0 },
    )
    expect(screen.queryByRole("listbox")).toBeNull()
    expect(onChange).not.toHaveBeenCalled()
  })
})
