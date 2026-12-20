/** biome-ignore-all lint/suspicious/noArrayIndexKey: Sorted voice ranks are stable identities. */
import { noteNumberToName } from "@midiseq/core"
import { useMediaQuery } from "../../../../hooks/useMediaQuery"
import {
  useFormat,
  useLocalization,
} from "../../../../localize/useLocalization"
import { Button } from "../../../ui/Button"
import { motionInto } from "../motion"

const stepNumber = (i: number) => String(i + 1).padStart(2, "0")
export type MotionDetailProps = {
  steps: readonly (readonly number[])[]
  selected: number
  destination?: number
  onHear?: (() => void) | null
}

export const MotionDetail = ({
  steps,
  selected,
  onHear,
  destination,
}: MotionDetailProps) => {
  const text = useLocalization()
  const format = useFormat()
  const motion =
    destination === undefined
      ? motionInto(steps, selected)
      : motionInto([steps[selected], steps[destination]], 1)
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
  const route =
    destination !== undefined
      ? format("wheel-route", {
          from: stepNumber(selected),
          to: stepNumber(destination),
        })
      : format("motion-route", {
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
