import { act, render } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { RollCanvas } from "./RollCanvas"
import {
  Context2D,
  drawNotes,
  GridLayer,
  HighlightLayer,
  NotesLayer,
  RollBar,
  RollPalette,
} from "./rollLayers"

// A 2D context that counts what it's asked to draw, per canvas.
const recorder = () => {
  const calls: string[] = []
  const record =
    (name: string) =>
    (...args: unknown[]): void => {
      calls.push(`${name}(${args.join(",")})`)
    }
  const context: Context2D & Pick<CanvasRenderingContext2D, "setTransform"> = {
    beginPath: record("beginPath"),
    bezierCurveTo: record("bezierCurveTo"),
    clearRect: record("clearRect"),
    // with the colour it fills in
    fill: () => {
      calls.push(`fill(${String(context.fillStyle)})`)
    },
    fillRect: record("fillRect"),
    lineTo: record("lineTo"),
    moveTo: record("moveTo"),
    rect: record("rect"),
    roundRect: record("roundRect"),
    setTransform: record("setTransform"),
    stroke: record("stroke"),
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    lineCap: "butt",
    globalAlpha: 1,
  }
  return { calls, context }
}

const palette: RollPalette = {
  background: "#000",
  white: "#111",
  black: "#222",
  band: "#333",
  grid: "#444",
  gridSecondary: "#555",
  fg: "#fff",
  voices: ["#f00", "#0f0", "#00f", "#ff0"],
}

const bar = (x: number, voice = 0): RollBar => ({
  voice,
  x,
  y: 10,
  width: 20,
  height: 8,
})

const grid: GridLayer = {
  rows: [{ y: 0, height: 12, black: false }],
  bands: [],
  lines: [{ x: 50, onBeat: true }],
}
const notes = (): NotesLayer => ({
  bars: [bar(10), bar(40, 1)],
  holds: [],
  ties: [],
})
const highlights = (pointed: RollBar[] = []): HighlightLayer => ({
  pointed,
  lit: [],
  ringed: [],
  holds: [],
  ties: [],
})

describe("drawNotes", () => {
  it("skips_bars_wholly_outside_the_canvas", () => {
    const { calls, context } = recorder()
    drawNotes(
      context,
      { bars: [bar(-40), bar(10), bar(500)], holds: [], ties: [] },
      palette,
      200,
      100,
    )
    expect(calls.filter((call) => call.startsWith("roundRect"))).toEqual([
      "roundRect(10,10,20,8,2)",
    ])
  })

  it("paints_overlapping_bars_in_hit_order_not_voice_order", () => {
    // hitBar picks the later of two overlapping bars, so it must be on top
    const { calls, context } = recorder()
    drawNotes(
      context,
      { bars: [bar(10, 1), bar(15, 0)], holds: [], ties: [] },
      palette,
      200,
      100,
    )
    expect(calls.filter((call) => call.startsWith("fill("))).toEqual([
      "fill(#0f0)",
      "fill(#f00)",
    ])
  })
})

