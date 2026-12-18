/** biome-ignore-all lint/suspicious/noArrayIndexKey: Grid slots and sorted voice ranks are stable identities, including repeated pitches. */
import { noteNumberToName } from "@midiseq/core"
import { ReactNode, useEffect, useRef } from "react"
import { useMediaQuery } from "../../../hooks/useMediaQuery"
import { useFormat, useLocalization } from "../../../localize/useLocalization"
import { Button, IconButton } from "../../ui/Button"
import { ChevronLeftIcon, ChevronRightIcon } from "../../ui/mdi"
import { measure, Option } from "./morph"
import { motionInto } from "./motion"
import type { MorphEditor } from "./useMorph"
import "./motion.css"

export type MotionRadarProps = {
  children?: ReactNode
  editor?: MorphEditor
  steps: readonly (readonly number[])[]
  selected: number
  pageStep?: number
  playing: number | null
  renderStep: (index: number) => ReactNode
  onSelect: (index: number) => void
}

const stepNumber = (i: number) => String(i + 1).padStart(2, "0")
// At zero, adjacent handles on a 16-step page still need separate hit areas.
const zeroRadius = 80
const ringSpacing = 28
const position = (i: number, count: number, radius: number) => {
  const angle = (i * 2 * Math.PI) / count - Math.PI / 2
  return [300 + Math.cos(angle) * radius, 300 + Math.sin(angle) * radius]
}

