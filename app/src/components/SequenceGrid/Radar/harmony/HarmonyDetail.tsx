import {
  chordOfNotes,
  inScale,
  pitchClass,
  type ScaleJSON,
} from "@midiseq/core"
import { docsPath } from "../../../../localize/localization"
import {
  useCurrentLanguage,
  useFormat,
  useLocalization,
} from "../../../../localize/useLocalization"
import { OctaveKeys } from "../../../Scale/OctaveKeys"
import type { DetailProps } from "../shared/metrics"
import {
  chromaticismScore,
  distinct,
  fifths,
  gravityCues,
  harmonyNote,
  signed,
} from "./scoring"
import "./harmony.css"

const resolutions = [
  { label: "harmony-bass-cue", from: 7, to: 0 },
  { label: "harmony-leading-cue", from: 11, to: 0 },
  { label: "harmony-fourth-cue", from: 5, to: 4 },
] as const

function ChromaticExample({ scale }: { scale: ScaleJSON }) {
  const format = useFormat()
  // Prefer the tonic triad. For other scales, keep two tones and move one
  // across the nearest scale boundary without changing the user's chord.
  const tones = [...new Set([4, 3, 0, 7, ...scale.steps])]
    .map((offset) => scale.tonic + offset)
    .filter((note) => inScale(scale, note))
  if (tones.length < 3) return null
  const from = tones.find(
    (n) => !inScale(scale, n - 1) || !inScale(scale, n + 1),
  )
  if (from === undefined) return null
  const to = inScale(scale, from - 1) ? from + 1 : from - 1
  const held = [...new Set([scale.tonic, scale.tonic + 7, ...tones])]
    .filter((n) => n !== from && inScale(scale, n))
    .slice(0, 2)
  const name = (n: number) => harmonyNote(n, scale)
  return (
    <figure className="chroma-example">
      <figcaption>
        {format("harmony-chromaticism-example", {
          from: name(from),
          to: name(to),
        })}
      </figcaption>
      <div className="chroma-comparison" dir="ltr">
        {[from, to].map((voice) => {
          const chord = [...held, voice].sort((a, b) => a - b)
          const pitches = chord.map(pitchClass)
          const label = pitches.map(name).join(" ")
          return (
            <div key={voice}>
              <OctaveKeys
                pitches={pitches}
                declared={scale}
                mark={null}
                muted={false}
                label={label}
              />
              <div>
                <span>{label}</span>
                <strong>{chromaticismScore(chord, scale)}%</strong>
              </div>
            </div>
          )
        })}
      </div>
    </figure>
  )
}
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
  const name = (n: number) => harmonyNote(n, scale)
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
      {metric.id === "chromaticism" && (
        <div className="harmony-guide">
          <p>{text["harmony-chromaticism-guide"]}</p>
          <p>{text["harmony-chromaticism-wheel"]}</p>
          {scale && <ChromaticExample scale={scale} />}
        </div>
      )}
      {metric.id === "brightness" && (
        <div className="harmony-guide">
          <p>
            {text["harmony-wheel-order"]} {text["harmony-brightness-wheel"]}
          </p>
        </div>
      )}
      {cues && (
        <div className="harmony-guide">
          <p>
            {format("harmony-guide", { tonic: name(tonic) })}{" "}
            {text["harmony-wheel-order"]}
          </p>
          <p>{text["harmony-cues"]}</p>
        </div>
      )}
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
                    {name(tonic + from)} → {name(tonic + to)}
                  </bdi>
                  <strong dir="ltr">{cues[i] ? "+1" : "0"}</strong>
                </li>
              ))}
            </ul>
            <p>{text["harmony-moves"]}</p>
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
          <div className="chroma-step">
            <OctaveKeys
              pitches={pcs}
              declared={scale}
              mark={chordOfNotes([...notes])?.root ?? null}
              muted={false}
              label={pcs.map(name).join(" ")}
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
                      notes: outside.map(name).join(", "),
                    })
                  : text["harmony-all-in"]}
              </p>
            </div>
          </div>
        )}
        {metric.id === "chromaticism" && value !== null && (
          <p>{text["harmony-borrowed"]}</p>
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
