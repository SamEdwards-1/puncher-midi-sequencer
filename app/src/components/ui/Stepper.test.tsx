import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { useState } from "react"
import { afterEach, expect, it, vi } from "vitest"
import { Field } from "./Field"
import { Stepper, StepperProps } from "./Stepper"

afterEach(cleanup)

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

it("reads down, value, up in the order they are drawn, one Tab stop (1.3.2)", () => {
  const { container } = render(<Held />)
  const parts = [...container.querySelectorAll("button, input")]
  expect(parts.map((part) => part.getAttribute("aria-label"))).toEqual([
    "Bars down",
    "Bars",
    "Bars up",
  ])
  // the keys step it, so its buttons are no Tab stops of their own
  expect(parts[0]).toHaveAttribute("tabindex", "-1")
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
