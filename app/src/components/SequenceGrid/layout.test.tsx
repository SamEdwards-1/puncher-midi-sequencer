import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { createDefaultPatch, PatchJSON } from "@midiseq/core"
import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import RootStore from "../../stores/RootStore"
import { frame as envelopeFrame } from "../../test/envelopeEditor"
import { ManualTicker } from "../../test/fakes"
import { stepName } from "../../test/names"
import { App } from "../App/App"
import {
  GRID_BREATHING,
  GRID_BREATHING_BELOW,
  GRID_GAP,
  SCALE_ROOM,
} from "./SequenceGrid"

const scroller = () =>
  document.querySelector("[data-grid-scroller]") as HTMLElement

const frame = () => document.querySelector("[data-grid-frame]") as HTMLElement

// The grid handles a scroll in the next animation frame; this runs that
// frame straight away.
const scroll = () => {
  const queued: FrameRequestCallback[] = []
  const spy = vi
    .spyOn(window, "requestAnimationFrame")
    .mockImplementation((callback) => queued.push(callback))
  fireEvent.scroll(scroller())
  spy.mockRestore()
  act(() => {
    for (const callback of queued) {
      callback(performance.now())
    }
  })
}

// jsdom lays nothing out, so the column is given a height: 800, from 100 to
// 900 down the window. Given no width, the grid uses 85px-wide steps, 6 px
// apart, with a 42 px header and 16 px between the pads and each row.
const COLUMN = { top: 100, height: 800 }
const PHI = 1.618034
const layerAtWidth = (width: number, columns: number, rows: number) =>
  ((width - (columns - 1) * 6) / columns / PHI) * rows +
  (rows - 1) * 6 +
  42 +
  16 +
  16
const SMALLEST = layerAtWidth(4 * 85 + 3 * 6, 4, 4)
// Voice leading's wheel at its smallest, 28rem, and the room round it: the
// least the four views' shared height can be
const SHARED = 28 * 16 + 42 + 16 + 16
// the view under the sequence row, which jsdom gives no height
const VIEW = COLUMN.height

