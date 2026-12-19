import { chordOfNotes, inScale, noteNumberToName } from "@midiseq/core"
import {
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react"
import { useLocalization } from "../../../../localize/useLocalization"
import { isBlackKey } from "../../../StepEditor/envelopeGeometry"
import { PIANO_WIDTH, PianoKeys } from "../../../StepEditor/PianoKeys"
import { AlertIcon } from "../../../ui/mdi"
import type { MorphEditor } from "../useMorph"

const keyboard = Array.from({ length: 128 }, (_, i) => 127 - i)
// Chromatic order from C. A pitch keeps its hue through octave and rank changes.
const pitchColors = [
  "#b28aff",
  "#d579f1",
  "#f56aa7",
  "#ff796c",
  "#ffab40",
  "#f4d556",
  "#a6db5a",
  "#44d892",
  "#35d1be",
  "#49c8ed",
  "#61aaff",
  "#8796ff",
]
export const pitchColor = (n: number) => pitchColors[n % 12]
type Gesture = {
  id: number
  n: number
  source: readonly number[]
  y: number
  scroll: number
  target: number
  moved: boolean
  invalid?: boolean
}
export function MiniRoll({
  editor,
  selected,
}: {
  editor: MorphEditor
  selected: number
}) {
  const text = useLocalization()
  const {
    steps,
    original,
    active: available,
    candidate,
    context: { successor: next },
    draftMessage,
    setMessage,
  } = editor
  const pitches = steps[selected]
  const saved = original[selected]
  const prev = (selected + steps.length - 1) % steps.length
  const viewport = useRef<HTMLDivElement>(null)
  const grab = useRef<Gesture | null>(null)

  const [cursor, setCursor] = useState(saved.at(-1) ?? 60)
  const [hover, setHover] = useState<number | null>(null)
  const [space, setSpace] = useState(186)
  const [zoom, setZoom] = useState<number | null>(null)
  const framed = [...saved, ...original[next], ...original[prev]]
  const span = framed.length
    ? Math.max(...framed) - Math.min(...framed) + 1
    : 13
  const row =
    zoom ??
    Math.max(9, Math.min(16, Math.floor(space / Math.max(13, span + 1))))
  useLayoutEffect(() => {
    const el = viewport.current
    if (!el || typeof ResizeObserver === "undefined") return
    const resize = new ResizeObserver(() => setSpace(el.clientHeight))
    resize.observe(el)
    setSpace(el.clientHeight)
    return () => resize.disconnect()
  }, [])
  const height = 128 * row
  const middle = framed.length
    ? (Math.min(...framed) + Math.max(...framed)) / 2
    : 60
  // biome-ignore lint/correctness/useExhaustiveDependencies: Reframe after layout or comparison changes, preserving manual pan during edits.
  useLayoutEffect(() => {
    const el = viewport.current
    if (el && !grab.current)
      el.scrollTop = (127 - middle + 0.5) * row - el.clientHeight / 2
  }, [middle, row, space, next])
  // A chart edit may move the entire chord outside the current viewport.
  // Preserve deliberate panning and the pointer origin during a roll gesture.
  const low = Math.min(...pitches)
  const high = Math.max(...pitches)
  useLayoutEffect(() => {
    const el = viewport.current
    if (!el || grab.current || !Number.isFinite(low)) return
    const top = (127 - high) * row
    const bottom = (128 - low) * row
    if (top < el.scrollTop || bottom > el.scrollTop + el.clientHeight) {
      el.scrollTop = (top + bottom - el.clientHeight) / 2
    }
  }, [low, high, row])
  const propose = editor.moveNote
  function toggle(n: number) {
    setCursor(n)
    propose(
      pitches.includes(n) ? pitches.filter((p) => p !== n) : [...pitches, n],
    )
  }
  function begin(e: PointerEvent<HTMLButtonElement>, n: number) {
    if (!available || e.button !== 0 || grab.current || !viewport.current)
      return
    e.preventDefault()
    e.currentTarget.focus({ preventScroll: true })
    e.currentTarget.setPointerCapture(e.pointerId)
    grab.current = {
      id: e.pointerId,
      n,
      source: pitches,
      y: e.clientY,
      scroll: viewport.current.scrollTop,
      target: n,
      moved: false,
    }
    setCursor(n)
    setMessage(null)
  }
  function move(e: PointerEvent) {
    const g = grab.current
    if (!g || e.pointerId !== g.id || !viewport.current) return
    const diff = Math.round(
      (e.clientY - g.y + viewport.current.scrollTop - g.scroll) / row,
    )
    const n = Math.max(0, Math.min(127, g.n - diff))
    if (n === g.target) return
    g.moved = true
    g.target = n
    const ns = g.source.includes(g.n)
      ? g.source.map((p) => (p === g.n ? n : p))
      : [...g.source, n]
    g.invalid = !propose(ns)
    if (!g.invalid) setCursor(n)
  }
  function finish(e: PointerEvent, canceled = false) {
    const g = grab.current
    if (!g || e.pointerId !== g.id || !viewport.current) return
    grab.current = null
    if (canceled || g.invalid) {
      if (g.moved) {
        editor.moveNote(g.source)
        if (g.invalid) setMessage(draftMessage)
      }
      setCursor(g.n)
      return
    }
    if (!g.moved) toggle(g.n)
    else focus(g.target)
  }
  function focus(n: number) {
    if (!viewport.current) return
    setCursor(n)
    const b = viewport.current.querySelector('[data-roll-pitch="' + n + '"]')
    if (!(b instanceof HTMLElement)) return
    b.focus({ preventScroll: true })
    const el = viewport.current
    const top = (127 - n) * row
    if (top < el.scrollTop) el.scrollTop = top
    if (top + row > el.scrollTop + el.clientHeight)
      el.scrollTop = top + row - el.clientHeight
  }
  function key(e: KeyboardEvent, n: number) {
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault()
      e.stopPropagation()
      toggle(n)
      return
    }
    if (e.key === "Escape") {
      grab.current = null
      setMessage(null)
      return
    }
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault()
      if (pitches.includes(n)) toggle(n)
      return
    }
    const keys: Record<string, number> = {
      ArrowUp: 1,
      ArrowDown: -1,
      PageUp: 12,
      PageDown: -12,
    }
    const d = keys[e.key]
    if (!d) return
    e.preventDefault()
    const dest = n + d
    if (dest < 0 || dest > 127) {
      setMessage("wheel-bounds")
      return
    }
    if (
      e.shiftKey ||
      !pitches.includes(n) ||
      propose(pitches.map((p) => (p === n ? dest : p)))
    )
      focus(dest)
  }
  const label = (i: number) =>
    String(i + 1).padStart(2, "0") + " " + (chordOfNotes(steps[i])?.name ?? "")
  const ghosts = (i: number) =>
    steps[i].map((n) => (
      <i
        key={n}
        data-ghost-pitch={n}
        style={{
          top: (127 - n) * row,
          height: row - 1,
          background: pitchColor(n),
        }}
      />
    ))
  return (
    <div
      className="mini-roll"
      dir="ltr"
      style={
        {
          "--key-width": PIANO_WIDTH + "px",
          "--key-height": row + "px",
        } as CSSProperties
      }
    >
      <div className="mini-ruler">
        <div>
          <button
            type="button"
            aria-label={text["sequencer-zoom-out"]}
            disabled={row <= 9}
            onClick={() => setZoom(row - 1)}
          >
            −
          </button>
          <button
            type="button"
            aria-label={text["sequencer-zoom-in"]}
            disabled={row >= 24}
            onClick={() => setZoom(row + 1)}
          >
            +
          </button>
        </div>
        <span>{label(prev)}</span>
        <strong>{label(selected)}</strong>
        <span>{label(next)}</span>
      </div>
      <div ref={viewport} className="mini-scroll">
        <div className="mini-grid" style={{ height }}>
          <PianoKeys
            rows={keyboard}
            collapsed={false}
            scale={candidate.scale}
            height={height}
            pad={0}
            keyHeight={row}
          />
          <div className="mini-ghost" aria-hidden="true">
            {ghosts(prev)}
          </div>
          <fieldset
            className="mini-edit min-w-0 m-0 border-0 p-0"
            aria-label={text["wheel-edit"]}
            onMouseLeave={() => setHover(null)}
          >
            {keyboard.map((n) => {
              const present = pitches.includes(n)
              const outside =
                present && candidate.scale && !inScale(candidate.scale, n)
              return (
                <button
                  key={n}
                  type="button"
                  data-roll-pitch={n}
                  aria-label={
                    noteNumberToName(n) +
                    (outside ? " · " + text["sequencer-step-out-of-scale"] : "")
                  }
                  disabled={!available}
                  aria-pressed={present}
                  tabIndex={cursor === n ? 0 : -1}
                  onPointerDown={(e) => begin(e, n)}
                  onPointerMove={move}
                  onPointerUp={(e) => finish(e)}
                  onPointerCancel={(e) => finish(e, true)}
                  onLostPointerCapture={(e) => finish(e, true)}
                  onFocus={() => setCursor(n)}
                  onKeyDown={(e) => key(e, n)}
                  onMouseEnter={() => setHover(n)}
                  onClick={(e) => {
                    if (e.detail === 0) toggle(n)
                  }}
                >
                  {present && (
                    <span style={{ background: pitchColor(n) }}>
                      {outside ? (
                        <span className="text-error">
                          <span>{noteNumberToName(n)}</span>
                          <AlertIcon
                            size={10}
                            role="img"
                            aria-label={text["sequencer-step-out-of-scale"]}
                          />
                        </span>
                      ) : (
                        noteNumberToName(n)
                      )}
                    </span>
                  )}
                  {!present &&
                    hover === n &&
                    !grab.current &&
                    noteNumberToName(n)}
                </button>
              )
            })}
          </fieldset>
          <div className="mini-ghost" aria-hidden="true">
            {ghosts(next)}
          </div>
          <div className="mini-lines" aria-hidden="true">
            {keyboard.map((n) => (
              <div
                key={n}
                style={{
                  background: isBlackKey(n)
                    ? "var(--midiseq-roll-black)"
                    : "var(--midiseq-roll-white)",
                }}
              />
            ))}
          </div>
        </div>
      </div>
      <output>
        {!available
          ? text["wheel-stopped"]
          : draftMessage
            ? text[draftMessage]
            : text["wheel-hint"]}
      </output>
    </div>
  )
}
