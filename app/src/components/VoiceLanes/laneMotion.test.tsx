import { readFileSync } from "node:fs"
import { act, cleanup, render } from "@testing-library/react"
import { useRef } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { LaneMotion } from "./laneMotion"
import * as springs from "./spring"
import { springAt, springTiming } from "./spring"

interface Move {
  target: Element
  frames: Keyframe[]
  options: KeyframeAnimationOptions
  animation: Animation
  finish: () => void
}
let moves: Move[]
let events: string[]

function Scene({
  expanded,
  slots = 128,
  columns = 20,
  columnSize = 10,
  offSelected = false,
  measureRoles = false,
}: {
  expanded: boolean
  slots?: number
  columns?: number
  columnSize?: number
  offSelected?: boolean
  measureRoles?: boolean
}) {
  const target = useRef<HTMLElement>(null)
  const count = expanded ? slots : 4
  return (
    <section
      ref={target}
      data-scene-mode={expanded ? "timeline" : "columns"}
      data-columns={columns}
      data-column-size={columnSize}
    >
      <div data-lanes-header>
        <span>Patterns</span>
      </div>
      <div data-lane="0" data-frame={measureRoles ? "ground" : undefined}>
        {!measureRoles && <div data-frame="ground" style={{ opacity: 1 }} />}
        {measureRoles && !expanded && <span data-band />}
        {measureRoles && !expanded && <span data-join="hold" />}
        <div data-frame="ring" style={{ opacity: 1 }} />
        {expanded && <div data-timeline-grid />}
        {expanded &&
          Array.from(
            { length: Math.floor((slots - 1) / 4) },
            (_, n) => n * 4 + 4,
          ).map((seam) => <span key={seam} data-timeline-seam={seam} />)}
        {Array.from({ length: count }, (_, slot) => ({
          slot,
          key: `0:${slot % 4}${slot >= 4 ? `@${slot}` : ""}`,
        })).map(({ slot, key }) => (
          <button
            type="button"
            key={key}
            data-dot-of={`0:${slot % 4}`}
            data-dot-slot={slot}
            data-dot-repeat={expanded && slot >= 4 ? "" : undefined}
            data-on={offSelected && slot % 4 === 0 ? "false" : "true"}
            data-size="big"
            data-selected={slot % 4 === 0 ? "true" : undefined}
            style={{ opacity: 1 }}
          />
        ))}
      </div>
      <LaneMotion
        target={target}
        open={[0]}
        layout="desktop"
        mode={expanded ? "timeline" : "columns"}
      />
    </section>
  )
}
const flush = () =>
  act(async () => {
    await Promise.resolve()
  })

beforeEach(() => {
  moves = []
  events = []
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    function (this: Element) {
      events.push(
        `read:${this.hasAttribute("data-timeline-seam") ? "seam" : this.tagName}`,
      )
      const element = this as HTMLElement
      const timeline =
        element.closest("section")?.dataset.sceneMode === "timeline"
      const slot = Number(
        element.dataset.dotSlot ?? element.dataset.timelineSeam ?? 0,
      )
      const x =
        element.hasAttribute("data-dot-of") ||
        element.hasAttribute("data-timeline-seam")
          ? slot *
            (timeline
              ? 34
              : Number(element.closest("section")?.dataset.columns ?? 20))
          : 0
      let left = 100 + x
      if (
        element.parentElement?.tagName === "SECTION" &&
        element.style.position === "absolute"
      )
        left = 100 + Number.parseFloat(element.style.left || "0")
      const moving = [...moves]
        .reverse()
        .find(
          (move) =>
            move.target === element &&
            move.animation.playState === "running" &&
            move.frames.some((frame) => frame.translate !== undefined),
        )
      if (moving) {
        const progress = Math.max(
          0,
          Math.min(
            1,
            Number(moving.animation.currentTime ?? 0) /
              Number(moving.options.duration),
          ),
        )
        const frames = moving.frames.map((frame, index) => ({
          offset: Number(frame.offset ?? index / (moving.frames.length - 1)),
          x: Number(String(frame.translate ?? "0px 0px").split("px")[0]),
        }))
        const right = frames.findIndex((frame) => frame.offset >= progress)
        if (right <= 0) left += frames[right < 0 ? frames.length - 1 : 0].x
        else {
          const a = frames[right - 1],
            b = frames[right]
          left +=
            a.x + ((b.x - a.x) * (progress - a.offset)) / (b.offset - a.offset)
        }
      }
      return new DOMRect(
        left,
        100,
        element.hasAttribute("data-dot-of")
          ? element.style.position === "absolute"
            ? Number.parseFloat(element.style.width)
            : timeline
              ? 10
              : Number(element.closest("section")?.dataset.columnSize ?? 10)
          : timeline
            ? 4096
            : 300,
        element.tagName === "SECTION" ? 500 : 50,
      )
    },
  )
  const style = window.getComputedStyle.bind(window)
  vi.spyOn(window, "getComputedStyle").mockImplementation((element, pseudo) => {
    events.push("read:style")
    return style(element, pseudo)
  })
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: false })),
  )
  vi.stubGlobal("CSS", { supports: () => true })
  vi.stubGlobal("Animation", class {})
  Object.defineProperty(Element.prototype, "animate", {
    configurable: true,
    value: vi.fn(function (
      this: Element,
      frames: Keyframe[],
      options: KeyframeAnimationOptions,
    ) {
      events.push("write:animate")
      let resolve!: () => void
      let reject!: (reason: Error) => void
      const finished = new Promise<void>((yes, no) => {
        resolve = yes
        reject = no
      })
      const animation = {
        finished,
        playState: "running",
        cancel: vi.fn(() => {
          Object.assign(animation, { playState: "idle" })
          reject(new Error("cancelled"))
        }),
      } as unknown as Animation
      moves.push({
        target: this,
        frames,
        options,
        animation,
        finish: () => {
          Object.assign(animation, { playState: "finished" })
          resolve()
        },
      })
      return animation
    }),
  })
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  delete (Element.prototype as { animate?: unknown }).animate
})