const show = (
  patch: PatchJSON = { ...createDefaultPatch(), size: 16 },
  width = 0,
  height = COLUMN.height,
) => {
  vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(
    function (this: Element) {
      return this.hasAttribute("data-grid-scroller") ? height : 0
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
  return rootStore
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe("the centre column", () => {
  beforeEach(() => show())

  it("scrolls the grid, the actions and the step editor as one", () => {
    const column = within(scroller())
    expect(
      column.getByRole("button", { name: stepName(1) }),
    ).toBeInTheDocument()
    expect(column.getByRole("button", { name: "Hold" })).toBeInTheDocument()
    expect(
      column.getByRole("region", { name: "Step Editor" }),
    ).toBeInTheDocument()
  })

  it("keeps the sequence row stuck to the top, over the grid", () => {
    const row = document.querySelector("[data-sticky-row]") as HTMLElement
    expect(row).toHaveClass("sticky", "top-0", "z-20")
    expect(row).toContainElement(
      document.querySelector("[data-sequence-row]") as HTMLElement,
    )
  })

  it("keeps the grid in a layer stuck under the row, over the editors", () => {
    expect(frame().parentElement).toHaveClass("sticky", "z-10")
    expect(frame()).toContainElement(
      screen.getByRole("button", { name: stepName(1) }),
    )
  })

  it("tells the grid how far the column has scrolled, for it to shrink by", () => {
    // the grid's frame alone, so the rest of the column isn't restyled
    expect(frame().style.getPropertyValue("--grid-scroll")).toBe("0px")
    Object.defineProperty(scroller(), "scrollTop", {
      value: 120,
      configurable: true,
    })
    scroll()
    expect(frame().style.getPropertyValue("--grid-scroll")).toBe("120px")
    expect(scroller().style.getPropertyValue("--grid-scroll")).toBe("")
  })
})

describe("the room round the grid", () => {
  it("reserves the same Chords width for the grid and actions and extends the rail through the actions", () => {
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(
      function (this: HTMLElement) {
        return this.firstElementChild?.hasAttribute("data-action-buttons")
          ? 52
          : 0
      },
    )
    show({ ...createDefaultPatch(), size: 16 }, 1200)
    const actions = scroller().querySelector(
      "[data-action-buttons]",
    )?.parentElement
    const toggle = screen.getByRole("button", { name: "Chords" })
    fireEvent.click(toggle)
    expect(scroller().style.getPropertyValue("--swatch-space")).toBe("224px")
    expect(actions?.style.marginRight).toBe("var(--swatch-space)")
    expect(frame().style.marginRight).toBe("var(--swatch-space)")
    expect(toggle.closest("aside")?.style.bottom).toBe("-52px")
    fireEvent.click(toggle)
    expect(scroller().style.getPropertyValue("--swatch-space")).toBe("32px")
  })
  it("keeps the view tabs instead of duplicate action icons after scrolling back up in Intervals", () => {
    show({ ...createDefaultPatch(), size: 16 }, 1200)
    const tabs = screen.getByRole("tablist", { name: "Step view" })
    fireEvent.click(within(tabs).getByRole("tab", { name: "Intervals" }))
    const actions = scroller().querySelector("[data-action-buttons]")
      ?.parentElement as HTMLElement
    // The chart and the row beneath it move together without resizing.
    const bottom = () => 500 - scroller().scrollTop
    vi.spyOn(frame(), "getBoundingClientRect").mockImplementation(
      () => new DOMRect(0, bottom() - 400, 1200, 400),
    )
    vi.spyOn(actions, "getBoundingClientRect").mockImplementation(
      () => new DOMRect(0, bottom(), 1200, 60),
    )
    scroller().scrollTop = 600
    scroll()
    scroller().scrollTop = 0
    scroll()
    expect(tabs).toBeVisible()
    expect(frame().querySelector("[data-action-icons]")).toHaveAttribute(
      "aria-hidden",
      "true",
    )
    fireEvent.click(within(tabs).getByRole("tab", { name: "Grid" }))
  })

  it("preserves eight columns for 64 steps even in a narrow panel", () => {
    show({ ...createDefaultPatch(), size: 64 }, 400)
    const grid = screen.getByRole("button", { name: stepName(1) })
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

  it("gives up width to leave the scale tags room beside the grid", () => {
    // 800 wide, less the 32 px Chords rail: a 4-column grid would fill that
    // but a step's height each side, short of the scale's keys and names.
    // The step height is checked, not the grid's: at this width
    // the views' shared height sets the grid's, whatever the steps need.
    show({ ...createDefaultPatch(), size: 16 }, 800)
    const padRoom = 800 - 32 - 3 * GRID_GAP
    const stepHeight = frame().style.getPropertyValue("--grid-step-height")
    expect(stepHeight.startsWith("min(")).toBe(true)
    expect(parseFloat(stepHeight.slice(4))).toBeCloseTo(
      (padRoom - 2 * SCALE_ROOM) / 4 / PHI,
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
    expect(GRID_BREATHING).toBe(step("grid") + step("panel"))
    expect(GRID_BREATHING_BELOW).toBe(step("panel"))
  })

  it("keeps one height from view to view, and as the step count changes", () => {
    const rootStore = show({ ...createDefaultPatch(), size: 16 }, 800)
    const views = ["Grid", "Pitch classes", "Intervals", "Voice leading"]
    const heights = () =>
      views.map((name) => {
        fireEvent.click(screen.getByRole("tab", { name }))
        return (frame().parentElement as HTMLElement).style.height
      })
    const resize = (size: number) =>
      act(() => {
        rootStore.sequencerStore.patch = {
          ...rootStore.sequencerStore.patch,
          size,
        }
      })
    const all = (height: number) => views.map(() => `${height}px`)

    expect(heights()).toEqual(all(SHARED))
    // 64 steps need more than the wheel, so they set it for every view,
    // though the change is made from Voice leading
    resize(64)
    expect(heights()).toEqual(all(layerAtWidth(8 * 85 + 7 * 6, 8, 8)))
    resize(4)
    expect(heights()).toEqual(all(SHARED))
    // the view outlives the app, so the next test would open on this one
    fireEvent.click(screen.getByRole("tab", { name: "Grid" }))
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
      const roll = document.querySelector(
        "[data-envelope-editor]",
      ) as HTMLElement
      vi.spyOn(editors, "getBoundingClientRect").mockReturnValue(
        rect(580, height),
      )
      vi.spyOn(roll, "getBoundingClientRect").mockReturnValue(
        rect(580 + height - 280, 280),
      )
      fireEvent.click(screen.getByRole("button", { name: "Add note" }))
    }

    it("starts the grid no taller than leaves them all in view", () => {
      // as wide as gives it 60% of the column, 540
      show({ ...createDefaultPatch(), size: 4 }, 1400, 900)
      measure(370)
      expect(frame().style.getPropertyValue("--grid-height")).toBe(
        `max(${layerAtWidth(2 * 85 + 6, 2, 2)}px, 530px - var(--grid-scroll))`,
      )
    })

    it("leaves the grid as tall as it would be where they fit", () => {
      show({ ...createDefaultPatch(), size: 4 }, 1400, 900)
      measure(200)
      expect(frame().style.getPropertyValue("--grid-height")).toContain(
        "540px - var(--grid-scroll)",
      )
    })

    it("never starts the grid under the height its four views share", () => {
      show({ ...createDefaultPatch(), size: 4 }, 1200)
      const smallest = layerAtWidth(2 * 85 + 6, 2, 2)
      measure(780)
      expect(frame().style.getPropertyValue("--grid-height")).toBe(
        `max(${smallest}px, ${SHARED}px - var(--grid-scroll))`,
      )
    })
  })

  describe("where the lanes and the roll don't fit under it", () => {
    const rect = (top: number, height: number) =>
      ({ top, bottom: top + height, height }) as DOMRect
    // The editors start at 580 and the roll's editor `lanes` further down
    // them.
    const measure = (lanes: number) => {
      const editors = document.querySelector(
        "[data-column-editors]",
      ) as HTMLElement
      const roll = document.querySelector(
        "[data-envelope-editor]",
      ) as HTMLElement
      vi.spyOn(editors, "getBoundingClientRect").mockReturnValue(
        rect(580, lanes + 600),
      )
      vi.spyOn(roll, "getBoundingClientRect").mockReturnValue(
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
      scroll()
    }
    const lift = () => frame().style.getPropertyValue("--grid-lift")

    beforeEach(() => show())

    // A dot under the grid can't be clicked, and a browser bringing it into
    // view for the keyboard scrolled the column back up by most of the grid.
    it("goes up with the editors once at its smallest, so they are never under it", () => {
      measure(300)
      expect(frame().style.top).toBe("calc(-1 * var(--grid-lift))")
      // the grid starts at its smallest, so it goes up from the first scroll
      scrollTo(120)
      expect(lift()).toBe("120px")
      scrollTo(50)
      expect(lift()).toBe("50px")
      // what focus scrolls to only has to clear the row over the grid
      expect(scroller().style.scrollPaddingTop).toBe("0px")
    })

    it("goes no further than out of sight under the row", () => {
      measure(300)
      scrollTo(SMALLEST + 400)
      expect(lift()).toBe(`${SMALLEST}px`)
    })
  })
})

describe("the roll under the lanes, at the column's end", () => {
  beforeEach(() => show())

  // the lane tabs and tools, and the roll, measured as one
  const editor = () =>
    document.querySelector("[data-envelope-editor]") as HTMLElement
  const graph = () =>
    Number(envelopeFrame().querySelector("svg")?.getAttribute("height"))

  // The editor is 216 tall besides the graph, and its top is wherever the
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

  // past the lanes, so the column scrolls on until the editor's top meets
  // the row
  it("keeps room below the lanes for it to grow into, the view under the row", () => {
    const room = document.querySelector("[data-roll-room]") as HTMLElement
    expect(room).toHaveStyle({ minHeight: `${VIEW}px` })
    expect(room).toContainElement(editor())
    expect(room).not.toContainElement(
      screen.getByRole("region", { name: "Patterns" }),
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

  it("fills the view once its lane tabs meet the row, and stops", () => {
    layOut()
    scrollTo(COLUMN.top)
    expect(bottom()).toBeCloseTo(BOTTOM, 0)
    expect(REST + graph()).toBeCloseTo(VIEW, 0)
    scrollTo(COLUMN.top - 38)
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
