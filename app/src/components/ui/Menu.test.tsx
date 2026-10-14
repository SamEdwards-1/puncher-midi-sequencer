import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { ContextMenu, MenuBarMenu, MenuItem } from "./Menu"

afterEach(cleanup)

it("anchors RTL menus at the logical start to avoid right-edge overflow", () => {
  render(
    <div dir="rtl">
      <FileMenu />
    </div>,
  )
  fireEvent.click(screen.getByRole("button", { name: "File" }))
  expect(screen.getByRole("menu")).toHaveClass("start-0")
  expect(screen.getByRole("menu")).not.toHaveClass("left-0")
})

const FileMenu = ({ onSave = vi.fn() }: { onSave?: () => void }) => (
  <>
    <MenuBarMenu label="File">
      {(close) => (
        <>
          <MenuItem close={close} onSelect={vi.fn()}>
            New
          </MenuItem>
          <MenuItem close={close} onSelect={vi.fn()} disabled>
            Open recent
          </MenuItem>
          <MenuItem close={close} onSelect={onSave}>
            Save
          </MenuItem>
        </>
      )}
    </MenuBarMenu>
    <button type="button">Sequence</button>
  </>
)

it("keeps the menu open between its controls, closing when focus leaves", () => {
  render(<FileMenu />)
  const title = screen.getByRole("button", { name: "File" })
  act(() => title.focus())
  fireEvent.click(title)
  act(() => screen.getByRole("menuitem", { name: "New" }).focus())
  expect(screen.getByRole("menu", { name: "File" })).toBeInTheDocument()

  act(() => screen.getByRole("button", { name: "Sequence" }).focus())
  expect(screen.queryByRole("menu", { name: "File" })).toBeNull()
  expect(title).toHaveAttribute("aria-expanded", "false")
})

it("takes the focus into the menu as it opens, the arrows moving it on", () => {
  render(<FileMenu />)
  const title = screen.getByRole("button", { name: "File" })
  act(() => title.focus())
  fireEvent.keyDown(title, { key: "ArrowDown" })
  const save = screen.getByRole("menuitem", { name: "Save" })
  expect(screen.getByRole("menuitem", { name: "New" })).toHaveFocus()

  // past the disabled item, and round from the last to the first
  fireEvent.keyDown(document.activeElement as Element, { key: "ArrowDown" })
  expect(save).toHaveFocus()
  fireEvent.keyDown(save, { key: "ArrowDown" })
  expect(screen.getByRole("menuitem", { name: "New" })).toHaveFocus()
})

it("gives the focus back to the title after Escape or a choice", () => {
  const onSave = vi.fn()
  render(<FileMenu onSave={onSave} />)
  const title = screen.getByRole("button", { name: "File" })
  act(() => title.focus())
  fireEvent.click(title)
  fireEvent.keyDown(document.activeElement as Element, { key: "Escape" })
  expect(screen.queryByRole("menu")).toBeNull()
  expect(title).toHaveFocus()

  fireEvent.click(title)
  fireEvent.click(screen.getByRole("menuitem", { name: "Save" }))
  expect(onSave).toHaveBeenCalledTimes(1)
  expect(screen.queryByRole("menu")).toBeNull()
  expect(title).toHaveFocus()
})

it("closes a context menu once Tab takes the focus out of it", () => {
  const onClose = vi.fn()
  render(
    <>
      <ContextMenu label="Step" at={{ x: 0, y: 0 }} onClose={onClose}>
        {(close) => (
          <MenuItem close={close} onSelect={vi.fn()}>
            Copy
          </MenuItem>
        )}
      </ContextMenu>
      <button type="button">Sequence</button>
    </>,
  )
  expect(screen.getByRole("menuitem", { name: "Copy" })).toHaveFocus()
  act(() => screen.getByRole("button", { name: "Sequence" }).focus())
  expect(onClose).toHaveBeenCalledTimes(1)
})