describe("lane motion with nonzero geometry and live WAAPI", () => {
  it("measures each element once per FLIP snapshot across overlapping roles", async () => {
    const view = render(<Scene expanded={false} measureRoles />)
    const lane = view.container.querySelector('[data-lane="0"]')
    const band = view.container.querySelector("[data-band]")
    const join = view.container.querySelector("[data-join]")
    if (lane === null || band === null || join === null)
      throw new Error("Expected the overlapping lane and departing marks")
    expect(lane.getBoundingClientRect().width).toBe(300)
    vi.mocked(Element.prototype.getBoundingClientRect).mockClear()
    vi.mocked(window.getComputedStyle).mockClear()
    view.rerender(<Scene expanded measureRoles />)
    await flush()
    const rect = vi.mocked(Element.prototype.getBoundingClientRect)
    const style = vi.mocked(window.getComputedStyle)
    const boundsFor = (element: Element) =>
      rect.mock.contexts.flatMap((target, index) =>
        target === element ? [rect.mock.results[index].value as DOMRect] : [],
      )
    // The live lane is its ground and card surface too. Both independent
    // snapshots still read it, once at its old and once at its new geometry.
    expect.soft(boundsFor(lane).map((box) => box.width)).toEqual([300, 4096])
    expect
      .soft(style.mock.calls.filter(([target]) => target === lane))
      .toHaveLength(2)
    // Departing bands/joins are copied and measured as marks in one capture.
    for (const mark of [band, join]) {
      expect.soft(boundsFor(mark).map((box) => box.width)).toEqual([300])
      expect
        .soft(style.mock.calls.filter(([target]) => target === mark))
        .toHaveLength(1)
    }
    const ground = moves.find(
      (move) => move.target.getAttribute("data-ground-of") === "0",
    )
    expect(ground).toBeDefined()
    expect(
      Number.parseFloat((ground?.target as HTMLElement).style.width) *
        Number(String(ground?.frames[0].scale).split(" ")[0]),
    ).toBeCloseTo(300)
    expect(
      Number.parseFloat((ground?.target as HTMLElement).style.width) *
        Number(String(ground?.frames.at(-1)?.scale).split(" ")[0]),
    ).toBeCloseTo(4096)
  })
  it("uses one native effect per seam with independent fade and spring tracks", async () => {
    const view = render(<Scene expanded={false} />)
    view.rerender(<Scene expanded />)
    await flush()
    const seams = [...view.container.querySelectorAll("[data-timeline-seam]")]
    expect(seams).toHaveLength(31)
    expect(view.container.querySelectorAll("[data-dot-of]")).toHaveLength(128)
    const seamMoves = moves.filter((move) => seams.includes(move.target))
    expect(seamMoves).toHaveLength(31)
    for (const seam of seams) {
      const effects = seamMoves.filter((move) => move.target === seam)
      expect(effects).toHaveLength(1)
      const effect = effects[0]
      const timing = springTiming({ duration: 0.42, bounce: 0.38 })
      expect(effect.options).toMatchObject({
        duration: timing.duration,
        easing: "linear",
        fill: "backwards",
      })
      expect(Number(effect.options.delay)).toBeGreaterThan(0)
      const opacity = effect.frames.filter(
        (frame) => frame.opacity !== undefined,
      )
      const scale = effect.frames.filter((frame) => frame.scale !== undefined)
      expect(opacity.map((frame) => frame.offset)).toEqual([
        0,
        200 / timing.duration,
        1,
      ])
      expect(opacity.map((frame) => frame.opacity)).toEqual([0, 1, 1])
      expect(opacity[0].easing).toBe("cubic-bezier(0.2, 0, 0, 1)")
      expect(scale.map((frame) => frame.offset)).toEqual([0, 1])
      expect(scale.map((frame) => frame.scale)).toEqual(["1 0", "1 1"])
      expect(scale[0].easing).toBe(timing.easing)
    }
  })

  it.each([
    80, 200,
  ])("captures a seam's observed bounds and opacity before reversal at%s ms", async (elapsed) => {
    const view = render(<Scene expanded={false} slots={12} />)
    view.rerender(<Scene expanded slots={12} />)
    await flush()
    const seam = view.container.querySelector('[data-timeline-seam="4"]')
    if (seam === null) throw new Error("Expected a live seam")
    const effects = moves.filter((move) => move.target === seam)
    expect(effects.length).toBeGreaterThan(0)
    for (const effect of effects)
      Object.assign(effect.animation, {
        currentTime: Number(effect.options.delay) + elapsed,
      })
    // A real browser supplies the in-flight style and visual box. Exercise
    // that capture boundary with nonzero values, independent of the effect
    // allocation; the synthetic native-browser proof covers interpolation.
    const observed = {
      height: elapsed === 80 ? 42 : 53,
      opacity: elapsed === 80 ? 0.65 : 1,
    }
    const rect = vi
      .mocked(Element.prototype.getBoundingClientRect)
      .getMockImplementation()
    const style = vi.mocked(window.getComputedStyle).getMockImplementation()
    if (!rect || !style) throw new Error("Expected live geometry/style spies")
    vi.mocked(Element.prototype.getBoundingClientRect).mockImplementation(
      function (this: Element) {
        return this === seam
          ? new DOMRect(236, 112, 2, observed.height)
          : rect.call(this)
      },
    )
    vi.mocked(window.getComputedStyle).mockImplementation((element, pseudo) => {
      const computed = style(element, pseudo)
      if (element !== seam) return computed
      return new Proxy(computed, {
        get(target, key) {
          if (key === "opacity") return String(observed.opacity)
          const value = Reflect.get(target, key, target)
          return typeof value === "function" ? value.bind(target) : value
        },
      })
    })
    const before = moves.length
    view.rerender(<Scene expanded={false} slots={12} />)
    await flush()
    const copied = moves
      .slice(before)
      .find(
        (move) =>
          move.target.getAttribute("data-timeline-seam") === "4" &&
          move.target.hasAttribute("data-outgoing333"),
      )
    if (!copied) throw new Error("Expected the departing seam's owned copy")
    expect(copied.frames[0].opacity).toBe(observed.opacity)
    expect((copied.target as HTMLElement).style.height).toBe(
      `${observed.height}px`,
    )
    expect((copied.target as HTMLElement).style.top).toBe("12px")
    expect(
      effects.every(
        (effect) => vi.mocked(effect.animation.cancel).mock.calls.length === 1,
      ),
    ).toBe(true)
    for (const effect of effects) effect.finish()
    await flush()
    expect(copied.target.isConnected).toBe(true)
    view.unmount()
    await flush()
    expect(copied.target.isConnected).toBe(false)
    expect(moves.every((move) => move.animation.playState !== "running")).toBe(
      true,
    )
  })
  it("captures seam geometry and styles before starting animation writes", async () => {
    const view = render(<Scene expanded={false} />)
    events = []
    view.rerender(<Scene expanded />)
    await flush()
    expect(moves.length).toBeGreaterThan(100)
    expect(events).toContain("read:seam")
    const firstWrite = events.indexOf("write:animate")
    expect(firstWrite).toBeGreaterThan(0)
    expect(
      events.slice(firstWrite + 1).filter((event) => event.startsWith("read:")),
    ).toEqual([])
  })

  it("bounds repeat keyframe construction instead of sampling idle stagger time", async () => {
    const view = render(<Scene expanded={false} />)
    view.rerender(<Scene expanded />)
    await flush()
    const repeats = moves.filter((move) =>
      move.target.hasAttribute("data-dot-repeat"),
    )
    expect(repeats.length).toBe(124)
    expect(
      Math.max(...repeats.map((move) => move.frames.length)),
    ).toBeLessThanOrEqual(160)
    expect(
      Math.max(...repeats.map((move) => Number(move.options.duration))),
    ).toBeGreaterThan(2500)
  })

  it("cancels and removes outgoing copies on reversal and unmount", async () => {
    const view = render(<Scene expanded={false} slots={12} />)
    view.rerender(<Scene expanded slots={12} />)
    await flush()
    for (const move of [...moves]) move.finish()
    await flush()
    view.rerender(<Scene expanded={false} slots={12} />)
    await flush()
    const outgoing = moves.filter(
      (move) =>
        move.target.parentElement?.tagName === "SECTION" &&
        move.target.hasAttribute("data-dot-repeat"),
    )
    expect(outgoing.length).toBeGreaterThan(0)
    view.rerender(<Scene expanded slots={12} />)
    await flush()
    expect(
      outgoing.every(
        (move) => vi.mocked(move.animation.cancel).mock.calls.length === 1,
      ),
    ).toBe(true)
    expect(outgoing.every((move) => !move.target.isConnected)).toBe(true)
    view.unmount()
    await flush()
    expect(moves.every((move) => move.animation.playState !== "running")).toBe(
      true,
    )
  })

  it.each([
    [80, false],
    [200, false],
    [80, true],
    [200, true],
  ] as const)("hands off a repeat's actual position and selected scale at%s ms (off=%s)", async (elapsed, offSelected) => {
    const view = render(
      <Scene expanded={false} slots={12} offSelected={offSelected} />,
    )
    view.rerender(<Scene expanded slots={12} offSelected={offSelected} />)
    await flush()
    for (const move of [...moves]) move.finish()
    await flush()
    view.rerender(
      <Scene expanded={false} slots={12} offSelected={offSelected} />,
    )
    await flush()
    const outgoing = moves.filter(
      (move) =>
        move.target.parentElement?.tagName === "SECTION" &&
        move.target.getAttribute("data-dot-slot") === "8",
    )
    expect(outgoing.length).toBeGreaterThan(0)
    for (const move of outgoing)
      Object.assign(move.animation, { currentTime: elapsed })
    const seen = outgoing[0].target.getBoundingClientRect().left
    const before = moves.length
    view.rerender(<Scene expanded slots={12} offSelected={offSelected} />)
    await flush()
    const incoming = moves
      .slice(before)
      .find(
        (move) =>
          move.target.parentElement?.hasAttribute("data-lane") &&
          move.target.getAttribute("data-dot-slot") === "8",
      )
    expect(incoming).toBeDefined()
    if (!incoming) throw new Error("Expected a new repeated-dot animation")
    const first = Number(String(incoming.frames[0].translate).split("px")[0])
    expect(100 + 8 * 34 + first).toBeCloseTo(seen, 6)
    expect(Number(incoming.frames[0].scale)).toBe(1)
    expect(
      view.container.querySelectorAll(
        '[data-lane] [data-dot-of="0:0"][data-selected="true"]:not([data-dot-repeat])',
      ),
    ).toHaveLength(1)
    for (const move of outgoing) move.finish()
    await flush()
    expect(incoming.target.isConnected).toBe(true)
    expect(incoming.animation.playState).toBe("running")
  })

  it.each([
    [20, 10],
    [34, 10],
    [1400, 20],
  ])("preserves old trajectory through active intervals and whole holds (columns=%s,size=%s)", async (columns, columnSize) => {
    const view = render(
      <Scene expanded={false} columns={columns} columnSize={columnSize} />,
    )
    view.rerender(<Scene expanded columns={columns} columnSize={columnSize} />)
    await flush()
    for (const slot of [7, 127]) {
      const move = moves.find(
        (item) =>
          item.target.getAttribute("data-dot-slot") === String(slot) &&
          item.target.hasAttribute("data-dot-repeat"),
      )
      expect(move).toBeDefined()
      if (!move) throw new Error("Expected a repeated-dot animation")
      const duration = Number(move.options.duration)
      const count = Math.round((duration * 60) / 1000)
      const dot = slot % 4,
        pass = Math.floor(slot / 4)
      const wait = 50 + (pass - 1) * 80 + dot * 6
      const old = Array.from({ length: count + 1 }, (_, index) => {
        const t = (duration * index) / count / 1000
        const a =
          index === count
            ? 1
            : springAt({ duration: 0.56, bounce: 0.14 }, t).value
        const b =
          index === count
            ? 1
            : t * 1000 < wait
              ? 0
              : springAt({ duration: 0.5, bounce: 0.22 }, t - wait / 1000).value
        return {
          offset: index / count,
          translate:
            dot * columns +
            (columnSize - 10) / 2 +
            (dot * 34 - dot * columns - (columnSize - 10) / 2) * a +
            (slot - dot) * 34 * b -
            slot * 34,
          scale: columnSize / 10 + (1 - columnSize / 10) * a,
        }
      })
      const sample = (
        frames: { offset: number; translate: number }[],
        t: number,
      ) => {
        const right = frames.findIndex((frame) => frame.offset >= t)
        if (right <= 0)
          return frames[right < 0 ? frames.length - 1 : 0].translate
        const a = frames[right - 1],
          b = frames[right]
        return (
          a.translate +
          ((b.translate - a.translate) * (t - a.offset)) / (b.offset - a.offset)
        )
      }
      const actual = move.frames.map((frame) => ({
        offset: Number(frame.offset),
        translate: Number(String(frame.translate).split("px")[0]),
      }))
      expect(actual[0].offset).toBe(0)
      expect(actual.at(-1)?.offset).toBe(1)
      expect(actual.at(-1)?.translate).toBe(0)
      // Retained frames remain on exactly the old grid, including overlap.
      for (const frame of actual)
        expect(frame.translate).toBeCloseTo(
          old[Math.round(frame.offset * count)].translate,
          8,
        )
      let worst = 0
      for (let ms = 0; ms <= duration; ms++)
        worst = Math.max(
          worst,
          Math.abs(sample(old, ms / duration) - sample(actual, ms / duration)),
        )
      expect(worst).toBeLessThanOrEqual(0.5)
      const actualScale = move.frames.map((frame) => ({
        offset: Number(frame.offset),
        translate: Number(frame.scale),
      }))
      const oldScale = old.map((frame) => ({
        offset: frame.offset,
        translate: frame.scale,
      }))
      let worstScale = 0
      for (let ms = 0; ms <= duration; ms++)
        worstScale = Math.max(
          worstScale,
          Math.abs(
            sample(oldScale, ms / duration) -
              sample(actualScale, ms / duration),
          ),
        )
      expect(worstScale).toBeLessThanOrEqual(0.005)
      expect(Number(move.frames[0].scale)).toBe(columnSize / 10)
      expect(Number(move.frames.at(-1)?.scale)).toBe(1)
    }
    expect(
      springTiming({ duration: 0.56, bounce: 0.14 }).duration,
    ).toBeGreaterThan(0)
  })

  it("removes only the authorized collision hover loop", () => {
    const css = readFileSync("src/styles.css", "utf8")
    const progress = readFileSync("src/design-system/components.css", "utf8")
    expect(css.match(/\.collision-bounce\s*\{([^}]+)\}/)?.[1]).toMatch(
      /animation:\s*none;/,
    )
    expect(progress).toMatch(/animation:\s*ds-step-progress[^;]*infinite/)
  })
})

