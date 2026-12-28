/** biome-ignore-all lint/suspicious/noArrayIndexKey: MIDI pitches and absolute grid steps are stable diagram identities. */
import { chordOfNotes, noteNumberToName } from "@midiseq/core"
import {
  useFormat,
  useLocalization,
} from "../../../../localize/useLocalization"
import { pitchColor } from "../shared/MiniRoll"
import type { DetailProps, Notes } from "../shared/metrics"
import { spreadOf, topOf } from "./candidates"
import "./voicing.css"

const step = (index: number) => String(index + 1).padStart(2, "0")
const name = (notes: Notes) => {
  const top = topOf(notes)
  return top === null ? "—" : noteNumberToName(top)
}

function PitchRuler({ notes }: { notes: Notes }) {
  const pitches = [...notes].sort((a, b) => a - b)
  const low = pitches[0]
  const span = spreadOf(pitches) ?? 0
  const x = (n: number) => (span ? 28 + ((n - low) * 304) / span : 180)
  const rows: number[] = []
  const labels = pitches.map((pitch) => {
    const position = x(pitch)
    let row = rows.findIndex((end) => position - end >= 38)
    if (row < 0) row = rows.length
    rows[row] = position
    return { pitch, position, row }
  })
  return (
    <svg
      className="voicing-diagram"
      viewBox={`0 0 360 ${70 + rows.length * 22}`}
      aria-hidden="true"
    >
      <line
        x1={x(low)}
        x2={x(low + span)}
        y1="24"
        y2="24"
        className="voicing-axis"
      />
      {[...new Set([low, low + span])].map((n) => (
        <path key={n} d={`M${x(n)} 17v14`} className="voicing-axis" />
      ))}
      {Array.from({ length: span + 1 }, (_, i) => (
        <line
          key={low + i}
          x1={x(low + i)}
          x2={x(low + i)}
          y1="40"
          y2={i % 12 ? 46 : 52}
          className="voicing-tick"
        />
      ))}
      {labels.map(({ pitch, position, row }) => (
        <g key={pitch}>
          <line
            x1={position}
            x2={position}
            y1="46"
            y2={59 + row * 22}
            className="voicing-tick"
          />
          <circle
            cx={position}
            cy="44"
            r="4"
            fill={pitchColor(pitch)}
            stroke="var(--midiseq-fg)"
          />
          <text x={position} y={75 + row * 22} textAnchor="middle">
            {noteNumberToName(pitch)}
          </text>
        </g>
      ))}
    </svg>
  )
}

