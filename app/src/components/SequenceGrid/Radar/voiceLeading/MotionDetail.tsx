/** biome-ignore-all lint/suspicious/noArrayIndexKey: Sorted voice ranks and route columns are stable identities. */
import { chordOfNotes, noteNumberToName } from "@midiseq/core"
import {
  useFormat,
  useLocalization,
} from "../../../../localize/useLocalization"
import { Button } from "../../../ui/Button"
import { motionInto } from "../motion"
import { retained } from "./continuity"
import "./voiceLeading.css"

const stepNumber = (i: number) => String(i + 1).padStart(2, "0")
const signed = (n: number) =>
  n < 0 ? `−${Math.abs(n)}` : n > 0 ? `+${n}` : "0"
const names = (notes: readonly number[]) =>
  notes.map((n) => noteNumberToName(n)).join(" · ") || "—"
export type MotionDetailProps = {
  steps: readonly (readonly number[])[]
  selected: number
  destination?: number
  continuity?: boolean
  tension?: boolean
  onHear?: (() => void) | null
}

/** A jump changes only the right column; incoming always follows grid order. */
export const MotionDetail = ({
  steps,
  selected,
  onHear,
  destination,
  continuity = false,
  tension = false,
}: MotionDetailProps) => {
  const text = useLocalization()
  const format = useFormat()
  if (steps.length < 2)
    return (
      <section
        className="radar-detail motion-detail motion-triplet"
        aria-label={text["motion-title"]}
      >
        <p>{text["voice-single"]}</p>
      </section>
    )
  const indices = [
    (selected + steps.length - 1) % steps.length,
    selected,
    destination ?? (selected + 1) % steps.length,
  ]
  const notes = indices.map((i) => steps[i] ?? [])
  const sides = [
    motionInto(steps, selected),
    motionInto([notes[1], notes[2]], 1),
  ]
  const continuitySides = [
    retained(notes[0], notes[1]),
    retained(notes[1], notes[2]),
  ]
  const scale = [...new Set(notes.flat())].sort((a, b) => b - a)
  const height = Math.max(156, (scale.length - 1) * 22 + 32)
  const y = (n: number) =>
    scale.length < 2
      ? height / 2
      : 16 + (scale.indexOf(n) * (height - 32)) / (scale.length - 1)
  const route = (side: number) =>
    format(
      destination !== undefined && side === 1 ? "wheel-route" : "motion-route",
      { from: stepNumber(indices[side]), to: stepNumber(indices[side + 1]) },
    )
  return (
    <section
      className="radar-detail motion-detail motion-triplet"
      aria-label={text[continuity ? "voice-continuity" : "motion-title"]}
    >
      <div className="triplet-steps" dir="ltr">
        {indices.map((i, col) => (
          <div
            key={col}
            data-motion-step={i + 1}
            aria-current={col === 1 ? "step" : undefined}
          >
            <span>
              {format(
                col === 2 && destination !== undefined
                  ? "voice-jump"
                  : "sequencer-step-number",
                { step: stepNumber(i) },
              )}
            </span>
            <strong title={names(notes[col])}>
              {chordOfNotes(notes[col])?.name ?? "—"}
            </strong>
            <p className="sr-only">{names(notes[col])}</p>
          </div>
        ))}
      </div>
      <svg
        className="triplet-plot"
        width="100%"
        height={height}
        aria-hidden="true"
      >
        {sides.map((motion, side) =>
          continuity
            ? continuitySides[side]?.held.map((n) => (
                <line
                  key={`${side}-${n}`}
                  x1={side === 0 ? "14%" : "59%"}
                  x2={side === 0 ? "41%" : "86%"}
                  y1={y(n)}
                  y2={y(n)}
                  className="motion-hold"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeDasharray="4 4"
                />
              ))
            : motion?.pairs.map(({ from, to, delta }, i) => (
                <g
                  key={`${side}-${i}`}
                  className={
                    delta > 0
                      ? "motion-rise"
                      : delta < 0
                        ? "motion-fall"
                        : "motion-hold"
                  }
                >
                  <line
                    x1={side === 0 ? "14%" : "59%"}
                    x2={side === 0 ? "41%" : "86%"}
                    y1={y(from)}
                    y2={y(to)}
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeDasharray={delta === 0 ? "4 4" : undefined}
                  />
                  <circle
                    cx={side === 0 ? "14%" : "59%"}
                    cy={y(from)}
                    r="3"
                    fill="var(--midiseq-background)"
                    stroke="currentColor"
                  />
                  <circle
                    cx={side === 0 ? "41%" : "86%"}
                    cy={y(to)}
                    r="3"
                    fill="currentColor"
                  />
                  <text
                    x={side === 0 ? "27.5%" : "72.5%"}
                    y={(y(from) + y(to)) / 2}
                    className="triplet-change"
                  >
                    {signed(delta)}
                  </text>
                </g>
              )),
        )}
        {notes.map((pitches, col) =>
          pitches.map((n, rank) => (
            <text
              key={`${col}-${rank}`}
              x={["7%", "50%", "93%"][col]}
              y={y(n)}
              className={col === 1 ? "triplet-current" : undefined}
            >
              {noteNumberToName(n)}
            </text>
          )),
        )}
      </svg>
      <div className="triplet-totals">
        {sides.map((motion, side) => {
          const held = continuitySides[side]
          const available = continuity ? held !== null : motion !== null
          return (
            <div key={side} data-motion-total={motion?.total ?? ""}>
              <p
                className={
                  side === 1 ? "triplet-route motion-route" : "triplet-route"
                }
              >
                {route(side)}
              </p>
              {available ? (
                <>
                  <strong>
                    {continuity && held
                      ? format("voice-fraction", {
                          held: held.held.length,
                          count: held.count,
                          percent: held.percent,
                        })
                      : format("motion-total", { count: motion?.total ?? 0 })}
                  </strong>
                  {!continuity && motion && (
                    <span>
                      {format("motion-held-count", {
                        held: motion.pairs.filter((p) => p.delta === 0).length,
                        count: motion.pairs.length,
                      })}
                    </span>
                  )}
                  {continuity && held ? (
                    <div className="triplet-breakdown">
                      <p>{format("voice-held", { notes: names(held.held) })}</p>
                      <p>
                        {format("voice-departures", {
                          notes: names(held.departures),
                        })}
                      </p>
                      <p>
                        {format("voice-arrivals", {
                          notes: names(held.arrivals),
                        })}
                      </p>
                    </div>
                  ) : (
                    <ul className="sr-only">
                      {motion?.pairs.map((pair, i) => (
                        <li key={i}>
                          {format("motion-pair", {
                            from: noteNumberToName(pair.from),
                            to: noteNumberToName(pair.to),
                            delta: signed(pair.delta),
                            count: Math.abs(pair.delta),
                            direction:
                              text[
                                pair.delta > 0
                                  ? "motion-up"
                                  : pair.delta < 0
                                    ? "motion-down"
                                    : "motion-held"
                              ],
                          })}
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              ) : (
                <p className="motion-unavailable">
                  {
                    text[
                      notes[side].length && notes[side + 1].length
                        ? "voice-unequal"
                        : "voice-missing"
                    ]
                  }
                </p>
              )}
            </div>
          )
        })}
      </div>
      {tension && (
        <p className="triplet-explanation">
          {text["voice-tension-description"]}
        </p>
      )}
      <p className="sr-only">
        {text[continuity ? "voice-continuity-description" : "motion-pairing"]}
      </p>
      {onHear !== undefined && (
        <Button
          size="sm"
          className="mt-3"
          type="button"
          disabled={!sides[0] || !onHear}
          onClick={() => {
            if (sides[0]) onHear?.()
          }}
        >
          {text["motion-hear"]}
        </Button>
      )}
    </section>
  )
}
