import { readFileSync } from "node:fs"
import { act, cleanup, render } from "@testing-library/react"
import { useRef } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { LaneMotion } from "./laneMotion"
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
    expect(ground?.frames[0].width).toBe("300px")
    expect(ground?.frames.at(-1)?.width).toBe("4096px")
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
