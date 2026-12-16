/** biome-ignore-all lint/suspicious/noArrayIndexKey: Grid slots and sorted voice ranks are stable identities, including repeated pitches. */
import { noteNumberToName } from "@midiseq/core"
import type { ReactNode } from "react"
import { useFormat, useLocalization } from "../../../localize/useLocalization"
import { motionInto } from "./motion"
import "./motion.css"

export type MotionRadarProps = {
  steps: readonly (readonly number[])[]
  selected: number
  pageStep?: number
  playing: number | null
  renderStep: (index: number) => ReactNode
  onSelect: (index: number) => void
}

const stepNumber = (i: number) => String(i + 1).padStart(2, "0")
const position = (i: number, count: number, radius: number) => {
  const angle = (i * 2 * Math.PI) / count - Math.PI / 2
  return [300 + Math.cos(angle) * radius, 300 + Math.sin(angle) * radius]
}

export const MotionRadar = ({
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
  const count = Math.min(16, steps.length - start)
  const motions = steps.map((_, i) => motionInto(steps, i))
  const ring = Math.max(
    1,
    Math.ceil(Math.max(0, ...motions.map((m) => m?.total ?? 0)) / 4),
  )
  const points = Array.from({ length: count }, (_, i) => {
    const motion = motions[start + i]
    return motion === null
      ? null
      : position(i, count, 32 + (160 * motion.total) / (ring * 4))
  })
  return (
    <section className="motion-radar" aria-label={text["motion-title"]}>
      <p className="motion-caption">{text["motion-grid-order"]}</p>
      <div className="motion-orbit" dir="ltr">
        <svg viewBox="0 0 600 600" aria-hidden="true" className="motion-chart">
          {[1, 2, 3, 4].map((n) => (
            <circle
              key={n}
              cx="300"
              cy="300"
              r={32 + n * 40}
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
                  <line
                    x1={point[0]}
                    y1={point[1]}
                    x2={next[0]}
                    y2={next[1]}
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
            {motions[selected]?.total ?? "—"}
          </text>
        </svg>
        {points.map((_, i) => {
          const [x, y] = position(i, count, 254)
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
      <p className="motion-caption">
        {format("motion-rings", { count: ring })} {text["motion-gaps"]}
      </p>
      <ol className="motion-sr-only">
        {points.map((_, i) => (
          <li key={start + i}>
            {format("motion-step-total", {
              step: stepNumber(start + i),
              total: motions[start + i]?.total ?? "—",
            })}
          </li>
        ))}
      </ol>
      {steps.length > 16 && (
        <nav className="motion-pages" aria-label={text["motion-pages"]}>
          <button
            type="button"
            disabled={page === 0}
            onClick={() => onSelect(start - 16)}
          >
            {text["motion-previous-page"]}
          </button>
          <span>
            {format("motion-page", {
              page: page + 1,
              count: Math.ceil(steps.length / 16),
            })}
          </span>
          <button
            type="button"
            disabled={start + 16 >= steps.length}
            onClick={() => onSelect(start + 16)}
          >
            {text["motion-next-page"]}
          </button>
        </nav>
      )}
    </section>
  )
}

export type MotionDetailProps = {
  steps: readonly (readonly number[])[]
  selected: number
  onHear: (() => void) | null
}

export const MotionDetail = ({
  steps,
  selected,
  onHear,
}: MotionDetailProps) => {
  const text = useLocalization()
  const format = useFormat()
  const motion = motionInto(steps, selected)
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
  return (
    <section className="motion-detail" aria-label={text["motion-title"]}>
      <h3>{text["motion-title"]}</h3>
      <p className="motion-route">
        {format("motion-route", {
          from: stepNumber(previous),
          to: stepNumber(selected),
        })}
      </p>
      {motion ? (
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
          <ul className="motion-pairs">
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
          <p className="motion-caption">{text["motion-pairing"]}</p>
        </>
      ) : (
        <p className="motion-unavailable">{text["motion-unavailable"]}</p>
      )}
      <button
        className="motion-hear"
        type="button"
        disabled={!motion || !onHear}
        onClick={() => {
          if (motion) onHear?.()
        }}
      >
        {text["motion-hear"]}
      </button>
    </section>
  )
}