function GroundScene({
  expanded,
  patterned = false,
  zeroBorder = false,
  fromWidth = 300,
  toWidth = 4096,
  fromHeight = 50,
  toHeight = 50,
}: {
  expanded: boolean
  patterned?: boolean
  zeroBorder?: boolean
  fromWidth?: number
  toWidth?: number
  fromHeight?: number
  toHeight?: number
}) {
  const target = useRef<HTMLElement>(null)
  return (
    <section
      ref={target}
      data-ground-scene
      data-from-width={fromWidth}
      data-to-width={toWidth}
      data-from-height={fromHeight}
      data-to-height={toHeight}
      data-scene-mode={expanded ? "timeline" : "columns"}
    >
      <div
        data-lanes-header
        style={{
          borderBottom: zeroBorder
            ? "0px none transparent"
            : `2px ${patterned ? "dashed" : "solid"} rgb(40, 50, 60)`,
        }}
      >
        Patterns
      </div>
      {[0, 1, 2, 3].map((voice) => (
        <div
          key={voice}
          data-lane={voice}
          data-frame={voice === 0 ? "ground" : undefined}
          style={{
            borderBottom: zeroBorder
              ? "0px none transparent"
              : "1.5px solid rgb(10, 20, 30)",
            backgroundColor: "rgb(20, 30, 40)",
          }}
        >
          {voice === 0 && <div data-frame="ring" style={{ opacity: 1 }} />}
        </div>
      ))}
      <LaneMotion
        target={target}
        open={[0]}
        layout="desktop"
        mode={expanded ? "timeline" : "columns"}
      />
    </section>
  )
}

