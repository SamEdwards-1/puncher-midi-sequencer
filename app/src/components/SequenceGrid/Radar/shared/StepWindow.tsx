/** biome-ignore-all lint/suspicious/noArrayIndexKey: The tick and page indices identify fixed positions in the strip. */
import { atom, useAtom } from "jotai"
import {
  type KeyboardEvent,
  type PointerEvent,
  useEffect,
  useRef,
  useState,
} from "react"
import {
  useFormat,
  useLocalization,
} from "../../../../localize/useLocalization"
import { IconButton } from "../../../ui/Button"
import { ChevronLeftIcon, ChevronRightIcon } from "../../../ui/mdi"

const displayWindow = atom({ width: 16, offset: 0 })
type Edge = "start" | "end"
type Range = ReturnType<typeof useStepWindow>
type Drag = {
  side: Edge | "both"
  a: number
  b: number
  cell: number
  x: number
  id: number
  delta?: number
}
const clamp = (n: number, min: number, max: number) =>
  Math.min(max, Math.max(min, n))

// Pages either side of a custom window retain its stride. Clipping the first
// or last one never changes the stride used to come back.
export function useStepWindow(
  total: number,
  pageStep: number,
  onSelect: (step: number) => void,
) {
  const [{ width, offset }, setWindow] = useAtom(displayWindow)
  const [dragging, setDragging] = useState(false)
  const groups: { start: number; end: number }[] = []
  for (let left = offset ? offset - width : 0; left < total; left += width) {
    groups.push({
      start: Math.max(0, left),
      end: Math.min(total - 1, left + width - 1),
    })
  }
  const current = clamp(pageStep, 0, total - 1)
  const index = groups.findIndex((g) => current <= g.end)
  const { start, end } = groups[index]
  function update(a: number, b: number) {
    const span = b - a + 1
    setWindow({ width: span, offset: a % span })
    if (current < a || current > b) onSelect(clamp(current, a, b))
  }
  function go(i: number) {
    if (groups[i] && i !== index) onSelect(groups[i].start)
  }
  return { total, start, end, index, groups, update, go, dragging, setDragging }
}

function StepWindow({ range }: { range: Range }) {
  const text = useLocalization()
  const { total, start, end, update } = range
  const track = useRef<HTMLDivElement>(null)
  const grab = useRef<Drag | null>(null)
  const percent = (n: number) => (100 * n) / total + "%"
  const left = percent(start),
    right = percent(end + 1)
  const name = (side: Edge) =>
    text[side === "start" ? "wheel-first" : "wheel-last"]
  function adjust(side: Edge, target: number, a = start, b = end) {
    if (side === "start") {
      const n = clamp(target, 0, b)
      update(n, Math.min(b, n + 15))
    } else {
      const n = clamp(target, a, total - 1)
      update(Math.max(a, n - 15), n)
    }
  }
  function key(e: KeyboardEvent, side: Edge) {
    const n = side === "start" ? start : end
    const keys: Record<string, number> = {
      ArrowLeft: n - 1,
      ArrowDown: n - 1,
      ArrowRight: n + 1,
      ArrowUp: n + 1,
      Home: side === "start" ? 0 : start,
      End: side === "start" ? end : total - 1,
      PageUp: n + 4,
      PageDown: n - 4,
    }
    const next = keys[e.key]
    if (next === undefined) return
    e.preventDefault()
    e.stopPropagation()
    adjust(side, next)
  }
  function down(e: PointerEvent<HTMLFieldSetElement>) {
    if (e.button !== 0 || grab.current || !track.current) return
    const rect = track.current.getBoundingClientRect()
    const cell = rect.width / total
    const x = (e.clientX - rect.left) / cell
    let side = (e.target as HTMLElement).closest<HTMLElement>("[data-edge]")
      ?.dataset.edge as Edge | "both" | undefined
    let a = start,
      b = end
    if (!side) {
      const nearStart = Math.abs(x - a) * cell,
        nearEnd = Math.abs(x - b - 1) * cell
      if (Math.min(nearStart, nearEnd) < Math.min(9, ((b - a + 1) * cell) / 3))
        side = nearStart < nearEnd ? "start" : "end"
    }
    if (!side) {
      if (x >= a && x <= b + 1) side = "both"
      else {
        const span = b - a
        a = clamp(Math.floor(x) - Math.floor(span / 2), 0, total - span - 1)
        b = a + span
        update(a, b)
        side = "both"
      }
    }
    grab.current = { side, a, b, cell, x: e.clientX, id: e.pointerId }
    e.currentTarget.setPointerCapture(e.pointerId)
    range.setDragging(true)
  }
  function release() {
    grab.current = null
    range.setDragging(false)
  }
  function move(e: PointerEvent) {
    const g = grab.current
    if (!g || g.id !== e.pointerId) return
    const delta = Math.round((e.clientX - g.x) / g.cell)
    if (g.delta === delta) return
    g.delta = delta
    if (g.side === "both") {
      const d = clamp(delta, -g.a, total - 1 - g.b)
      update(g.a + d, g.b + d)
    } else adjust(g.side, (g.side === "start" ? g.a : g.b) + delta, g.a, g.b)
  }
  return (
    <fieldset
      className="window-range m-0 border-0 min-w-0"
      data-start={String(start + 1).padStart(2, "0")}
      data-end={String(end + 1).padStart(2, "0")}
      aria-label={text["wheel-range"]}
      dir="ltr"
      onPointerDown={down}
      onPointerMove={move}
      onLostPointerCapture={release}
      onPointerCancel={release}
    >
      <div className="window-track" ref={track}>
        <div
          className="window-fill"
          style={{ left, width: percent(end - start + 1) }}
        />
        {Array.from({ length: total - 1 }, (_, i) => (
          <i key={i} style={{ left: percent(i + 1) }} />
        ))}
        {(["start", "end"] as const).map((side, i) => {
          const n = i ? end : start
          return (
            <span
              role="slider"
              tabIndex={0}
              key={side}
              data-edge={side}
              aria-label={name(side)}
              aria-valuenow={n + 1}
              aria-valuemin={i ? start + 1 : 1}
              aria-valuemax={i ? total : end + 1}
              title={name(side) + " · " + (n + 1)}
              onKeyDown={(e) => key(e, side)}
              style={{ left: i ? right : left }}
            ></span>
          )
        })}
      </div>
    </fieldset>
  )
}

