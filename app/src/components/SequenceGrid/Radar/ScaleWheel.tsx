import { pitchClassName, ScaleJSON } from "@midiseq/core"
import { useMemo, useState } from "react"
import { usePatchEditor } from "../../../actions/patch"
import { useFormat, useLocalization } from "../../../localize/useLocalization"
import {
  makeScale,
  sameScale,
  scaleLabel,
  TONICS,
} from "../../../theory/scales"
import { ScaleSelects } from "../../Scale/ScalePicker"
import { Choices } from "../../Strip/Strip"
import { Button } from "../../ui/Button"
import { pitchSet, scaleNeighbors, scalePitches } from "./scaleNeighbors"

type Source = "scale" | "step" | "sequence"
type Props = {
  scale: ScaleJSON | null
  steps: readonly (readonly number[])[]
  selected: number
  busy: boolean
  fifths: boolean
  onFifths: (value: boolean) => void
}
const names = (pitches: number[]) =>
  pitches.map(pitchClassName).join(" ") || "—"
const polar = (i: number, r: number) => {
  const angle = (i * Math.PI) / 6 - Math.PI / 2
  return { x: 200 + r * Math.cos(angle), y: 200 + r * Math.sin(angle) }
}

export function ScaleWheel({
  scale,
  steps,
  selected,
  busy,
  fifths,
  onFifths,
}: Props) {
  const text = useLocalization()
  const format = useFormat()
  const { editScale } = usePatchEditor()
  const [mode, setMode] = useState<Source>("scale")
  const [outer, setOuter] = useState(scale)
  const source = useMemo(
    () =>
      mode === "scale"
        ? scalePitches(outer)
        : pitchSet(mode === "step" ? steps[selected] : steps.flat()),
    [mode, outer, steps, selected],
  )
  const nearest = useMemo(
    () => scaleNeighbors(source, outer, mode !== "scale"),
    [source, outer, mode],
  )
  const [choice, setChoice] = useState<ScaleJSON | null | undefined>(undefined)
  const inner = choice === undefined ? (nearest[0]?.scale ?? scale) : choice
  const target = scalePitches(inner)
  const common = source.filter((n) => target.includes(n))
  const lost = source.filter((n) => !target.includes(n))
  const added = target.filter((n) => !source.includes(n))
  const shown = inner
    ? scaleLabel(inner, format)
    : text["sequencer-scale-chromatic"]
  const order = TONICS.map((_, i) => (i * (fifths ? 7 : 1)) % 12)
  const ring = (
    pitches: number[],
    radius: number,
    ink: string,
    solid: boolean,
  ) => {
    const points = order.flatMap((note, i) =>
      pitches.includes(note) ? [polar(i, radius)] : [],
    )
    return (
      <g stroke={ink} strokeWidth="2" fill="none">
        {points.length > 1 && (
          <polygon
            points={points.map((p) => `${p.x},${p.y}`).join(" ")}
            strokeDasharray={solid ? undefined : "5 4"}
          />
        )}
        {points.map((p) => (
          <circle
            key={p.x + "-" + p.y}
            cx={p.x}
            cy={p.y}
            r="5"
            fill={solid ? ink : "var(--midiseq-background)"}
          />
        ))}
      </g>
    )
  }
  const apply = () =>
    editScale(
      inner
        ? { ...inner, steps: [...inner.steps], fit: scale?.fit ?? "up" }
        : null,
    )
  return (
    <div className="radar-layout wheel-layout">
      <div className="flex min-w-0 flex-col items-center gap-2">
        <Choices
          label={text["radar-pitch-order"]}
          value={fifths ? "fifths" : "chromatic"}
          options={[
            { value: "chromatic", text: text["radar-pitch-chromatic"] },
            { value: "fifths", text: text["radar-pitch-fifths"] },
          ]}
          onPick={(v) => onFifths(v === "fifths")}
        />
        <div className="scale-wheel" dir="ltr">
          <svg
            viewBox="0 0 400 400"
            className="block w-full"
            aria-hidden="true"
          >
            {[105, 146].map((r) => (
              <circle
                key={r}
                cx="200"
                cy="200"
                r={r}
                stroke="currentColor"
                opacity=".2"
                fill="none"
              />
            ))}
            {order.map((pitch, i) => {
              const a = polar(i, 105),
                b = polar(i, 146)
              return (
                <line
                  key={pitch}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke="currentColor"
                  strokeWidth={common.includes(pitch) ? 3 : 1}
                  opacity={common.includes(pitch) ? 0.8 : 0.16}
                />
              )
            })}
            {ring(source, 146, "var(--midiseq-fg)", false)}
            {ring(target, 105, "var(--radar-ink)", true)}
          </svg>
          <div className="wheel-center text-center text-small">
            <strong className="block font-mono text-2xl">
              {common.length}
            </strong>
            {text["wheel-shared"]}
          </div>
          {order.map((note, i) => {
            const point = polar(i, 181)
            const label = text["sequencer-scale-tonic"] + " " + TONICS[note]
            return (
              <Button
                key={note}
                size="sm"
                className="absolute w-9 justify-center"
                aria-label={label}
                title={label}
                active={inner?.tonic === note}
                aria-pressed={inner?.tonic === note}
                style={{ left: point.x / 4 + "%", top: point.y / 4 + "%" }}
                onClick={() =>
                  setChoice(
                    inner
                      ? { ...inner, tonic: note }
                      : makeScale(note, "major"),
                  )
                }
              >
                {TONICS[note]}
              </Button>
            )
          })}
        </div>
        <p className="m-0 text-center text-small text-fg-secondary">
          {text["wheel-hint"]}
        </p>
      </div>
      <div className="radar-detail grid min-w-0 gap-3 text-small">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <span className="text-fg-secondary">{text["wheel-outer"]}</span>
          <Choices<Source>
            label={text["wheel-outer"]}
            value={mode}
            onPick={(v) => {
              setMode(v)
              setChoice(undefined)
            }}
            options={[
              { value: "scale", text: text["sequencer-scale"] },
              {
                value: "step",
                text: format("sequencer-step-number", {
                  step: String(selected + 1).padStart(2, "0"),
                }),
              },
              { value: "sequence", text: text["sequencer-sequence"] },
            ]}
          />
        </div>
        {mode === "scale" && (
          <ScaleSelects
            scale={outer}
            onScale={(v) => {
              setOuter(v)
              setChoice(undefined)
            }}
          />
        )}
        <span className="font-mono" dir="ltr" data-testid="wheel-source">
          {names(source)}
        </span>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-fg-secondary">{text["wheel-inner"]}</span>
          <strong dir="auto">{shown}</strong>
        </div>
        <ScaleSelects scale={inner} onScale={setChoice} />
        <div aria-live="polite" className="flex flex-col gap-1">
          <div className="flex flex-wrap justify-between gap-2">
            <span>
              {text["wheel-shared"]} · {common.length}
            </span>
            <strong dir="ltr" className="font-mono">
              {names(common)}
            </strong>
          </div>
          <div
            className="flex flex-wrap justify-between gap-2 font-mono"
            dir="ltr"
          >
            {lost.length > 0 && <span>− {names(lost)}</span>}
            {added.length > 0 && <span>+ {names(added)}</span>}
          </div>
        </div>
        {nearest.length > 0 && (
          <div>
            <p className="text-fg-secondary">{text["wheel-nearby"]}</p>
            <div className="wheel-nearby mt-1 grid gap-1">
              {nearest.map((item) => {
                const active = sameScale(inner, item.scale)
                return (
                  <Button
                    key={item.key}
                    size="sm"
                    className="justify-between"
                    title={scaleLabel(item.scale, format)}
                    active={active}
                    aria-pressed={active}
                    onClick={() => setChoice(item.scale)}
                  >
                    <span className="truncate">
                      {scaleLabel(item.scale, format)}
                    </span>
                    <span className="font-mono">{item.shared}</span>
                  </Button>
                )
              })}
            </div>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>
            {text["sequencer-sequence"]} ·{" "}
            {scale
              ? scaleLabel(scale, format)
              : text["sequencer-scale-chromatic"]}
          </span>
          <Button
            primary
            size="sm"
            disabled={
              busy ||
              (sameScale(inner, scale) &&
                names(target) === names(scalePitches(scale)))
            }
            onClick={apply}
          >
            {text["wheel-apply"]}
          </Button>
        </div>
      </div>
    </div>
  )
}