export const MotionRadar = ({
  children,
  editor,
  steps,
  selected,
  pageStep = selected,
  playing,
  renderStep,
  onSelect,
}: MotionRadarProps) => {
  const text = useLocalization()
  const format = useFormat()
  const page = Math.floor(
    Math.max(0, Math.min(pageStep, steps.length - 1)) / 16,
  )
  const start = page * 16
  const pages = Math.ceil(steps.length / 16)
  const count = Math.min(16, steps.length - start)
  const metric = editor?.metric ?? "movement"
  const values = steps.map((notes, i) =>
    measure(steps[(i + steps.length - 1) % steps.length], notes, metric),
  )
  const ring =
    editor?.ring ??
    Math.max(1, Math.ceil(Math.max(0, ...values.map((v) => v ?? 0)) / 4))
  const points = Array.from({ length: count }, (_, i) => {
    const value = values[start + i]
    return value === null
      ? null
      : position(i, count, zeroRadius + (ringSpacing * value) / ring)
  })
  const drag = useRef<{
    pointer: number
    index: number
    x: number
    y: number
    value: number
    last: Option
    options: Option[]
  } | null>(null)
  useEffect(() => {
    if (!editor?.active || drag.current?.index !== selected) drag.current = null
  }, [editor?.active, selected])
  useEffect(() => {
    const endDrag = (event: KeyboardEvent) => {
      if (event.key === "Escape") drag.current = null
    }
    window.addEventListener("keydown", endDrag)
    return () => window.removeEventListener("keydown", endDrag)
  }, [])
  return (
    <section className="motion-radar" aria-label={text["motion-title"]}>
      <div className="motion-tools">
        {editor && (
          <fieldset
            aria-label={text["motion-title"]}
            className="m-0 flex min-w-0 flex-wrap gap-strip border-0 p-0"
          >
            {(["movement", "tension"] as const).map((value) => (
              <Button
                key={value}
                size="pill"
                active={value === metric}
                aria-pressed={value === metric}
                onClick={() => {
                  if (value !== metric) editor.selectMetric(value)
                }}
              >
                {text[`morph-${value}`]}
              </Button>
            ))}
          </fieldset>
        )}
        {pages > 1 && (
          <nav
            dir="ltr"
            className="motion-pages"
            aria-label={text["motion-pages"]}
          >
            <IconButton
              aria-label={text["motion-previous-page"]}
              title={text["motion-previous-page"]}
              disabled={page === 0}
              onClick={() => onSelect(start - 16)}
            >
              <ChevronLeftIcon size={18} />
            </IconButton>
            <span aria-live="polite">
              <span className="sr-only">
                {format("motion-page", { page: page + 1, count: pages })}
              </span>
              <span aria-hidden="true" className="font-mono text-small">
                {page + 1} / {pages}
              </span>
            </span>
            <IconButton
              aria-label={text["motion-next-page"]}
              title={text["motion-next-page"]}
              disabled={page + 1 >= pages}
              onClick={() => onSelect(start + 16)}
            >
              <ChevronRightIcon size={18} />
            </IconButton>
          </nav>
        )}
      </div>
      <p className="sr-only">
        {metric === "movement"
          ? text["motion-grid-order"]
          : text["morph-score"]}
      </p>
      <div className="motion-orbit" dir="ltr">
        <svg
          key={page}
          viewBox="0 0 600 600"
          aria-hidden="true"
          className="motion-chart"
        >
          {[0, 1, 2, 3, 4].map((n) => (
            <circle
              key={n}
              cx="300"
              cy="300"
              r={zeroRadius + n * ringSpacing}
              className="motion-ring"
            />
          ))}
          {points.map((point, i) => {
            const outer = position(i, count, 196)
            const next = points[(i + 1) % count]
            const connect = i < count - 1 || steps.length <= 16
            return (
              <g key={start + i}>
                <line
                  x1="300"
                  y1="300"
                  x2={outer[0]}
                  y2={outer[1]}
                  className="motion-ring"
                />
                {point && next && connect && (
                  <path
                    d={`M${point[0]},${point[1]} L${next[0]},${next[1]}`}
                    className="motion-trace"
                  />
                )}
                {start + i === selected && (
                  <line
                    x1="300"
                    y1="300"
                    x2={outer[0]}
                    y2={outer[1]}
                    className="motion-selected"
                  />
                )}
                {point && (
                  <circle
                    cx={point[0]}
                    cy={point[1]}
                    r={start + i === selected ? 7 : 4}
                    className={
                      start + i === selected
                        ? "motion-point motion-point-selected"
                        : "motion-point"
                    }
                  />
                )}
                {!point && (
                  <path
                    d={`M${outer[0] - 4},${outer[1] - 4}l8,8m-8,0l8,-8`}
                    className="motion-gap"
                  />
                )}
              </g>
            )
          })}
          <circle cx="300" cy="300" r="27" className="motion-center" />
          <text x="300" y="307" textAnchor="middle" className="motion-total">
            {values[selected] ?? "—"}
          </text>
          {editor?.active &&
            editor.options[selected]?.map((o) => {
              if (
                selected < start ||
                selected >= start + count ||
                o.value === values[selected]
              )
                return null
              const [x, y] = position(
                selected - start,
                count,
                zeroRadius + (ringSpacing * o.value) / ring,
              )
              return (
                <circle
                  key={o.value}
                  cx={x}
                  cy={y}
                  r={o.notes === editor.original[selected] ? 6 : 3}
                  className="morph-stop"
                />
              )
            })}
        </svg>
        {editor?.active &&
          points.map((point, i) => {
            const index = start + i
            const choices = editor.options[index]
            if (!point || choices.length < 2) return null
            const current = choices.find((o) => o.value === values[index])
            if (!current) return null
            return (
              <div
                key={index}
                aria-hidden="true"
                className="morph-hit"
                style={{ left: `${point[0] / 6}%`, top: `${point[1] / 6}%` }}
                onPointerDown={(event) => {
                  if (event.button !== 0 || drag.current) return
                  event.currentTarget.setPointerCapture(event.pointerId)
                  drag.current = {
                    pointer: event.pointerId,
                    index,
                    x: event.clientX,
                    y: event.clientY,
                    value: current.value,
                    last: current,
                    options: choices,
                  }
                  if (index !== selected) onSelect(index)
                }}
                onPointerMove={(event) => {
                  const d = drag.current
                  if (
                    !d ||
                    d.pointer !== event.pointerId ||
                    d.index !== index ||
                    d.options !== choices ||
                    selected !== index
                  )
                    return
                  const width =
                    event.currentTarget.parentElement?.getBoundingClientRect()
                      .width
                  if (!width) return
                  // Project the pointer delta onto this spoke only. Grabbing
                  // an edge of the hit area must not change the starting value.
                  const [x, y] = position(i, count, 1)
                  const delta =
                    (event.clientX - d.x) * (x - 300) +
                    (event.clientY - d.y) * (y - 300)
                  const target =
                    d.value + (((delta * 600) / width) * ring) / ringSpacing
                  const nearest = choices.reduce((a, b) =>
                    Math.abs(b.value - target) < Math.abs(a.value - target)
                      ? b
                      : a,
                  )
                  if (nearest === d.last) return
                  d.last = nearest
                  editor.preview(index, nearest)
                }}
                onPointerUp={(event) => {
                  if (drag.current?.pointer === event.pointerId)
                    drag.current = null
                }}
                onLostPointerCapture={(event) => {
                  if (drag.current?.pointer === event.pointerId) {
                    drag.current = null
                    editor.cancel()
                  }
                }}
              />
            )
          })}
        {points.map((_, i) => {
          // Let diagonal pads use the corners so wide chord labels clear
          // their neighbours. Keep each centre on its spoke and 8% inset.
          const [dx, dy] = position(i, count, 1)
          const extent = Math.max(Math.abs(dx - 300), Math.abs(dy - 300))
          const [x, y] = position(i, count, Math.min(302, 252 / extent))
          return (
            <div
              key={start + i}
              className="motion-pad"
              style={{ left: `${x / 6}%`, top: `${y / 6}%` }}
              data-selected={start + i === selected}
              data-playing={start + i === playing}
            >
              {renderStep(start + i)}
            </div>
          )
        })}
      </div>
      <p className="sr-only">
        {metric === "movement" ? (
          <>
            {format("motion-rings", { count: ring })} {text["motion-gaps"]}
          </>
        ) : (
          format("morph-rings", { count: ring })
        )}
      </p>
      <ol className="sr-only">
        {points.map((_, i) => (
          <li key={start + i}>
            {metric === "tension"
              ? `${format("sequencer-step-number", { step: stepNumber(start + i) })} · ${text["morph-tension"]} ${values[start + i] ?? "—"}`
              : format("motion-step-total", {
                  step: stepNumber(start + i),
                  total: values[start + i] ?? "—",
                })}
          </li>
        ))}
      </ol>
      {children}
    </section>
  )
}