describe("ground surfaces on nonzero full-width transitions", () => {
  it("animates five grounds without per-frame layout properties and keeps card frames separate", async () => {
    const view = render(<GroundScene expanded={false} />)
    view.rerender(<GroundScene expanded />)
    await flush()
    const grounds = moves.filter((move) =>
      move.target.hasAttribute("data-ground-of"),
    )
    expect(grounds).toHaveLength(5)
    expect(
      grounds.every((move) =>
        move.frames.every(
          (frame) =>
            frame.left === undefined &&
            frame.top === undefined &&
            frame.width === undefined &&
            frame.height === undefined,
        ),
      ),
    ).toBe(true)
    expect(
      moves.filter(
        (move) =>
          move.target.hasAttribute("data-ghost-of") &&
          move.frames.some((frame) => frame.width !== undefined),
      ),
    ).toHaveLength(2)
  })

  it("owns five unscaled bottom strokes preserving computed border style width and color", async () => {
    const view = render(<GroundScene expanded={false} />)
    view.rerender(<GroundScene expanded />)
    await flush()
    const strokes = [
      ...view.container.querySelectorAll<HTMLElement>(
        "[data-ground-border-of]",
      ),
    ]
    expect(strokes).toHaveLength(5)
    for (const stroke of strokes) {
      const style = getComputedStyle(stroke)
      const header = stroke.dataset.groundBorderOf === ""
      expect(style.borderBottomWidth).toBe(header ? "2px" : "1.5px")
      expect(style.borderBottomStyle).toBe("solid")
      expect(style.borderBottomColor).toBe(
        header ? "rgb(40, 50, 60)" : "rgb(10, 20, 30)",
      )
      const motion = moves.find(
        (move) =>
          move.target === stroke &&
          move.frames.some((frame) => frame.scale !== undefined),
      )
      expect(motion).toBeDefined()
      expect(
        motion?.frames.every(
          (frame) => Number(String(frame.scale).split(" ")[1]) === 1,
        ),
      ).toBe(true)
    }
    const before = [...moves]
    view.rerender(<GroundScene expanded={false} />)
    await flush()
    expect(strokes.every((stroke) => !stroke.isConnected)).toBe(true)
    for (const move of before) move.finish()
    await flush()
    expect(view.container.querySelectorAll("[data-ground-of]")).toHaveLength(5)
    view.unmount()
    await flush()
    expect(moves.every((move) => move.animation.playState !== "running")).toBe(
      true,
    )
  })
})

