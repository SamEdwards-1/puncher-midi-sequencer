import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { createDefaultPatch, PatchJSON } from "@midiseq/core"
import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import RootStore from "../../stores/RootStore"
import { ManualTicker } from "../../test/fakes"
import { App } from "../App/App"
import { GRID_BREATHING, GRID_GAP } from "./SequenceGrid"

const scroller = () =>
  document.querySelector("[data-grid-scroller]") as HTMLElement

const frame = () => document.querySelector("[data-grid-frame]") as HTMLElement

// jsdom lays nothing out, so the column is given a height: 800, from 100 to
// 900 down the window. Given no width, the grid uses 85px-wide steps, 6 px
// apart, and breathes 42 px above and below them.
const COLUMN = { top: 100, height: 800 }
const PHI = 1.618034
const layerAtWidth = (width: number, columns: number, rows: number) =>
  ((width - (columns - 1) * 6) / columns / PHI) * rows + (rows - 1) * 6 + 2 * 42
const SMALLEST = layerAtWidth(4 * 85 + 3 * 6, 4, 4)
const VIEW = COLUMN.height - SMALLEST

const show = (
  patch: PatchJSON = { ...createDefaultPatch(), size: 16 },
  width = 0,
) => {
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
    expect(
      column.getByRole("region", { name: "Step Editor" }),
    ).toBeInTheDocument()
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
  it("preserves eight columns for 64 steps even in a narrow panel", () => {
    show({ ...createDefaultPatch(), size: 64 }, 400)
    const grid = screen.getByRole("button", { name: "Step 1" })
      .parentElement as HTMLElement
    expect(grid.style.gridTemplateColumns).toBe("repeat(8, minmax(0, 1fr))")
    expect(grid.style.gridTemplateRows).toBe("repeat(8, auto)")
  })

  it("keeps 64-step grids at the reference minimum size", () => {
    show({ ...createDefaultPatch(), size: 64 })
    expect(frame().style.paddingInline).toBe("var(--grid-step-height)")
    expect(frame().style.getPropertyValue("--grid-height")).toContain(
      `${layerAtWidth(8 * 85 + 7 * 6, 8, 8)}px`,
    )
  })

  it("breathes the scale's grid step above and below the steps", () => {
    show({ ...createDefaultPatch(), size: 4 }, 1200)
    const { style } = frame()
    expect(style.paddingBlock).toBe("var(--midiseq-space-grid)")
    expect(style.paddingInline).toBe("var(--grid-step-height)")
    expect(style.height).toBe("var(--grid-height)")
    expect(style.getPropertyValue("--grid-height")).toBe(
      `max(${layerAtWidth(2 * 85 + 6, 2, 2)}px, 480px - var(--grid-scroll))`,
    )
    expect(style.getPropertyValue("--grid-step-height")).toBe(
      "calc((var(--grid-height) - 1 * var(--midiseq-space-group) - 2 * var(--midiseq-space-grid)) / 2)",
    )
  })

  // The sums above are in px; the styles take the steps from the stylesheet.
  it("lays the grid out with the spacing scale's own steps", () => {
    const css = readFileSync(
      resolve(import.meta.dirname, "../../styles.css"),
      "utf8",
    )
    const step = (name: string) =>
      Number(css.match(new RegExp(`--midiseq-space-${name}:\\s*(\\d+)px`))?.[1])
    expect(GRID_GAP).toBe(step("group"))
    expect(GRID_BREATHING).toBe(step("grid"))
  })

  describe("left to the editors under it", () => {
    const rect = (top: number, height: number) =>
      ({ top, bottom: top + height, height }) as DOMRect
    // The editors start at 580 and run on to the roll's end, the roll at
    // its own height, so they are `height` tall; told so as they draw.
    const measure = (height: number) => {
      const editors = document.querySelector(
        "[data-column-editors]",
      ) as HTMLElement
      const timeline = document.querySelector("[data-timeline]") as HTMLElement
      vi.spyOn(editors, "getBoundingClientRect").mockReturnValue(
        rect(580, height),
      )
      vi.spyOn(timeline, "getBoundingClientRect").mockReturnValue(
        rect(580 + height - 280, 280),
      )
      fireEvent.click(screen.getByRole("button", { name: "Add note" }))
    }

    it("starts the grid no taller than leaves them all in view", () => {
      // as wide as gives it 60% of the column, 480
      show({ ...createDefaultPatch(), size: 4 }, 1200)
      measure(400)
      expect(frame().style.getPropertyValue("--grid-height")).toBe(
        `max(${layerAtWidth(2 * 85 + 6, 2, 2)}px, 400px - var(--grid-scroll))`,
      )
    })

    it("leaves the grid as tall as it would be where they fit", () => {
      show({ ...createDefaultPatch(), size: 4 }, 1200)
      measure(200)
      expect(frame().style.getPropertyValue("--grid-height")).toContain(
        "480px - var(--grid-scroll)",
      )
    })

    it("never starts the grid under its smallest", () => {
      show({ ...createDefaultPatch(), size: 4 }, 1200)
      const smallest = layerAtWidth(2 * 85 + 6, 2, 2)
      measure(780)
      expect(frame().style.getPropertyValue("--grid-height")).toBe(
        `max(${smallest}px, ${smallest}px - var(--grid-scroll))`,
      )
    })
  })

  describe("where the lanes and the roll don't fit under it", () => {
    const rect = (top: number, height: number) =>
      ({ top, bottom: top + height, height }) as DOMRect
    // The editors start at 580 and the lanes `lanes` further down them.
    const measure = (lanes: number) => {
      const editors = document.querySelector(
        "[data-column-editors]",
      ) as HTMLElement
      const timeline = document.querySelector("[data-timeline]") as HTMLElement
      vi.spyOn(editors, "getBoundingClientRect").mockReturnValue(
        rect(580, lanes + 600),
      )
      vi.spyOn(timeline, "getBoundingClientRect").mockReturnValue(
        rect(580 + lanes, 600),
      )
      fireEvent.click(screen.getByRole("button", { name: "Add note" }))
    }
    const scrollTo = (top: number) => {
      Object.defineProperty(scroller(), "scrollTop", {
        value: top,
        configurable: true,
        writable: true,
      })
      fireEvent.scroll(scroller())
    }
    const lift = () => frame().style.getPropertyValue("--grid-lift")

    beforeEach(() => show())

    it("stays put until the lanes reach it at its smallest", () => {
      measure(300)
      expect(frame().style.top).toBe("calc(-1 * var(--grid-lift))")
      // the grid starts at its smallest, so the lanes reach it once the
      // column has scrolled as far as they are down the editors
      scrollTo(300)
      expect(lift()).toBe("0px")
      expect(scroller().style.scrollPaddingTop).toBe(`${SMALLEST}px`)
    })

    // A dot under the grid can't be clicked, and a browser bringing it into
    // view for the keyboard scrolled the column back up by most of the grid.
    it("gives way to them, going up as they push it, so they are never under it", () => {
      measure(300)
      scrollTo(420)
      expect(lift()).toBe("120px")
      // what focus scrolls to only has to clear what shows of the grid
      expect(scroller().style.scrollPaddingTop).toBe(`${SMALLEST - 120}px`)
      scrollTo(350)
      expect(lift()).toBe("50px")
    })

    it("follows them as they move with no scroll", () => {
      measure(300)
      scrollTo(420)
      // a note added to the step editor above moves them down a row
      measure(340)
      expect(lift()).toBe("80px")
    })

    // Shift+Tab from the lanes into the step editor scrolls the column up,
    // and the lanes take the grid back down as it goes: a browser bringing
    // the button to the nearest edge, below what showed of the grid, left
    // it under the grid.
    describe("focus brought up from above the lanes", () => {
      const button = () => screen.getByRole("button", { name: "Add note" })
      // the button `top` down the column, from 100 down the window
      const focusAt = (top: number) => {
        vi.spyOn(scroller(), "getBoundingClientRect").mockReturnValue(
          rect(COLUMN.top, COLUMN.height),
        )
        vi.spyOn(button(), "getBoundingClientRect").mockReturnValue(
          rect(COLUMN.top + top, 27),
        )
        act(() => button().focus())
      }

      beforeEach(() => {
        measure(300)
        scrollTo(420)
        button().blur()
      })

      it("goes on up to below the grid at its smallest, where it stays", () => {
        // under the 120 px lifted grid's bottom
        focusAt(SMALLEST - 150)
        expect(scroller().scrollTop).toBeCloseTo(420 - 150)
      })

      it("is left where it shows below the lifted grid", () => {
        focusAt(SMALLEST - 100)
        expect(scroller().scrollTop).toBe(420)
      })

      it("is left where a press focuses it", () => {
        fireEvent.pointerDown(button())
        focusAt(SMALLEST - 150)
        expect(scroller().scrollTop).toBe(420)
      })
    })
  })

  it("keeps the same room as the grid shrinks to its smallest", () => {
    show()
    expect(frame().style.paddingBlock).toBe("var(--midiseq-space-grid)")
    expect(frame().style.getPropertyValue("--grid-height")).toBe(
      `max(${SMALLEST}px, ${SMALLEST}px - var(--grid-scroll))`,
    )
  })
})

