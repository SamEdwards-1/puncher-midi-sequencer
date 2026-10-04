import { createDefaultPatch, PatchJSON } from "@midiseq/core"
import { fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import RootStore from "../../stores/RootStore"
import { ManualTicker } from "../../test/fakes"
import { App } from "../App/App"
import { fitGrid, PLAYING_SCALE, playingReach } from "./gridFit"

const scroller = () =>
  document.querySelector("[data-grid-scroller]") as HTMLElement

const frame = () => document.querySelector("[data-grid-frame]") as HTMLElement

// jsdom lays nothing out, so the column is given a height: 800, from 100 to
// 900 down the window. Given no width, the grid is at its smallest, 288,
// with 3 round it for the playing step and 12 more above and below, which
// leaves 482 under it.
const COLUMN = { top: 100, height: 800 }
const SMALLEST = 288 + 2 * (12 + 3)
const VIEW = COLUMN.height - SMALLEST

const show = (patch: PatchJSON = createDefaultPatch(), width = 0) => {
  vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(
    function (this: Element) {
      return this.hasAttribute("data-grid-scroller") ? COLUMN.height : 0
    },
  )
  // as wide inside as out: a scrollbar drawn over the content takes no room
  for (const side of ["clientWidth", "offsetWidth"] as const) {
    vi.spyOn(HTMLElement.prototype, side, "get").mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.hasAttribute("data-grid-scroller") ? width : 0
    })
  }
  const rootStore = new RootStore({
    requestMIDIAccess: null,
    ticker: new ManualTicker(),
    storage: null,
  })
  rootStore.sequencerStore.patch = patch
  render(<App rootStore={rootStore} />)
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe("the centre column", () => {
  beforeEach(() => show())

  it("scrolls the grid, the actions and the step editor as one", () => {
    const column = within(scroller())
    expect(column.getByRole("button", { name: "Step 1" })).toBeInTheDocument()
    expect(column.getByRole("button", { name: "Hold" })).toBeInTheDocument()
    expect(column.getByText(/Step Editor/)).toBeInTheDocument()
  })

  it("keeps the grid in a layer stuck to the top, over the editors", () => {
    expect(frame().parentElement).toHaveClass("sticky", "top-0")
    expect(frame()).toContainElement(
      screen.getByRole("button", { name: "Step 1" }),
    )
  })

  it("tells the grid how far the column has scrolled, for it to shrink by", () => {
    // the grid's frame alone, so the rest of the column isn't restyled
    expect(frame().style.getPropertyValue("--grid-scroll")).toBe("0px")
    Object.defineProperty(scroller(), "scrollTop", {
      value: 120,
      configurable: true,
    })
    fireEvent.scroll(scroller())
    expect(frame().style.getPropertyValue("--grid-scroll")).toBe("120px")
    expect(scroller().style.getPropertyValue("--grid-scroll")).toBe("")
  })
})

describe("the room round the grid", () => {
  it("is enough on every side for the playing step to grow into", () => {
    for (const columns of [1, 2, 3, 8]) {
      for (const room of [200, 288, 456, 900]) {
        const grid = fitGrid(room, columns)
        const reach = playingReach(grid, columns)
        // half the most a step, a whole column, grows by
        expect(reach).toBeGreaterThanOrEqual(
          (((PLAYING_SCALE - 1) / 2) * grid) / columns,
        )
        // the grid shrinking for it, the whole within the room
        expect(grid + 2 * reach).toBeLessThanOrEqual(room)
        expect(grid + 2 * reach).toBeGreaterThan(room - 2)
      }
    }
  })

  it("pads the frame on every side by the playing step's reach", () => {
    // 2 by 2 in a wide column: the share of its height, 480, less 12 above
    // and below, is 456, which takes a grid of 430 and 13 round it
    show({ ...createDefaultPatch(), size: 4 }, 1000)
    const { style } = frame()
    expect(style.paddingBlock).toBe("25px")
    // the panel's gutters, and the reach added to each
    for (const side of [style.paddingLeft, style.paddingRight]) {
      expect(side).toContain("1rem")
      expect(side).toContain("13px")
    }
    expect(style.paddingRight).toContain("- var(--scrollbar-gutter, 0px)")
    expect(frame().style.height).toBe(
      `max(${288 + 50}px, ${430 + 50}px - var(--grid-scroll))`,
    )
    // and grows the playing step by just as much as it leaves room for
    expect(frame().style.getPropertyValue("--step-playing-scale")).toBe(
      String(PLAYING_SCALE),
    )
  })

  it("keeps the same room as the grid shrinks to its smallest", () => {
    show()
    expect(frame().style.paddingBlock).toBe("15px")
    expect(frame().style.height).toBe(
      `max(${SMALLEST}px, ${SMALLEST}px - var(--grid-scroll))`,
    )
  })
})

describe("the envelope editor, at the column's end", () => {
  beforeEach(() => show())

  const editor = () =>
    document.querySelector("[data-envelope-editor]") as HTMLElement
  const graph = () =>
    Number(
      screen
        .getByRole("application", { name: "Envelope" })
        .querySelector("svg")
        ?.getAttribute("height"),
    )

  // The editor is 216 tall besides its graph, and its top is wherever the
  // column has scrolled it to; its bottom is the window's once it is in
  // view.
  const REST = 216
  const BOTTOM = COLUMN.top + COLUMN.height
  let top = 0
  const bottom = () => top + REST + graph()
  const layOut = () => {
    const rect = (top: number, height: number) =>
      ({ top, bottom: top + height, height }) as DOMRect
    vi.spyOn(scroller(), "getBoundingClientRect").mockReturnValue(
      rect(COLUMN.top, COLUMN.height),
    )
    vi.spyOn(editor(), "getBoundingClientRect").mockImplementation(() =>
      rect(top, REST + graph()),
    )
  }
  const scrollTo = (editorTop: number) => {
    top = editorTop
    fireEvent.scroll(scroller())
  }

  it("keeps room below it to grow into, the view under the smallest grid", () => {
    expect(editor().parentElement).toHaveStyle({ minHeight: `${VIEW}px` })
  })

  it("keeps its graph's own height until it is all in view", () => {
    layOut()
    scrollTo(700)
    expect(graph()).toBe(240)
    // its bottom on the window's
    scrollTo(BOTTOM - REST - 240)
    expect(graph()).toBe(240)
  })

  it("grows as the column scrolls on, its bottom staying at the window's", () => {
    layOut()
    for (const at of [440, 430, 420]) {
      scrollTo(at)
      expect(bottom()).toBe(BOTTOM)
    }
    expect(graph()).toBe(BOTTOM - 420 - REST)
  })

  it("fills the view once the step editor is under the grid, and stops", () => {
    layOut()
    scrollTo(COLUMN.top + SMALLEST)
    expect(bottom()).toBe(BOTTOM)
    expect(REST + graph()).toBe(VIEW)
    scrollTo(COLUMN.top + 280)
    expect(REST + graph()).toBe(VIEW)
  })

  it("shrinks back as the column scrolls back", () => {
    layOut()
    scrollTo(430)
    scrollTo(700)
    expect(graph()).toBe(240)
  })

  it("keeps its bottom at the window's as the step editor above it changes", () => {
    layOut()
    scrollTo(430)
    // a note added above pushes the editor down, with no scroll
    top = 440
    fireEvent.click(screen.getByRole("button", { name: "Add note" }))
    expect(bottom()).toBe(BOTTOM)
  })
})