// Patterned borders retain their original width/easing path so dash lengths do not scale.
describe("ground border compatibility", () => {
  it("keeps a patterned ground on the existing geometry path", async () => {
    const view = render(<GroundScene expanded={false} patterned />)
    view.rerender(<GroundScene expanded patterned />)
    await flush()
    const header = moves.find(
      (move) => move.target.getAttribute("data-ground-of") === "",
    )
    expect(header).toBeDefined()
    expect(header?.frames.some((frame) => frame.width !== undefined)).toBe(true)
    expect(getComputedStyle(header?.target as Element).borderBottomStyle).toBe(
      "dashed",
    )
    expect(
      view.container.querySelectorAll("[data-ground-border-of]"),
    ).toHaveLength(4)
  })
})

function easingValue(easing: string, progress: number) {
  if (!easing.startsWith("linear(")) return progress
  const values = easing.slice(7, -1).split(",").map(Number)
  const position = Math.max(0, Math.min(1, progress)) * (values.length - 1)
  const index = Math.min(values.length - 2, Math.floor(position))
  return (
    values[index] + (values[index + 1] - values[index]) * (position - index)
  )
}

function installGroundGeometry() {
  vi.mocked(Element.prototype.getBoundingClientRect).mockImplementation(
    function (this: Element) {
      const element = this as HTMLElement,
        scene = element.closest<HTMLElement>("[data-ground-scene]")
      if (!scene || element === scene) return new DOMRect(100, 100, 5000, 2000)
      const expanded = scene.dataset.sceneMode === "timeline"
      const owned =
        element.style.position === "absolute" && element.parentElement === scene
      const border =
        Number.parseFloat(getComputedStyle(element).borderBottomWidth) || 0
      let x = owned
        ? Number.parseFloat(element.style.left) || 0
        : expanded
          ? 40
          : 0
      let y = owned
        ? Number.parseFloat(element.style.top) || 0
        : expanded
          ? 30
          : 0
      let w = owned
        ? Number.parseFloat(element.style.width) || 0
        : Number(expanded ? scene.dataset.toWidth : scene.dataset.fromWidth)
      let h = owned
        ? Number.parseFloat(element.style.height) || 0
        : Number(expanded ? scene.dataset.toHeight : scene.dataset.fromHeight)
      let tx = 0,
        ty = 0,
        sx = 1,
        sy = 1
      const motion = [...moves]
        .reverse()
        .find(
          (move) =>
            move.target === element &&
            move.animation.playState === "running" &&
            move.frames.some(
              (frame) =>
                frame.left !== undefined ||
                frame.translate !== undefined ||
                frame.scale !== undefined,
            ),
        )
      if (motion) {
        const progress = easingValue(
          String(motion.options.easing ?? "linear"),
          Math.max(
            0,
            Math.min(
              1,
              Number(motion.animation.currentTime ?? 0) /
                Number(motion.options.duration),
            ),
          ),
        )
        const frames = motion.frames.map((frame, index) => ({
          frame,
          offset: Number(frame.offset ?? index / (motion.frames.length - 1)),
        }))
        const right = frames.findIndex((frame) => frame.offset >= progress)
        const a = frames[Math.max(0, right <= 0 ? 0 : right - 1)],
          b = frames[right < 0 ? frames.length - 1 : right]
        const share =
          a.offset === b.offset
            ? 0
            : (progress - a.offset) / (b.offset - a.offset)
        const value = (
          key: "left" | "top" | "width" | "height",
          fallback: number,
        ) => {
          const av =
            a.frame[key] === undefined
              ? fallback
              : Number.parseFloat(String(a.frame[key]))
          const bv =
            b.frame[key] === undefined
              ? fallback
              : Number.parseFloat(String(b.frame[key]))
          return av + (bv - av) * share
        }
        const pair = (key: "translate" | "scale", fallback: number[]) => {
          const parse = (frame: Keyframe) =>
            frame[key] === undefined
              ? fallback
              : String(frame[key]).split(" ").map(Number.parseFloat)
          const av = parse(a.frame),
            bv = parse(b.frame)
          return [
            av[0] + (bv[0] - av[0]) * share,
            av[1] + (bv[1] - av[1]) * share,
          ]
        }
        x = value("left", x)
        y = value("top", y)
        w = value("width", w)
        h = value("height", h)
        ;[tx, ty] = pair("translate", [0, 0])
        ;[sx, sy] = pair("scale", [1, 1])
      } else if (owned && element.style.scale) {
        ;[sx, sy] = element.style.scale.split(" ").map(Number)
      }
      return new DOMRect(
        100 + x + tx,
        100 + y + ty,
        Math.max(0, w) * Math.abs(sx),
        Math.max(border, h) * Math.abs(sy),
      )
    },
  )
}

