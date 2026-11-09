import { act, fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { ScrubNumber } from "./ScrubNumber"

const precise = 0.530394
const setup = () => {
  const onChange = vi.fn()
  const onStart = vi.fn()
  const onEnd = vi.fn()
  render(
    <ScrubNumber
      label="Lightness"
      value={precise}
      min={0}
      max={1}
      step={0.005}
      format={(value) => (value * 100).toFixed(1) + "%"}
      parse={(text) => Number.parseFloat(text) / 100}
      onChange={onChange}
      onStart={onStart}
      onEnd={onEnd}
    />,
  )
  return {
    input: screen.getByRole("spinbutton", { name: "Lightness" }),
    onChange,
    onStart,
    onEnd,
  }
}

describe("theme numeric editing", () => {
  it("does not commit a rounded display value when focus leaves an untouched field", () => {
    const s = setup()
    act(() => s.input.focus())
    expect(s.input).toHaveValue("53.0%")
    act(() => s.input.blur())
    expect(s.onChange).not.toHaveBeenCalled()
    expect(s.onStart).not.toHaveBeenCalled()
    expect(s.onEnd).not.toHaveBeenCalled()
  })

  it.each([
    "blur",
    "Enter",
  ])("commits intentionally typed values through %s", (finish) => {
    const s = setup()
    act(() => s.input.focus())
    fireEvent.change(s.input, { target: { value: "54%" } })
    if (finish === "Enter") fireEvent.keyDown(s.input, { key: "Enter" })
    else act(() => s.input.blur())
    expect(s.onChange).toHaveBeenCalledExactlyOnceWith(0.54)
    expect(s.onStart).toHaveBeenCalledOnce()
    expect(s.onEnd).toHaveBeenCalledOnce()
  })

  it("discards intentionally typed values on Escape", () => {
    const s = setup()
    act(() => s.input.focus())
    fireEvent.change(s.input, { target: { value: "54%" } })
    fireEvent.keyDown(s.input, { key: "Escape" })
    expect(s.onChange).not.toHaveBeenCalled()
    expect(s.onStart).not.toHaveBeenCalled()
  })

  it("keeps an actual multi-move drag in one gesture", () => {
    const s = setup()
    fireEvent.mouseDown(s.input, { button: 0, clientX: 20, clientY: 100 })
    fireEvent.mouseMove(document, { buttons: 1, clientX: 20, clientY: 88 })
    fireEvent.mouseMove(document, { buttons: 1, clientX: 20, clientY: 76 })
    fireEvent.mouseUp(document, { button: 0, clientX: 20, clientY: 76 })
    expect(s.onChange).toHaveBeenCalled()
    expect(s.onChange.mock.lastCall?.[0]).not.toBe(precise)
    expect(s.onStart).toHaveBeenCalledOnce()
    expect(s.onEnd).toHaveBeenCalledOnce()
  })
})