describe("RollCanvas", () => {
  let layers: Map<HTMLCanvasElement, ReturnType<typeof recorder>>
  const original = HTMLCanvasElement.prototype.getContext
  beforeEach(() => {
    layers = new Map()
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
    ) {
      let layer = layers.get(this)
      if (layer === undefined) {
        layer = recorder()
        layers.set(this, layer)
      }
      return layer.context as unknown as CanvasRenderingContext2D
    } as unknown as typeof original
  })
  afterEach(() => {
    HTMLCanvasElement.prototype.getContext = original
  })

  // how many times each layer has been drawn, counted by its first call
  const draws = (container: HTMLElement) =>
    Object.fromEntries(
      [...container.querySelectorAll("canvas")].map((canvas) => [
        canvas.dataset.rollLayer,
        (layers.get(canvas)?.calls ?? []).filter((call) =>
          call.startsWith("setTransform"),
        ).length,
      ]),
    )

  it("redraws_only_the_highlights_on_a_hover", () => {
    const view = (pointed: RollBar[]) => (
      <RollCanvas
        width={200}
        height={100}
        grid={grid}
        notes={notes()}
        highlights={highlights(pointed)}
      />
    )
    const { container, rerender } = render(view([]))
    expect(draws(container)).toEqual({ grid: 1, notes: 1, highlights: 1 })
    rerender(view([bar(10)]))
    expect(draws(container)).toEqual({ grid: 1, notes: 1, highlights: 2 })
  })

  it("redraws_nothing_when_a_render_rebuilds_equal_layers", () => {
    const view = () => (
      <RollCanvas
        width={200}
        height={100}
        grid={{ ...grid, rows: [...grid.rows] }}
        notes={notes()}
        highlights={highlights()}
      />
    )
    const { container, rerender } = render(view())
    rerender(view())
    expect(draws(container)).toEqual({ grid: 1, notes: 1, highlights: 1 })
  })

  it("falls_back_while_a_context_is_lost_and_redraws_once_restored", () => {
    const onSupport = vi.fn()
    const { container } = render(
      <RollCanvas
        width={200}
        height={100}
        grid={grid}
        notes={notes()}
        highlights={highlights()}
        onSupport={onSupport}
      />,
    )
    expect(onSupport).toHaveBeenLastCalledWith(true)
    const canvas = container.querySelector<HTMLCanvasElement>(
      "[data-roll-layer=notes]",
    )
    act(() => {
      canvas?.dispatchEvent(new Event("contextlost", { cancelable: true }))
    })
    expect(onSupport).toHaveBeenLastCalledWith(false)
    act(() => {
      canvas?.dispatchEvent(new Event("contextrestored"))
    })
    expect(onSupport).toHaveBeenLastCalledWith(true)
    expect(draws(container)).toEqual({ grid: 2, notes: 2, highlights: 2 })
  })

  // sets a style on an element, letting the MutationObserver report
  const restyle = async (element: HTMLElement, style: string) => {
    await act(async () => {
      element.setAttribute("style", style)
      await Promise.resolve()
    })
  }
  const scoped = () => (
    <div data-scope style={{ ["--midiseq-roll-white" as string]: "red" }}>
      <RollCanvas
        width={200}
        height={100}
        grid={grid}
        notes={notes()}
        highlights={highlights()}
      />
    </div>
  )

  it("redraws_every_layer_when_the_root_theme_changes", async () => {
    const { container } = render(scoped())
    await restyle(document.documentElement, "--midiseq-fg: #123456")
    document.documentElement.removeAttribute("style")
    expect(draws(container)).toEqual({ grid: 2, notes: 2, highlights: 2 })
  })

  it("redraws_when_a_theme_scope_above_the_roll_changes_colour", async () => {
    const { container } = render(scoped())
    const scope = container.querySelector<HTMLElement>("[data-scope]")
    if (scope === null) {
      throw new Error("no scope")
    }
    await restyle(scope, "--midiseq-roll-white: green")
    expect(draws(container)).toEqual({ grid: 2, notes: 2, highlights: 2 })
  })

  it("redraws_nothing_when_an_ancestor_restyles_without_new_colours", async () => {
    const { container } = render(scoped())
    const scope = container.querySelector<HTMLElement>("[data-scope]")
    if (scope === null) {
      throw new Error("no scope")
    }
    await restyle(scope, "--midiseq-roll-white: red; width: 300px")
    expect(draws(container)).toEqual({ grid: 1, notes: 1, highlights: 1 })
  })

  it("draws_nothing_offscreen_and_catches_up_on_return", () => {
    const view = (onscreen: boolean, pointed: RollBar[]) => (
      <RollCanvas
        width={200}
        height={100}
        grid={grid}
        notes={notes()}
        highlights={highlights(pointed)}
        onscreen={onscreen}
      />
    )
    const { container, rerender } = render(view(false, []))
    rerender(view(false, [bar(10)]))
    expect(draws(container)).toEqual({ grid: 0, notes: 0, highlights: 0 })
    rerender(view(true, [bar(10)]))
    expect(draws(container)).toEqual({ grid: 1, notes: 1, highlights: 1 })
  })

  it("reports_no_support_where_no_context_can_be_had", () => {
    HTMLCanvasElement.prototype.getContext = () => null
    const onSupport = vi.fn()
    const { container } = render(
      <RollCanvas
        width={200}
        height={100}
        grid={grid}
        notes={notes()}
        highlights={highlights()}
        onSupport={onSupport}
      />,
    )
    expect(onSupport).toHaveBeenLastCalledWith(false)
    expect(
      container
        .querySelector("[data-roll-canvas]")
        ?.getAttribute("data-roll-canvas"),
    ).toBe("fallback")
  })

  it("reads_no_styles_and_watches_no_ancestors_on_the_fallback", async () => {
    // the whole-app tests run on this path, where each read is a jsdom
    // style recalculation after any attribute change above the roll
    HTMLCanvasElement.prototype.getContext = () => null
    const styles = vi.spyOn(window, "getComputedStyle")
    const observe = vi.spyOn(MutationObserver.prototype, "observe")
    try {
      const { container } = render(scoped())
      const scope = container.querySelector<HTMLElement>("[data-scope]")
      await restyle(scope as HTMLElement, "--midiseq-roll-white: green")
      expect(styles).not.toHaveBeenCalled()
      expect(observe).not.toHaveBeenCalled()
    } finally {
      styles.mockRestore()
      observe.mockRestore()
    }
  })
})