describe("ground used-box curve compatibility", () => {
  it.each([
    [300, 4096, 50, 120],
    [4096, 0, 120, 0],
    [0, 4096, 0, 120],
    [40, 1, 50, 1],
  ])("preserves full rounded spring curve and used-size clamps (%s to%s)", async (fromWidth, toWidth, fromHeight, toHeight) => {
    installGroundGeometry()
    const props = { fromWidth, toWidth, fromHeight, toHeight }
    const view = render(<GroundScene expanded={false} {...props} />)
    view.rerender(<GroundScene expanded {...props} />)
    await flush()
    const surface = view.container.querySelector<HTMLElement>(
      '[data-ground-of="0"]',
    )
    expect(surface).not.toBeNull()
    if (!surface) throw Error("Missing ground surface")
    const stroke = view.container.querySelector<HTMLElement>(
      '[data-ground-border-of="0"]',
    )
    expect(stroke).not.toBeNull()
    if (!stroke) throw Error("Missing ground stroke")
    const surfaceMove = moves.find(
      (move) =>
        move.target === surface &&
        move.frames.some((frame) => frame.scale !== undefined),
    )
    const strokeMove = moves.find(
      (move) =>
        move.target === stroke &&
        move.frames.some((frame) => frame.scale !== undefined),
    )
    expect(surfaceMove).toBeDefined()
    expect(strokeMove).toBeDefined()
    if (!surfaceMove || !strokeMove) throw Error("Missing transform motion")
    const timing = springTiming({ duration: 0.56, bounce: 0.14 }),
      duration = timing.duration
    expect(surfaceMove.options.duration).toBe(duration)
    for (const frame of [...surfaceMove.frames, ...strokeMove.frames])
      expect(
        String(frame.scale)
          .split(" ")
          .map(Number)
          .every((n) => Number.isFinite(n) && n >= 0),
      ).toBe(true)
    const sampleTimes = new Set([
      ...Array.from({ length: duration + 1 }, (_, ms) => ms),
      80,
      200,
      duration,
      ...surfaceMove.frames.map(
        (frame) => Number(frame.offset ?? 0) * duration,
      ),
    ])
    for (const ms of sampleTimes) {
      Object.assign(surfaceMove.animation, { currentTime: ms })
      Object.assign(strokeMove.animation, { currentTime: ms })
      const share = easingValue(timing.easing, ms / duration),
        box = surface.getBoundingClientRect(),
        line = stroke.getBoundingClientRect()
      expect(box.left).toBeCloseTo(100 + 40 * share, 6)
      expect(box.top).toBeCloseTo(100 + 30 * share, 6)
      expect(box.width).toBeCloseTo(
        Math.max(0, fromWidth + (toWidth - fromWidth) * share),
        6,
      )
      expect(box.height).toBeCloseTo(
        Math.max(
          1.5,
          Math.max(1.5, fromHeight) +
            (Math.max(1.5, toHeight) - Math.max(1.5, fromHeight)) * share,
        ),
        6,
      )
      expect(line.left).toBeCloseTo(box.left, 6)
      expect(line.width).toBeCloseTo(box.width, 6)
      expect(line.bottom).toBeCloseTo(box.bottom, 6)
      expect(line.height).toBe(1.5)
    }
    for (const move of moves) move.finish()
    await flush()
    expect(
      view.container.querySelectorAll(
        "[data-ground-of],[data-ground-border-of]",
      ),
    ).toHaveLength(0)
  })

  it.each([
    80, 200,
  ])("reverses from observed ground bounds at%s ms and ignores stale cleanup", async (elapsed) => {
    installGroundGeometry()
    const view = render(
      <GroundScene expanded={false} fromHeight={80} toHeight={160} />,
    )
    view.rerender(<GroundScene expanded fromHeight={80} toHeight={160} />)
    await flush()
    const surface = view.container.querySelector<HTMLElement>(
      '[data-ground-of="0"]',
    )
    if (!surface) throw Error("Missing ground")
    const old = [...moves]
    for (const move of old)
      Object.assign(move.animation, { currentTime: elapsed })
    const seen = surface.getBoundingClientRect()
    view.rerender(
      <GroundScene expanded={false} fromHeight={80} toHeight={160} />,
    )
    await flush()
    const incoming = view.container.querySelector<HTMLElement>(
      '[data-ground-of="0"]',
    )
    if (!incoming) throw Error("Missing reversed ground")
    const actual = incoming.getBoundingClientRect()
    expect(actual.left).toBeCloseTo(seen.left, 6)
    expect(actual.top).toBeCloseTo(seen.top, 6)
    expect(actual.width).toBeCloseTo(seen.width, 6)
    expect(actual.height).toBeCloseTo(seen.height, 6)
    expect(getComputedStyle(incoming).backgroundColor).toBe("rgba(0, 0, 0, 0)")
    for (const move of old) move.finish()
    await flush()
    expect(incoming.isConnected).toBe(true)
    view.unmount()
    await flush()
    expect(moves.every((move) => move.animation.playState !== "running")).toBe(
      true,
    )
  })
})

