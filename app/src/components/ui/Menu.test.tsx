import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { MenuBarMenu, MenuItem } from "./Menu"

afterEach(cleanup)

it("keeps the menu open between its controls, closing when focus leaves", () => {
  render(
    <>
      <MenuBarMenu label="File">
        {(close) => (
          <MenuItem close={close} onSelect={vi.fn()}>
            New
          </MenuItem>
        )}
      </MenuBarMenu>
      <button type="button">Sequence</button>
    </>,
  )
  const title = screen.getByRole("button", { name: "File" })
  act(() => title.focus())
  fireEvent.click(title)
  act(() => screen.getByRole("button", { name: "New" }).focus())
  expect(screen.getByRole("menu", { name: "File" })).toBeInTheDocument()

  act(() => screen.getByRole("button", { name: "Sequence" }).focus())
  expect(screen.queryByRole("menu", { name: "File" })).toBeNull()
  expect(title).toHaveAttribute("aria-expanded", "false")
})
