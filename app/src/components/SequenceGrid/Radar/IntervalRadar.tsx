import { pitchClassName } from "@midiseq/core"
import { useState } from "react"
import { useFormat } from "../../../localize/useLocalization"
import { Button } from "../../ui/Button"
import { Tooltip } from "../../ui/Tooltip"
import {
  intervalCounts,
  intervalPairs,
  intervalScale,
  sameIntervals,
} from "./intervals"

export { sameIntervals } from "./intervals"

const axisNames = ["m2 / M7", "M2 / m7", "m3 / M6", "M3 / m6", "P4 / P5"]
const shortNames = ["m2", "M2", "m3", "M3", "P4", "TT"]
const intervalKeys = [
  "sequencer-interval-minor-second",
  "sequencer-interval-major-second",
  "sequencer-interval-minor-third",
  "sequencer-interval-major-third",
  "sequencer-interval-fourth",
  "sequencer-interval-tritone",
] as const
const point = (axis: number, radius: number) => {
  const angle = (axis * Math.PI) / 3 - Math.PI / 2
  return [160 + Math.cos(angle) * radius, 160 + Math.sin(angle) * radius]
}
const polygon = (radii: readonly number[]) =>
  radii.map((radius, axis) => point(axis, radius).join(",")).join(" ")

const Diagram = ({
  counts,
  scale,
  detail = false,
  focus,
}: {
  counts: readonly number[]
  scale: number
  detail?: boolean
  focus?: number
}) => {
  const say = useFormat()
  const names = [...axisNames, say("sequencer-interval-tritone")]
  const label = say("sequencer-interval-summary", {
    counts: counts.map((count, axis) => `${names[axis]}: ${count}`).join(", "),
  })
  const radius = detail ? 95 : 144
  const radial = (count: number) => radius * (0.08 + (0.92 * count) / scale)
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox="0 0 320 320"
      data-interval-scale={scale}
      className="block h-full w-full"
      style={{ color: "var(--radar-ink, var(--midiseq-theme))" }}
    >
      <title>{label}</title>
      {Array.from({ length: scale + 1 }, (_, ring) => ring).map((ring) => (
        <polygon
          key={ring}
          points={polygon(Array(6).fill(radial(ring)))}
          fill="none"
          stroke="var(--midiseq-divider)"
          strokeWidth={detail ? 0.8 : 2}
        />
      ))}
      {counts.map((_, axis) => {
        const [x, y] = point(axis, radius)
        const [tx, ty] = point(axis, radius + 35)
        return (
          <g key={shortNames[axis]}>
            <line
              x1="160"
              y1="160"
              x2={x}
              y2={y}
              stroke="var(--midiseq-divider)"
            />
            {detail && (
              <text
                x={tx}
                y={ty}
                textAnchor="middle"
                dominantBaseline="middle"
                fill="var(--midiseq-fg)"
                fontSize="13"
                fontWeight={axis === focus ? 700 : 400}
              >
                {names[axis]}
              </text>
            )}
          </g>
        )
      })}
      <path
        className="interval-shape"
        d={`M${polygon(counts.map(radial))}Z`}
        fill="currentColor"
        fillOpacity="0.22"
        stroke="currentColor"
        strokeWidth={detail ? 2.5 : 8}
        strokeLinejoin="round"
      />
      {counts.map((count, axis) => {
        const [cx, cy] = point(axis, radial(count))
        return (
          <g key={shortNames[axis]}>
            <circle
              cx={cx}
              cy={cy}
              r={detail ? 5 : 11}
              fill="currentColor"
              stroke="var(--midiseq-background)"
            />
            {detail && axis === focus && (
              <circle
                className="interval-focus"
                cx={cx}
                cy={cy}
                r="8"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              />
            )}
          </g>
        )
      })}
    </svg>
  )
}

/** Compact geometry only; the host owns the step number, chord and state cues. */
export const IntervalRadar = ({
  notes,
  scale,
}: {
  notes: readonly number[]
  scale: number
}) => <Diagram counts={intervalCounts(notes)} scale={scale} />

export const IntervalDetail = ({
  steps,
  selected,
}: {
  steps: readonly (readonly number[])[]
  selected: number
}) => {
  const say = useFormat()
  const notes = steps[selected] ?? []
  const counts = intervalCounts(notes)
  const pairs = intervalPairs(notes)
  const scale = intervalScale(steps)
  const [chosenAxis, setChosenAxis] = useState<number | null>(null)
  const focus = chosenAxis ?? counts.indexOf(Math.max(...counts))
  const names = [...axisNames, say("sequencer-interval-tritone")]
  const matches = steps.filter(
    (other, index) => index !== selected && sameIntervals(notes, other),
  ).length
  return (
    <>
      <div className="radar-info">
        <div className="flex flex-wrap justify-between gap-2">
          <strong>{say("sequencer-interval-title")}</strong>
          <span>{say("sequencer-interval-matches", { count: matches })}</span>
        </div>
        <fieldset
          aria-label={say("sequencer-interval-counts")}
          className="m-0 grid min-w-0 grid-cols-3 gap-group border-0 p-0"
        >
          {counts.map((count, axis) => (
            <Tooltip
              key={shortNames[axis]}
              content={say("sequencer-interval-axis-count", {
                interval: say(intervalKeys[axis]),
                count,
              })}
            >
              <Button
                size="pill"
                className="w-full justify-center"
                active={axis === focus}
                aria-pressed={axis === focus}
                aria-label={say("sequencer-interval-axis-count", {
                  interval: names[axis],
                  count,
                })}
                onClick={() => setChosenAxis(axis)}
              >
                {shortNames[axis]} <b>{count}</b>
              </Button>
            </Tooltip>
          ))}
        </fieldset>
        <p className="m-0" aria-live="polite">
          <strong>{names[focus]}</strong>
          {" · "}
          <span dir="ltr">
            {pairs[focus]
              .map(([a, b]) => `${pitchClassName(a)}–${pitchClassName(b)}`)
              .join(", ") || say("sequencer-interval-no-pairs")}
          </span>
        </p>
        <p className="sr-only">{say("sequencer-interval-rule")}</p>
        <p className="sr-only">
          {say("sequencer-interval-scale", { count: scale })}
        </p>
        <p className="sr-only">{say("sequencer-interval-equal")}</p>
      </div>
      <div className="radar-plot">
        <Diagram counts={counts} scale={scale} detail focus={focus} />
      </div>
    </>
  )
}