export type MotionDetailProps = {
  steps: readonly (readonly number[])[]
  selected: number
  onHear?: (() => void) | null
}

export const MotionDetail = ({
  steps,
  selected,
  onHear,
}: MotionDetailProps) => {
  const text = useLocalization()
  const format = useFormat()
  const motion = motionInto(steps, selected)
  const wide = useMediaQuery("(min-width: 63rem)")
  const previous = steps.length
    ? (selected + steps.length - 1) % steps.length
    : 0
  const pitches = motion?.pairs.flatMap((p) => [p.from, p.to]) ?? [60]
  // Equal spacing between distinct pitches keeps dense voicings legible.
  // The signed labels, rather than line lengths, give exact semitones.
  const orderedPitches = [...new Set(pitches)].sort((a, b) => b - a)
  const diagramHeight = Math.max(230, (orderedPitches.length + 1) * 22)
  const y = (note: number) =>
    24 +
    (orderedPitches.indexOf(note) * (diagramHeight - 48)) /
      Math.max(1, orderedPitches.length - 1)
  const direction = (delta: number) =>
    text[delta > 0 ? "motion-up" : delta < 0 ? "motion-down" : "motion-held"]
  const signed = (delta: number) =>
    delta < 0 ? `−${Math.abs(delta)}` : delta > 0 ? `+${delta}` : "0"
  const route = format("motion-route", {
    from: stepNumber(previous),
    to: stepNumber(selected),
  })
  const comparison = motion ? (
    <>
      <p className="motion-summary">
        <strong>{format("motion-total", { count: motion.total })}</strong>
        <span>
          {format("motion-held-count", {
            held: motion.pairs.filter((p) => p.delta === 0).length,
            count: motion.pairs.length,
          })}
        </span>
      </p>
      <div className="motion-slope-scroll">
        <svg
          viewBox={`0 0 360 ${diagramHeight}`}
          aria-hidden="true"
          className="motion-slope"
        >
          {motion.pairs.map((pair, i) => (
            <g
              key={i}
              className={
                pair.delta > 0
                  ? "motion-rise"
                  : pair.delta < 0
                    ? "motion-fall"
                    : "motion-hold"
              }
            >
              <line
                x1="70"
                y1={y(pair.from)}
                x2="268"
                y2={y(pair.to)}
                stroke="currentColor"
                strokeWidth="2"
                strokeDasharray={pair.delta === 0 ? "4 4" : undefined}
              />
              <circle
                cx="70"
                cy={y(pair.from)}
                r="4"
                fill="var(--midiseq-background)"
                stroke="currentColor"
                strokeWidth="2"
              />
              <circle cx="268" cy={y(pair.to)} r="4" fill="currentColor" />
              <text x="60" y={y(pair.from) + 4} textAnchor="end">
                {noteNumberToName(pair.from)}
              </text>
              <text x="280" y={y(pair.to) + 4}>
                {noteNumberToName(pair.to)}
              </text>
              <text x="354" y={y(pair.to) + 4} textAnchor="end">
                {signed(pair.delta)}
              </text>
            </g>
          ))}
        </svg>
      </div>
      <ul className="sr-only">
        {motion.pairs.map((pair, i) => (
          <li key={i}>
            {format("motion-pair", {
              from: noteNumberToName(pair.from),
              to: noteNumberToName(pair.to),
              delta: signed(pair.delta),
              count: Math.abs(pair.delta),
              direction: direction(pair.delta),
            })}
          </li>
        ))}
      </ul>
      <p className="sr-only">{text["motion-pairing"]}</p>
    </>
  ) : (
    <p className="motion-unavailable">{text["motion-unavailable"]}</p>
  )
  return (
    <section
      className="radar-detail motion-detail"
      aria-label={text["motion-title"]}
    >
      {wide ? (
        <>
          <p className="motion-route">{route}</p>
          {comparison}
        </>
      ) : (
        <details>
          <summary className="motion-route">{route}</summary>
          {comparison}
        </details>
      )}
      {onHear !== undefined && (
        <Button
          size="sm"
          className="mt-3"
          type="button"
          disabled={!motion || !onHear}
          onClick={() => {
            if (motion) onHear?.()
          }}
        >
          {text["motion-hear"]}
        </Button>
      )}
    </section>
  )
}