function Melody({ steps, index, range }: DetailProps) {
  const format = useFormat()
  const visible = steps.slice(range.start, range.end + 1)
  const x = (offset: number) =>
    visible.length === 1 ? 190 : 38 + (292 * offset) / (visible.length - 1)
  // Absolute MIDI bounds keep the contour scale fixed throughout every draft.
  const y = (pitch: number) => 150 - (pitch * 128) / 127
  return (
    <>
      <svg
        className="voicing-diagram voicing-melody"
        viewBox="0 0 360 182"
        aria-hidden="true"
      >
        {[24, 48, 72, 96, 120].map((n) => (
          <g key={n}>
            <line
              x1="35"
              x2="334"
              y1={y(n)}
              y2={y(n)}
              className="voicing-tick"
            />
            <text
              x="29"
              y={y(n) + 3}
              textAnchor="end"
              className="voicing-axis-label"
            >
              {noteNumberToName(n)}
            </text>
          </g>
        ))}
        {visible.map((notes, i) => {
          const pitch = topOf(notes)
          const prior = i ? topOf(visible[i - 1]) : null
          const active = i + range.start === index
          return (
            <g
              key={i + range.start}
              data-melody-step={i + range.start + 1}
              data-melody-pitch={pitch ?? "gap"}
            >
              {pitch !== null && prior !== null && (
                <line
                  x1={x(i - 1)}
                  y1={y(prior)}
                  x2={x(i)}
                  y2={y(pitch)}
                  className="voicing-axis"
                />
              )}
              {pitch === null ? (
                <path
                  d={`M${x(i) - 3} 146l6 6m-6 0l6-6`}
                  className="voicing-axis"
                />
              ) : (
                <>
                  {active && (
                    <line
                      x1={x(i)}
                      x2={x(i)}
                      y1="16"
                      y2="154"
                      className="voicing-selected-guide"
                    />
                  )}
                  <circle
                    cx={x(i)}
                    cy={y(pitch)}
                    r={active ? 5 : 3}
                    fill={
                      active ? "var(--midiseq-background)" : pitchColor(pitch)
                    }
                    stroke="var(--midiseq-fg)"
                    strokeWidth={active ? 2 : 1}
                  />
                  {(active || visible.length <= 8) && (
                    <text
                      x={x(i)}
                      y={y(pitch) - (i % 2 ? 16 : 7)}
                      textAnchor="middle"
                    >
                      {noteNumberToName(pitch)}
                    </text>
                  )}
                </>
              )}
              <text
                x={x(i)}
                y="174"
                textAnchor="middle"
                fontWeight={active ? 800 : 400}
              >
                {step(i + range.start)}
              </text>
            </g>
          )
        })}
      </svg>
      <ul className="sr-only">
        {visible.map((notes, offset) => (
          <li key={offset + range.start}>
            {format("voicing-step-pitch", {
              step: step(offset + range.start),
              note: name(notes),
            })}
          </li>
        ))}
      </ul>
    </>
  )
}

export function VoicingDetail(props: DetailProps) {
  const { notes, steps, index, metric, comparingJump, next, successor } = props
  const text = useLocalization()
  const format = useFormat()
  const spread = spreadOf(notes)
  const top = metric.id === "top-line"
  const previous = (index + steps.length - 1) % steps.length
  const regular = (index + 1) % steps.length
  return (
    <section
      className="radar-detail motion-detail voicing-detail"
      aria-label={text[metric.label]}
    >
      <p className="motion-route">
        {format("voicing-selected", {
          step: step(index),
          chord: chordOfNotes(notes)?.name ?? "—",
        })}
      </p>
      <p className="motion-summary">
        <strong>{text[metric.label]}</strong>
        <strong>
          {top
            ? name(notes)
            : spread === null
              ? "—"
              : format("voicing-semitones", { count: spread })}
        </strong>
      </p>
      {top ? (
        <>
          <Melody {...props} />
          <dl className="voicing-neighbors" dir="ltr">
            <div>
              <dt>{format("voicing-previous", { step: step(previous) })}</dt>
              <dd>{name(steps[previous])}</dd>
            </div>
            <div className="voicing-current">
              <dt>{format("voicing-current", { step: step(index) })}</dt>
              <dd>{name(notes)}</dd>
            </div>
            <div>
              <dt>{format("voicing-next", { step: step(regular) })}</dt>
              <dd>{name(steps[regular])}</dd>
            </div>
          </dl>
          {comparingJump && (
            <p className="voicing-jump">
              {format("voicing-jump", {
                step: step(successor),
                note: name(next),
              })}
            </p>
          )}
          <p>{text["voicing-contour"]}</p>
        </>
      ) : spread === null ? null : (
        <>
          <PitchRuler notes={notes} />
          <p dir="ltr" className="voicing-note-list">
            {[...notes]
              .sort((a, b) => a - b)
              .map(noteNumberToName)
              .join(" · ")}
          </p>
          <p>
            {format("voicing-interval", {
              low: noteNumberToName(Math.min(...notes)),
              high: noteNumberToName(Math.max(...notes)),
              octaves: Math.floor(spread / 12),
              semitones: spread % 12,
            })}
          </p>
        </>
      )}
      {spread === null && <p>{text["voicing-gap"]}</p>}
    </section>
  )
}
