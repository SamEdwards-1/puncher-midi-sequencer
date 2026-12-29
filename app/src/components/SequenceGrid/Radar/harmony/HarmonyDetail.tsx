import {
  chordOfNotes,
  inScale,
  pitchClass,
  pitchClassName,
} from "@midiseq/core"
import { docsPath } from "../../../../localize/localization"
import {
  useCurrentLanguage,
  useFormat,
  useLocalization,
} from "../../../../localize/useLocalization"
import { OctaveKeys } from "../../../Scale/OctaveKeys"
import type { DetailProps } from "../shared/metrics"
import { distinct, fifths, gravityCues, signed } from "./scoring"
import "./harmony.css"

const resolutions = [
  { label: "harmony-bass-cue", from: 7, to: 0 },
  { label: "harmony-leading-cue", from: 11, to: 0 },
  { label: "harmony-fourth-cue", from: 5, to: 4 },
] as const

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
  const language = useCurrentLanguage()
  const docsOrigin = import.meta.env.DEV
    ? (import.meta.env.VITE_DOCS_ORIGIN ?? "http://localhost:3001")
    : ""
  const format = useFormat()
  const scale = patch.scale
  const pcs = distinct(notes)
  const outside = scale ? pcs.filter((n) => !inScale(scale, n)) : []
  const tonic = scale?.tonic ?? 0
  const cues =
    metric.id === "gravity" && value !== null && scale
      ? gravityCues(notes, scale)
      : null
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
      <div className="radar-detail harmony-card">
        <h3 className={cues ? "gravity-title" : undefined}>
          {text[metric.label]}
          {cues && value !== null && (
            <span className="gravity-score">
              <span className="sr-only">
                {format("harmony-total", { score: value })}
              </span>
              <span aria-hidden="true" dir="ltr">
                {value}
                <small> / 3</small>
              </span>
            </span>
          )}
        </h3>
        {value === null ? (
          <p>{unavailable}</p>
        ) : cues ? (
          <>
            <div className="gravity-meter" aria-hidden="true">
              {resolutions.map(({ label }, i) => (
                <span key={label} data-active={i < value} />
              ))}
            </div>
            <h4>{text["harmony-cue-title"]}</h4>
            <ul className="harmony-cues" aria-label={text["harmony-cue-title"]}>
              {resolutions.map(({ label, from, to }, i) => (
                <li key={label} data-active={cues[i]}>
                  <span className="gravity-mark" aria-hidden="true">
                    {cues[i] && "✓"}
                  </span>
                  <span>{text[label]}</span>
                  <bdi dir="ltr">
                    {pitchClassName(tonic + from)} →{" "}
                    {pitchClassName(tonic + to)}
                  </bdi>
                  <strong dir="ltr">{cues[i] ? "+1" : "0"}</strong>
                </li>
              ))}
            </ul>
            <p className="gravity-next">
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
                      {pitchClassName(pc)}
                    </span>
                    <strong>{signed(fifths[pitchClass(pc - tonic)])}</strong>
                  </li>
                )
              })}
            </ol>
          </>
        ) : (
          <div className="chroma-step">
            <OctaveKeys
              pitches={pcs}
              declared={scale}
              mark={chordOfNotes([...notes])?.root ?? null}
              muted={false}
              label={pcs.map(pitchClassName).join(" ")}
            />
            <div>
              <strong>
                {format("harmony-count", {
                  outside: outside.length,
                  total: pcs.length,
                  score: value,
                })}
              </strong>
              <p>
                {outside.length
                  ? format("harmony-outside", {
                      notes: outside.map(pitchClassName).join(", "),
                    })
                  : text["harmony-all-in"]}
              </p>
            </div>
          </div>
        )}
      </div>
      {metric.id === "chromaticism" && (
        <a
          className="harmony-learn"
          href={docsOrigin + docsPath(language, "/docs/steps#chromaticism")}
          target="_blank"
          rel="noopener"
        >
          {text["harmony-learn"]}
        </a>
      )}
    </section>
  )
}