describe("the lanes and the roll, at the column's end", () => {
  beforeEach(() => show())

  // the lanes, the lane tabs and tools, and the roll, measured as one
  const editor = () => document.querySelector("[data-timeline]") as HTMLElement
  const graph = () =>
    Number(
      screen
        .getByRole("application", { name: "Envelope" })
        .querySelector("svg")
        ?.getAttribute("height"),
    )

  // The lanes and the editor are 216 tall besides the graph, and their top
  // is wherever the column has scrolled it to; their bottom is the window's
  // once it is in view.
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

  it("holds the lanes over the roll, so they are in view as it fills it", () => {
    expect(editor().firstElementChild).toBe(
      screen.getByRole("region", { name: "Patterns" }),
    )
    expect(editor()).toContainElement(
      screen.getByRole("application", { name: "Envelope" }),
    )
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
      expect(bottom()).toBeCloseTo(BOTTOM, 0)
    }
    expect(graph()).toBe(BOTTOM - 420 - REST)
  })

  it("fills the view once the step editor is under the grid, and stops", () => {
    layOut()
    // The graph rounds its height to whole pixels; the grid is fractional.
    scrollTo(COLUMN.top + SMALLEST)
    expect(bottom()).toBeCloseTo(BOTTOM, 0)
    expect(REST + graph()).toBeCloseTo(VIEW, 0)
    scrollTo(COLUMN.top + SMALLEST - 38)
    expect(REST + graph()).toBeCloseTo(VIEW, 0)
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
    expect(bottom()).toBeCloseTo(BOTTOM, 0)
  })
})
