import { chordOfNotes, inScale, pitchClass } from "@midiseq/core"
import {
  useFormat,
  useLocalization,
} from "../../../../localize/useLocalization"
import type { DetailProps } from "../shared/metrics"
import { distinct, fifths, gravityCues, harmonyNote, signed } from "./scoring"
import "./harmony.css"

const keyboard = [0, 2, 4, 5, 7, 9, 11, 1, 3, 6, 8, 10]
export function HarmonyDetail({
  notes,
  patch,
  metric,
  value,
  steps,
  index,
  comparingJump,
  successor,
  next,
}: DetailProps) {
  const text = useLocalization()
  const format = useFormat()
  const scale = patch.scale
  const name = (n: number) => harmonyNote(n, scale)
  const pcs = distinct(notes)
  const outside = scale ? pcs.filter((n) => !inScale(scale, n)) : []
  const tonic = scale?.tonic ?? 0
  const gridNext = (index + 1) % steps.length
  const chord = (ns: readonly number[]) =>
    chordOfNotes([...ns])?.name ?? text["sequencer-step-chord-none"]
  const unavailable = !scale
    ? text["harmony-unavailable"]
    : !notes.length
      ? text["harmony-empty"]
      : text["harmony-major-only"]
  return (
    <section
      className="motion-detail harmony-detail"
      aria-label={text[metric.label]}
    >
      {metric.id === "gravity" && value !== null && scale && (
        <div className="harmony-guide">
          <p>{format("harmony-guide", { tonic: name(tonic) })}</p>
          <p>
            {format("harmony-cues", {
              tonic: name(tonic),
              dominant: name(tonic + 7),
              leading: name(tonic + 11),
              fourth: name(tonic + 5),
              third: name(tonic + 4),
            })}
          </p>
        </div>
      )}
      <div className="radar-detail harmony-card">
        <h3>{text[metric.label]}</h3>
        {value === null ? (
          <p>{unavailable}</p>
        ) : metric.id === "gravity" && scale ? (
          <>
            <p>{text["harmony-cue-title"]}</p>
            <ul className="harmony-cues">
              {gravityCues(notes, scale).map((active, i) => (
                <li key={[7, 11, 5][i]} data-active={active}>
                  <span>
                    {format(i === 0 ? "harmony-bass-cue" : "harmony-tone-cue", {
                      note: name(tonic + [7, 11, 5][i]),
                      to: name(tonic + [0, 0, 4][i]),
                    })}
                  </span>
                  <strong>{active ? "+1" : "0"}</strong>
                </li>
              ))}
            </ul>
            <p>
              <strong>{format("harmony-total", { score: value })}</strong>
            </p>
            <p>{text["harmony-possible"]}</p>
            <p>
              {format("harmony-next", {
                step: gridNext + 1,
                chord: chord(steps[gridNext]),
              })}
            </p>
            {comparingJump && (
              <p>
                {format("harmony-jump", {
                  step: successor + 1,
                  chord: chord(next),
                })}
              </p>
            )}
          </>
        ) : metric.id === "brightness" ? (
          <>
            <p>{text["harmony-color"]}</p>
            <p>
              <strong>
                {format("harmony-mean", { score: signed(value) })}
              </strong>
            </p>
            <div className="harmony-ruler" aria-hidden="true">
              <div className="harmony-ruler-track">
                <span style={{ left: `${((value + 6) / 11) * 100}%` }}>◆</span>
              </div>
              <div className="harmony-ruler-labels">
                <span>−6</span>
                <span>0</span>
                <span>+5</span>
              </div>
            </div>
            <p className="harmony-ruler-labels">
              <span>{text["harmony-flat"]}</span>
              <span>{text["harmony-sharp"]}</span>
            </p>
            <ol className="harmony-fifths">
              {Array.from({ length: 12 }, (_, i) => {
                const pc = pitchClass(tonic + 8 + i * 7)
                return (
                  <li key={pc} data-active={pcs.includes(pc)}>
                    <span>
                      {pcs.includes(pc) ? "● " : "○ "}
                      {name(pc)}
                    </span>
                    <strong>{signed(fifths[pitchClass(pc - tonic)])}</strong>
                  </li>
                )
              })}
            </ol>
            <p>{text["harmony-tie"]}</p>
            <p>{text["harmony-estimate"]}</p>
          </>
        ) : (
          <>
            <p>
              <strong>
                {format("harmony-count", {
                  outside: outside.length,
                  total: pcs.length,
                  score: value,
                })}
              </strong>
            </p>
            <div className="harmony-keyboard" aria-hidden="true">
              {keyboard.map((pc) => (
                <div
                  key={pc}
                  style={
                    [1, 3, 6, 8, 10].includes(pc)
                      ? {
                          left: `${(([0, 2, 4, 5, 7, 9, 11].filter((n) => n < pc).length - 0.3) * 100) / 7}%`,
                        }
                      : undefined
                  }
                  data-in-scale={scale && inScale(scale, pc)}
                  data-black={[1, 3, 6, 8, 10].includes(pc)}
                  data-present={pcs.includes(pc)}
                  data-outside={outside.includes(pc)}
                >
                  <span>
                    {pcs.includes(pc) ? (outside.includes(pc) ? "×" : "●") : ""}
                  </span>
                  <span>{name(pc)}</span>
                </div>
              ))}
            </div>
            <p>
              <u>{text["harmony-in"]}</u> · {text["harmony-out"]}
            </p>
            <ul className="sr-only">
              {keyboard.map((pc) => (
                <li key={pc}>
                  {name(pc)}:{" "}
                  {scale && inScale(scale, pc)
                    ? text["harmony-in"]
                    : text["harmony-out"]}
                  ;{" "}
                  {pcs.includes(pc)
                    ? text["sequencer-step-chord"]
                    : text["harmony-absent"]}
                </li>
              ))}
            </ul>
            <p>
              {outside.length
                ? format("harmony-outside", {
                    notes: outside.map(name).join(", "),
                  })
                : text["harmony-all-in"]}
            </p>
            <p>{text["harmony-borrowed"]}</p>
          </>
        )}
      </div>
    </section>
  )
}
