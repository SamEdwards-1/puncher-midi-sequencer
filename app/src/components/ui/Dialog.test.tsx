import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { useState } from "react"
import { afterEach, expect, it, vi } from "vitest"
import { Button } from "./Button"
import { Dialog } from "./Dialog"
import { Stepper } from "./Stepper"

afterEach(cleanup)

// a toolbar button behind the dialog, which opens it, and a stepper in it
const App = ({ onClose = vi.fn() }: { onClose?: () => void }) => {
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState(4)
  return (
    <>
      <Button onClick={() => setOpen(true)}>Render audio</Button>
      <Button>Toolbar</Button>
      {open && (
        <Dialog
          feature="audio_export"
          title="Render"
          closeLabel="Cancel"
          onClose={() => {
            onClose()
            setOpen(false)
          }}
        >
          <Stepper
            label="Bars"
            value={value}
            min={1}
            max={16}
            onChange={setValue}
          />
        </Dialog>
      )}
    </>
  )
}

const open = () => {
  const opener = screen.getByRole("button", { name: "Render audio" })
  act(() => opener.focus())
  fireEvent.click(opener)
  return opener
}

it("keeps Tab inside the dialog rather than escaping to the toolbar", () => {
  render(<App />)
  open()
  const cancel = screen.getByRole("button", { name: "Cancel" })
  act(() => cancel.focus())
  fireEvent.keyDown(cancel, { key: "Tab" })
  expect(screen.getByRole("spinbutton", { name: "Bars" })).toHaveFocus()

  fireEvent.keyDown(document.activeElement as Element, {
    key: "Tab",
    shiftKey: true,
  })
  expect(cancel).toHaveFocus()
  // and the panel itself is no Tab stop
  expect(screen.getByRole("dialog")).toHaveAttribute("tabindex", "-1")
})

it("gives the focus back to its opener as it closes, not to the page", async () => {
  render(<App />)
  const opener = open()
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }))
  expect(screen.queryByRole("dialog")).toBeNull()
  // the restore runs in the dialog's effect cleanup
  await act(async () => {})
  expect(opener).toHaveFocus()
})

it("leaves the dialog open when Escape only undoes a stepper's typing", () => {
  const onClose = vi.fn()
  render(<App onClose={onClose} />)
  open()
  const bars = screen.getByRole("spinbutton", { name: "Bars" })
  act(() => bars.focus())
  fireEvent.change(bars, { target: { value: "9" } })
  fireEvent.keyDown(bars, { key: "Escape" })
  expect(onClose).not.toHaveBeenCalled()
  expect(bars).toHaveValue("4")
  expect(bars).toHaveFocus()

  // with nothing left to undo, Escape is the dialog's
  fireEvent.keyDown(bars, { key: "Escape" })
  expect(onClose).toHaveBeenCalledTimes(1)
})