describe("cached spring compatibility", () => {
  it("preserves existing cubic timing without transform grounds", async () => {
    vi.spyOn(springs, "springTiming").mockReturnValue({
      duration: 596,
      easing: "cubic-bezier(0.34, 1.36, 0.64, 1)",
    })
    const view = render(<GroundScene expanded={false} />)
    view.rerender(<GroundScene expanded />)
    await flush()
    const grounds = moves.filter((move) =>
      move.target.hasAttribute("data-ground-of"),
    )
    expect(grounds).toHaveLength(5)
    expect(
      grounds.every(
        (move) =>
          move.frames.some((frame) => frame.width !== undefined) &&
          move.options.easing === "cubic-bezier(0.34, 1.36, 0.64, 1)",
      ),
    ).toBe(true)
    expect(
      view.container.querySelectorAll("[data-ground-border-of]"),
    ).toHaveLength(0)
  })
})

describe("borderless used-size compatibility", () => {
  it("keeps zero-size backgrounds finite without an extra stroke and cleans up", async () => {
    installGroundGeometry()
    const view = render(
      <GroundScene
        expanded={false}
        zeroBorder
        fromWidth={0}
        toWidth={0}
        fromHeight={0}
        toHeight={0}
      />,
    )
    view.rerender(
      <GroundScene
        expanded
        zeroBorder
        fromWidth={0}
        toWidth={0}
        fromHeight={0}
        toHeight={0}
      />,
    )
    await flush()
    const grounds = [
      ...view.container.querySelectorAll<HTMLElement>("[data-ground-of]"),
    ]
    expect(grounds).toHaveLength(5)
    expect(
      view.container.querySelectorAll("[data-ground-border-of]"),
    ).toHaveLength(0)
    for (const ground of grounds) {
      const motion = moves.find((move) => move.target === ground)
      expect(motion).toBeDefined()
      if (!motion) throw Error("Missing borderless motion")
      expect(
        motion.frames.every(
          (frame) =>
            frame.width === undefined &&
            String(frame.scale)
              .split(" ")
              .map(Number)
              .every((n) => Number.isFinite(n) && n >= 0),
        ),
      ).toBe(true)
      for (const elapsed of [0, 80, 200, Number(motion.options.duration)]) {
        Object.assign(motion.animation, { currentTime: elapsed })
        const box = ground.getBoundingClientRect()
        expect(box.width).toBe(0)
        expect(box.height).toBe(0)
      }
    }
    view.rerender(
      <GroundScene
        expanded={false}
        zeroBorder
        fromWidth={0}
        toWidth={0}
        fromHeight={0}
        toHeight={0}
      />,
    )
    await flush()
    expect(grounds.every((ground) => !ground.isConnected)).toBe(true)
    view.unmount()
    await flush()
    expect(moves.every((move) => move.animation.playState !== "running")).toBe(
      true,
    )
  })
})
