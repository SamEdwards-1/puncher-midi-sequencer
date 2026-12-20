import { ChordImportPlan, chordNumeral, noteNumberToName } from "@midiseq/core"
import { CSSProperties, FC, useEffect, useRef } from "react"
import { Localized, useFormat } from "../../localize/useLocalization"

// The engine voices each chord from low to high. Connect the same register
// across steps, independent of the patch's MIDI voice routing.
const toneColors = [1, 2, 3, 0]

export const ProgressionScore: FC<{
  plan: ChordImportPlan
  tokens: string[]
  label: (index: number) => string
  sounding: number | null
  selected: number | null
  off?: string
  onChoose?: (index: number) => void
}> = ({ plan, tokens, label, sounding, selected, off, onChoose }) => {
  const Cell = onChoose ? "button" : "span"
  const format = useFormat()
  const viewport = useRef<HTMLDivElement>(null)
  const reveal = sounding ?? selected
  useEffect(() => {
    const box = viewport.current
    const card = reveal === null ? null : box?.querySelectorAll("li")[reveal]
    if (!box || !card) return
    const bounds = box.getBoundingClientRect()
    const item = card.getBoundingClientRect()
    if (item.right > bounds.right) box.scrollLeft += item.right - bounds.right
    else if (item.left < bounds.left) box.scrollLeft -= bounds.left - item.left
  }, [reveal])
  const pitches = [...new Set(plan.steps.flatMap((step) => step.notes))].sort(
    (a, b) => b - a,
  )
  const y = (pitch: number) =>
    `${(100 * (pitches.indexOf(pitch) + 1)) / (pitches.length + 1)}%`
  const x = (index: number) => `${(100 * (index + 0.5)) / plan.steps.length}%`
  return (
    <div ref={viewport} className="score-scroll" dir="ltr">
      <div
        className="score-sheet"
        style={{ "--chords": plan.steps.length } as CSSProperties}
      >
        <ol data-chord-strip className="progression-score">
          {plan.steps.map(({ step, name, notes }, index) => (
            <li key={step}>
              <Cell
                role={onChoose ? undefined : "img"}
                type={onChoose ? "button" : undefined}
                aria-label={label(index)}
                aria-current={sounding === index ? "true" : undefined}
                aria-pressed={
                  selected === null ? undefined : selected === index
                }
                disabled={!!off && selected === null}
                title={off ?? notes.map(noteNumberToName).join(" · ")}
                onClick={onChoose && (() => onChoose(index))}
              >
                <span className="score-meta">
                  {format("sequencer-step-number", { step: step + 1 })}
                </span>
                <strong data-chord-name>{name}</strong>
                <span className="score-degree">
                  {chordNumeral(tokens[index])}
                </span>
              </Cell>
            </li>
          ))}
        </ol>
        <h4 className="progression-label">
          <Localized name="sequencer-chord-builder-motion" />
        </h4>
        <svg
          className="score-paths"
          role="img"
          aria-label={plan.steps
            .map(
              (step) =>
                `${step.name}: ${step.notes.map(noteNumberToName).join(", ")}`,
            )
            .join("; ")}
        >
          {pitches.map((pitch) => (
            <line
              key={pitch}
              x1="0"
              x2="100%"
              y1={y(pitch)}
              y2={y(pitch)}
              stroke="var(--midiseq-editor-grid-secondary)"
            />
          ))}
          {plan.steps.map(({ step, notes }, index) => (
            <g key={step}>
              {notes.map((note, rank) => {
                const color = `var(--midiseq-voice-${toneColors[rank]})`
                const next = plan.steps[index + 1]?.notes[rank]
                return (
                  <g key={note}>
                    {next !== undefined && (
                      <line
                        x1={x(index)}
                        x2={x(index + 1)}
                        y1={y(note)}
                        y2={y(next)}
                        stroke={color}
                        strokeWidth="1.6"
                      />
                    )}
                    <svg
                      aria-hidden="true"
                      x={x(index)}
                      y={y(note)}
                      width="1"
                      height="1"
                      overflow="visible"
                    >
                      <rect
                        x="-19"
                        y="-7"
                        width="38"
                        height="14"
                        rx="3"
                        fill="var(--midiseq-background)"
                        stroke={color}
                      />
                      <text
                        x="0"
                        y="0"
                        dy="0.34em"
                        textAnchor="middle"
                        fontSize="11"
                        fill="var(--midiseq-fg)"
                      >
                        {noteNumberToName(note)}
                      </text>
                    </svg>
                  </g>
                )
              })}
            </g>
          ))}
        </svg>
      </div>
    </div>
  )
}
