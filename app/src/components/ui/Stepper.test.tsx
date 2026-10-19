import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { useState } from "react"
import { afterEach, expect, it, vi } from "vitest"
import { Field } from "./Field"
import { Stepper, StepperProps } from "./Stepper"

afterEach(cleanup)
afterEach(() => vi.useRealTimers())

const Held = (props: Partial<StepperProps>) => {
  const [value, setValue] = useState(props.value ?? 4)
  return (
    <Stepper
      label="Bars"
      min={1}
      max={16}
      {...props}
      value={value}
      onChange={(next) => {
        props.onChange?.(next)
        setValue(next)
      }}
    />
  )
}

it.each([
  "leave",
  "blur",
])("releases a drag on window %s without resuming on return", (end) => {
  const onChange = vi.fn()
  render(<Held onChange={onChange} />)
  fireEvent.mouseDown(screen.getByRole("spinbutton"), { clientY: 100 })
  fireEvent.mouseMove(document, { clientY: 80 })
  expect(document.documentElement.dataset.midiseqDragging).toBe("")
  if (end === "leave") fireEvent.mouseOut(document, { relatedTarget: null })
  else fireEvent.blur(window)
  expect(document.documentElement.dataset.midiseqDragging).toBeUndefined()
  const calls = onChange.mock.calls.length
  fireEvent.mouseMove(document, { clientY: 20 })
  expect(onChange).toHaveBeenCalledTimes(calls)
  fireEvent.mouseUp(document)
})

it.each([
  "up",
  "down",
])("accelerates held %s steps and stops on release without an extra click", (direction) => {
  vi.useFakeTimers()
  const onChange = vi.fn()
  render(<Held value={500} max={1000} onChange={onChange} />)
  const button = screen.getByRole("button", { name: `Bars ${direction}` })
  fireEvent.mouseDown(button)
  act(() => vi.advanceTimersByTime(1000))
  const first = onChange.mock.calls.length
  expect(first).toBeGreaterThan(1)
  act(() => vi.advanceTimersByTime(1000))
  expect(onChange.mock.calls.length - first).toBeGreaterThan(first)
  const calls = onChange.mock.calls.length
  expect(onChange.mock.lastCall?.[0]).toBe(
    500 + (direction === "up" ? calls : -calls),
  )
  fireEvent.mouseUp(document)
  fireEvent.click(button, { detail: 1 })
  act(() => vi.advanceTimersByTime(1000))
  expect(onChange).toHaveBeenCalledTimes(calls)
})

it("stops a held button on window exit and unmount, while short clicks stay single steps", () => {
  vi.useFakeTimers()
  const onChange = vi.fn()
  const { unmount } = render(<Held onChange={onChange} />)
  const button = screen.getByRole("button", { name: "Bars up" })
  fireEvent.mouseDown(button)
  fireEvent.mouseUp(document)
  fireEvent.click(button)
  expect(onChange).toHaveBeenLastCalledWith(5)
  fireEvent.mouseDown(button)
  fireEvent.mouseOut(document, { relatedTarget: null })
  act(() => vi.advanceTimersByTime(1000))
  expect(onChange).toHaveBeenCalledTimes(1)
  fireEvent.mouseDown(button)
  unmount()
  act(() => vi.advanceTimersByTime(1000))
  expect(onChange).toHaveBeenCalledTimes(1)
})

it("is a spinbutton with its range, not a bare text box (4.1.2)", () => {
  render(<Held />)
  const bars = screen.getByRole("spinbutton", { name: "Bars" })
  expect(bars).toHaveAttribute("aria-valuenow", "4")
  expect(bars).toHaveAttribute("aria-valuemin", "1")
  expect(bars).toHaveAttribute("aria-valuemax", "16")
})

it("steps with the Up and Down keys, not only its buttons", () => {
  const onChange = vi.fn()
  render(<Held onChange={onChange} />)
  const bars = screen.getByRole("spinbutton", { name: "Bars" })
  bars.focus()
  fireEvent.keyDown(bars, { key: "ArrowUp" })
  expect(onChange).toHaveBeenLastCalledWith(5)
  fireEvent.keyDown(bars, { key: "ArrowDown" })
  fireEvent.keyDown(bars, { key: "ArrowDown" })
  expect(onChange).toHaveBeenLastCalledWith(3)
  expect(bars).toHaveAttribute("aria-valuenow", "3")
})

it("keeps a formatted value that can't be typed focusable and steppable", () => {
  const onChange = vi.fn()
  render(<Held format={(bars) => `${bars} bars`} onChange={onChange} />)
  const bars = screen.getByRole("spinbutton", { name: "Bars" })
  expect(bars).toHaveAttribute("tabindex", "0")
  expect(bars).toHaveAttribute("aria-valuetext", "4 bars")
  fireEvent.keyDown(bars, { key: "ArrowUp" })
  expect(onChange).toHaveBeenLastCalledWith(5)
})

it("reads value, down, up in the order they are drawn, one Tab stop (1.3.2)", () => {
  const { container } = render(<Held />)
  const parts = [...container.querySelectorAll("button, input")]
  expect(parts.map((part) => part.getAttribute("aria-label"))).toEqual([
    "Bars",
    "Bars down",
    "Bars up",
  ])
  // the keys step it, so its buttons are no Tab stops of their own
  expect(parts[1]).toHaveAttribute("tabindex", "-1")
  expect(parts[2]).toHaveAttribute("tabindex", "-1")
})

it("focuses the value, not pressing down, when its row's label is clicked", () => {
  const onChange = vi.fn()
  render(
    <Field label="Tempo">
      <Held label="Tempo" onChange={onChange} />
    </Field>,
  )
  fireEvent.click(screen.getByText("Tempo"))
  expect(onChange).not.toHaveBeenCalled()
  expect(screen.getByRole("spinbutton", { name: "Tempo" })).toHaveFocus()
})
