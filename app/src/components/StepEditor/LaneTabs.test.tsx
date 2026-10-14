import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { useState } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { LaneTab, LaneTabs } from "./LaneTabs"

// jsdom lays nothing out, so every tab is 80 wide in a row of 300
const widths = (tab: number, row: number) => {
  const offset = vi
    .spyOn(HTMLElement.prototype, "offsetWidth", "get")
    .mockReturnValue(tab)
  const client = vi
    .spyOn(HTMLElement.prototype, "clientWidth", "get")
    .mockReturnValue(row)
  return () => {
    offset.mockRestore()
    client.mockRestore()
  }
}

const tabs: LaneTab[] = [
  { key: "v1", label: "Velocity 1", voice: 0 },
  { key: "v2", label: "Velocity 2", voice: 1 },
  { key: "v3", label: "Velocity 3", voice: 2 },
  { key: "v4", label: "Velocity 4", voice: 3 },
  { key: "cc1", label: "CC 74" },
  { key: "cc2", label: "CC 75" },
]

const shownTabs = () => screen.getAllByRole("tab").map((tab) => tab.textContent)

describe("lane tabs", () => {
  it("places remove buttons at the logical end beside RTL end padding", () => {
    render(
      <div dir="rtl">
        <LaneTabs
          label="Lanes"
          tabs={[
            {
              key: "cc",
              label: "CC 74",
              remove: {
                label: "Remove CC",
                title: "Remove CC",
                onRemove: vi.fn(),
              },
            },
          ]}
          open={0}
          onSelect={vi.fn()}
          onAdd={vi.fn()}
          addLabel="Add CC"
        />
      </div>,
    )
    expect(screen.getByLabelText("Remove CC")).toHaveClass("end-1")
    expect(screen.getByLabelText("Remove CC")).not.toHaveClass("right-1")
  })

  it("moves RTL tabs in visual arrow order and wraps at both ends", () => {
    restore()
    restore = widths(80, 2000)
    const { onSelect } = renderTabs()
    const all = screen.getAllByRole("tab")
    const [first, second] = all
    // jsdom does not inherit direction from ancestors as browsers do.
    first.style.direction = "rtl"
    second.style.direction = "rtl"
    all[5].style.direction = "rtl"
    fireEvent.keyDown(first, { key: "ArrowLeft" })
    expect(onSelect).toHaveBeenLastCalledWith(1)
    fireEvent.keyDown(second, { key: "ArrowRight" })
    expect(onSelect).toHaveBeenLastCalledWith(0)
    fireEvent.keyDown(first, { key: "ArrowRight" })
    expect(onSelect).toHaveBeenLastCalledWith(5)
    fireEvent.keyDown(all[5], { key: "ArrowLeft" })
    expect(onSelect).toHaveBeenLastCalledWith(0)
  })

  let restore: () => void
  beforeEach(() => {
    // 300 less the + leaves 272; less the menu, 228: two tabs of 80
    restore = widths(80, 300)
  })
  afterEach(() => restore())

  const renderTabs = (open = 0) => {
    const onSelect = vi.fn()
    const onAdd = vi.fn()
    render(
      <LaneTabs
        label="Lanes"
        tabs={tabs}
        open={open}
        onSelect={onSelect}
        onAdd={onAdd}
        addLabel="Add CC"
      />,
    )
    return { onSelect, onAdd }
  }

  it("shows the tabs that fit and puts the rest in a menu", () => {
    renderTabs()
    expect(shownTabs()).toEqual(["Velocity 1", "Velocity 2"])
    const more = screen.getByRole("button", { name: "More lanes" })
    expect(more).toHaveTextContent("4")
    // and the + stays on the row
    expect(screen.getByRole("button", { name: "Add CC" })).toBeInTheDocument()
  })

  it("keeps the open tab on the row", () => {
    renderTabs(5)
    expect(shownTabs()).toEqual(["Velocity 1", "CC 75"])
  })

  it("opens a lane chosen from the menu", () => {
    const { onSelect } = renderTabs()
    fireEvent.click(screen.getByRole("button", { name: "More lanes" }))
    const menu = within(screen.getByRole("menu", { name: "More lanes" }))
    expect(
      menu.getAllByRole("menuitem").map((item) => item.textContent),
    ).toEqual(["Velocity 3", "Velocity 4", "CC 74", "CC 75"])

    fireEvent.click(menu.getByRole("menuitem", { name: "CC 74" }))
    expect(onSelect).toHaveBeenCalledWith(4)
    expect(screen.queryByRole("menu")).toBeNull()
  })

  it("closes the menu on Escape or a click elsewhere", () => {
    renderTabs()
    const more = screen.getByRole("button", { name: "More lanes" })
    fireEvent.click(more)
    fireEvent.keyDown(document, { key: "Escape" })
    expect(screen.queryByRole("menu")).toBeNull()

    fireEvent.click(more)
    fireEvent.pointerDown(document.body)
    expect(screen.queryByRole("menu")).toBeNull()
  })

  it("has no menu when every tab fits", () => {
    restore()
    restore = widths(40, 600)
    renderTabs()
    expect(shownTabs()).toHaveLength(6)
    expect(screen.queryByRole("button", { name: "More lanes" })).toBeNull()
  })

  it("has an × on a tab that can be removed, which removes it", () => {
    restore()
    restore = widths(80, 2000)
    const onRemove = vi.fn()
    render(
      <LaneTabs
        label="Lanes"
        tabs={[
          { key: "v1", label: "Velocity 1", voice: 0 },
          {
            key: "cc1",
            label: "CC 74",
            remove: { label: "Remove CC", title: "Remove CC", onRemove },
          },
        ]}
        open={0}
        onSelect={vi.fn()}
        onAdd={vi.fn()}
        addLabel="Add CC"
      />,
    )
    // the mouse's alone, hidden from the tablist: Delete is the keyboard's
    const removes = screen.getAllByLabelText("Remove CC")
    expect(removes).toHaveLength(1)
    fireEvent.click(removes[0])
    expect(onRemove).toHaveBeenCalledTimes(1)
  })

  it("hands the focus to the open tab once an × has taken its tab away", () => {
    restore()
    restore = widths(80, 2000)
    const Tabs = () => {
      const [ccs, setCCs] = useState(["CC 74", "CC 75"])
      return (
        <LaneTabs
          label="Lanes"
          tabs={[
            { key: "v1", label: "Velocity 1", voice: 0 },
            ...ccs.map((cc) => ({
              key: cc,
              label: cc,
              remove: {
                label: `Remove CC · ${cc}`,
                title: "Remove CC",
                onRemove: () => setCCs(ccs.filter((each) => each !== cc)),
              },
            })),
          ]}
          open={0}
          onSelect={vi.fn()}
          onAdd={vi.fn()}
          addLabel="Add CC"
        />
      )
    }
    render(<Tabs />)
    const remove = screen.getByLabelText("Remove CC · CC 75")
    remove.focus()
    fireEvent.click(remove)
    expect(shownTabs()).toEqual(["Velocity 1", "CC 74"])
    expect(screen.getByRole("tab", { name: "Velocity 1" })).toHaveFocus()
  })

  it("is one Tab stop, the arrows choosing among the tabs shown", () => {
    restore()
    restore = widths(80, 2000)
    const Tabs = () => {
      const [open, setOpen] = useState(0)
      return (
        <LaneTabs
          label="Lanes"
          tabs={tabs}
          open={open}
          onSelect={setOpen}
          onAdd={vi.fn()}
          addLabel="Add CC"
        />
      )
    }
    render(<Tabs />)
    const first = screen.getByRole("tab", { name: "Velocity 1" })
    expect(
      screen.getAllByRole("tab").map((tab) => tab.getAttribute("tabindex")),
    ).toEqual(["0", "-1", "-1", "-1", "-1", "-1"])

    act(() => first.focus())
    fireEvent.keyDown(first, { key: "ArrowRight" })
    const second = screen.getByRole("tab", { name: "Velocity 2" })
    expect(second).toHaveAttribute("aria-selected", "true")
    expect(second).toHaveFocus()
    fireEvent.keyDown(second, { key: "ArrowLeft" })
    fireEvent.keyDown(first, { key: "ArrowLeft" })
    expect(screen.getByRole("tab", { name: "CC 75" })).toHaveFocus()
  })

  it("removes the focused tab with Delete, where it can be removed", () => {
    restore()
    restore = widths(80, 2000)
    const onRemove = vi.fn()
    render(
      <LaneTabs
        label="Lanes"
        tabs={[
          { key: "v1", label: "Velocity 1", voice: 0 },
          {
            key: "cc1",
            label: "CC 74",
            remove: { label: "Remove CC", title: "Remove CC", onRemove },
          },
        ]}
        open={1}
        onSelect={vi.fn()}
        onAdd={vi.fn()}
        addLabel="Add CC"
      />,
    )
    fireEvent.keyDown(screen.getByRole("tab", { name: "Velocity 1" }), {
      key: "Delete",
    })
    expect(onRemove).not.toHaveBeenCalled()
    fireEvent.keyDown(screen.getByRole("tab", { name: "CC 74" }), {
      key: "Delete",
    })
    expect(onRemove).toHaveBeenCalledTimes(1)
  })

  it("takes the focus into the overflow menu, and Escape gives it back", () => {
    renderTabs()
    const more = screen.getByRole("button", { name: "More lanes" })
    act(() => more.focus())
    fireEvent.click(more)
    expect(screen.getByRole("menuitem", { name: "Velocity 3" })).toHaveFocus()
    fireEvent.keyDown(document.activeElement as Element, { key: "Escape" })
    expect(screen.queryByRole("menu")).toBeNull()
    expect(more).toHaveFocus()
  })

  it("says a dimmed tab is off, not by its shade alone", () => {
    render(
      <LaneTabs
        label="Lanes"
        tabs={[{ key: "v1", label: "Velocity 1", voice: 0, off: true }]}
        open={0}
        onSelect={vi.fn()}
        onAdd={vi.fn()}
        addLabel="Add CC"
      />,
    )
    expect(screen.getByRole("tab")).toHaveAccessibleName("Velocity 1")
    expect(screen.getByRole("tab")).toHaveAccessibleDescription("(off)")
  })
})