export function WheelPages({ range }: { range: Range }) {
  const format = useFormat()
  const text = useLocalization()
  const { groups, index, go } = range
  const strip = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = strip.current
    const dot = el?.children[index] as HTMLElement | undefined
    if (el && dot)
      el.scrollLeft = dot.offsetLeft - (el.clientWidth - dot.offsetWidth) / 2
  }, [index])
  if (range.total < 2) return null
  const paged = groups.length > 1
  const label = (g: { start: number; end: number }) =>
    format("wheel-steps", { start: g.start + 1, end: g.end + 1 })
  return (
    <nav className="wheel-pages" dir="ltr" aria-label={text["motion-pages"]}>
      {index > 0 && (
        <IconButton
          className="wheel-prev"
          aria-label={text["motion-previous-page"]}
          title={label(groups[index - 1])}
          onClick={(event) => {
            // The previous arrow disappears at the beginning of the range.
            if (index === 1 && document.activeElement === event.currentTarget)
              strip.current
                ?.querySelector("button")
                ?.focus({ preventScroll: true })
            go(index - 1)
          }}
        >
          <ChevronLeftIcon size={22} />
        </IconButton>
      )}
      <div className="wheel-stack">
        <StepWindow range={range} />
        {paged && (
          <div className="wheel-dots" ref={strip}>
            {groups.map((g, i) => (
              <button
                key={i}
                type="button"
                title={label(g)}
                aria-label={label(g)}
                aria-current={index === i ? "page" : undefined}
                onClick={() => go(i)}
              />
            ))}
          </div>
        )}
      </div>
      {paged &&
        (index + 1 < groups.length ? (
          <IconButton
            className="wheel-next"
            aria-label={text["motion-next-page"]}
            title={label(groups[index + 1])}
            onClick={() => go(index + 1)}
          >
            <ChevronRightIcon size={22} />
          </IconButton>
        ) : (
          <IconButton
            className="wheel-rewind"
            aria-label={text["wheel-rewind"]}
            title={text["wheel-rewind"]}
            onClick={() => go(0)}
          >
            <svg
              aria-hidden="true"
              width={22}
              height={22}
              viewBox="0 0 24 24"
              fill="currentColor"
            >
              <path d="M5 5h2v14H5zm13 0v14L8 12z" />
            </svg>
          </IconButton>
        ))}
      {paged && (
        <span className="sr-only" aria-live="polite">
          {format("motion-page", { page: index + 1, count: groups.length })}
        </span>
      )}
    </nav>
  )
}
