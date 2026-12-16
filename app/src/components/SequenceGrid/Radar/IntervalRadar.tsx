import { pitchClassName } from "@midiseq/core"
import { useState } from "react"
import { useFormat } from "../../../localize/useLocalization"
import { Button } from "../../ui/Button"
import {
  intervalCounts,
  intervalPairs,
  intervalScale,
  sameIntervals,
} from "./intervals"

export { sameIntervals } from "./intervals"

const axisNames = ["m2 / M7", "M2 / m7", "m3 / M6", "M3 / m6", "P4 / P5"]
const shortNames = ["m2", "M2", "m3", "M3", "P4", "TT"]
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
      style={{ color: "var(--midiseq-theme)" }}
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
        const [tx, ty] = point(axis, radius + 28)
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
                fontSize="11"
                fontWeight={axis === focus ? 700 : 400}
              >
                {names[axis]}
              </text>
            )}
          </g>
        )
      })}
      <polygon
        points={polygon(counts.map(radial))}
        fill="currentColor"
        fillOpacity="0.22"
        stroke="currentColor"
        strokeWidth={detail ? 2 : 4}
        strokeLinejoin="round"
      />
      {counts.map((count, axis) => {
        const [cx, cy] = point(axis, radial(count))
        return (
          <g key={shortNames[axis]}>
            <circle
              cx={cx}
              cy={cy}
              r={detail ? 4 : 7}
              fill="var(--midiseq-fg)"
              stroke="var(--midiseq-background)"
            />
            {detail && axis === focus && (
              <circle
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
  steps,
}: {
  notes: readonly number[]
  steps: readonly (readonly number[])[]
}) => <Diagram counts={intervalCounts(notes)} scale={intervalScale(steps)} />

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
    <div
      className="flex min-w-0 flex-col gap-3 text-small"
      style={{ color: "var(--midiseq-fg)" }}
    >
      <div className="flex flex-wrap justify-between gap-2">
        <strong>{say("sequencer-interval-title")}</strong>
        <span>{say("sequencer-interval-matches", { count: matches })}</span>
      </div>
      <div className="aspect-square w-full">
        <Diagram counts={counts} scale={scale} detail focus={focus} />
      </div>
      <fieldset
        aria-label={say("sequencer-interval-counts")}
        className="m-0 flex min-w-0 flex-wrap justify-center gap-1 border-0 p-0"
      >
        {counts.map((count, axis) => (
          <Button
            key={shortNames[axis]}
            size="pill"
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
        ))}
      </fieldset>
      <p aria-live="polite">
        <strong>{names[focus]}</strong>
        {" · "}
        <span dir="ltr">
          {pairs[focus]
            .map(([a, b]) => `${pitchClassName(a)}–${pitchClassName(b)}`)
            .join(", ") || say("sequencer-interval-no-pairs")}
        </span>
        {". "}
        {say("sequencer-interval-rule")}
      </p>
      <p>{say("sequencer-interval-scale", { count: scale })}</p>
      <p>{say("sequencer-interval-equal")}</p>
    </div>
  )
}
