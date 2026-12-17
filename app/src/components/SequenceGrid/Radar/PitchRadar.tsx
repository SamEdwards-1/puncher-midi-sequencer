import {
  chordOfNotes,
  inScale,
  pitchClass,
  pitchClassName,
  ScaleJSON,
} from "@midiseq/core"
import { FC } from "react"
import { useFormat } from "../../../localize/useLocalization"
import { scaleLabel } from "../../../theory/scales"
import { Button } from "../../ui/Button"

export interface PitchRadarProps {
  notes: readonly number[]
  scale: ScaleJSON | null
  fifths: boolean
}

const INK = "var(--radar-ink, var(--midiseq-theme))"
const OUTSIDE = "var(--midiseq-record)"
const EDGE = "var(--midiseq-divider)"
const point = (position: number, radius = 112) => {
  const angle = (position * Math.PI) / 6 - Math.PI / 2
  return [150 + radius * Math.cos(angle), 150 + radius * Math.sin(angle)]
}
const classes = (notes: readonly number[]) => [
  ...new Set(notes.map(pitchClass)),
]
const names = (pitches: readonly number[]) =>
  pitches.map(pitchClassName).join(", ")

const PitchPlot: FC<PitchRadarProps & { labeled?: boolean }> = ({
  notes,
  scale,
  fifths,
  labeled = false,
}) => {
  const say = useFormat()
  const chord = chordOfNotes(notes)
  const pitches = classes(notes)
  const order = Array.from(
    { length: 12 },
    (_, index) => (index * (fifths ? 7 : 1)) % 12,
  )
  const occupied = order.filter((pitch) => pitches.includes(pitch))
  const outside =
    scale === null ? [] : pitches.filter((pitch) => !inScale(scale, pitch))
  const scaleText =
    scale === null
      ? say("radar-pitch-unconstrained")
      : say("radar-pitch-exceptions", {
          scale: scaleLabel(scale, say),
          notes: names(outside) || say("radar-pitch-none"),
        })
  const description = [
    say("radar-pitch-description", {
      order: say(fifths ? "radar-pitch-fifths" : "radar-pitch-chromatic"),
      notes: names(pitches) || say("sequencer-step-chord-none"),
    }),
    say("radar-pitch-root-of", {
      note:
        chord?.root == null
          ? say("radar-pitch-none")
          : pitchClassName(chord.root),
    }),
    scaleText,
  ].join(". ")
  const points = occupied
    .map((pitch) => point(order.indexOf(pitch)).join(" "))
    .join(" ")
  return (
    <svg
      role="img"
      aria-label={description}
      viewBox={labeled ? "0 0 300 300" : "20 20 260 260"}
      className="block h-full w-full"
      style={{ aspectRatio: "1" }}
    >
      {[112 / 3, 224 / 3, 112].map((radius) => (
        <circle
          key={radius}
          cx={150}
          cy={150}
          r={radius}
          fill="none"
          stroke={EDGE}
          strokeWidth={labeled ? 1 : 3}
        />
      ))}
      {order.map((pitch, index) => {
        const [x, y] = point(index)
        return (
          <line
            key={pitch}
            x1={150}
            y1={150}
            x2={x}
            y2={y}
            stroke={EDGE}
            strokeWidth={labeled ? 0.7 : 2}
          />
        )
      })}
      {occupied.length > 2 && (
        <polygon
          key={points}
          data-order={occupied.join(",")}
          points={points}
          fill={INK}
          fillOpacity={0.18}
          stroke={INK}
          strokeWidth={labeled ? 2.5 : 7}
          strokeLinejoin="round"
        />
      )}
      {occupied.length === 2 && (
        <polyline
          key={points}
          data-order={occupied.join(",")}
          points={points}
          fill="none"
          stroke={INK}
          strokeWidth={labeled ? 2.5 : 7}
        />
      )}
      {order.map((pitch, index) => {
        const [x, y] = point(index)
        const [tx, ty] = point(index, 136)
        const lit = pitches.includes(pitch)
        const exception = outside.includes(pitch)
        const color = exception ? OUTSIDE : INK
        return (
          <g
            key={pitch}
            data-pitch={pitch}
            data-occupied={lit}
            transform={`translate(${x} ${y})`}
          >
            <circle
              r={lit ? (labeled ? 5 : 10) : labeled ? 2 : 4}
              fill={lit ? color : EDGE}
            />
            {chord?.root === pitch && (
              <circle
                data-root
                r={labeled ? 9 : 17}
                fill="none"
                stroke={color}
                strokeWidth={labeled ? 2 : 4}
              />
            )}
            {exception && (
              <line
                data-outside-mark
                transform={labeled ? undefined : "scale(2)"}
                x1={-5}
                y1={5}
                x2={5}
                y2={-5}
                stroke="var(--midiseq-on-surface)"
                strokeWidth={2}
              />
            )}
            {labeled && (
              <text
                x={tx - x}
                y={ty - y}
                textAnchor="middle"
                dominantBaseline="central"
                fill="var(--midiseq-fg)"
                fontSize={13}
                fontWeight={lit ? 700 : 400}
              >
                {pitchClassName(pitch)}
              </text>
            )}
          </g>
        )
      })}
    </svg>
  )
}

/** Store-independent compact pitch graphic; the host owns the pad and chord name. */
export const PitchRadar: FC<PitchRadarProps> = (props) => (
  <PitchPlot {...props} />
)

export const PitchDetail: FC<
  PitchRadarProps & {
    previous: readonly number[]
    onFifths: (value: boolean) => void
  }
> = ({ notes, scale, fifths, previous, onFifths }) => {
  const say = useFormat()
  const pitches = classes(notes)
  const shared = pitches.filter((pitch) => classes(previous).includes(pitch))
  const outside =
    scale === null ? [] : pitches.filter((pitch) => !inScale(scale, pitch))
  return (
    <>
      <div className="radar-info">
        <fieldset
          className="m-0 flex min-w-0 flex-wrap gap-strip border-0 p-0"
          aria-label={say("radar-pitch-order")}
        >
          <Button
            size="pill"
            active={!fifths}
            aria-pressed={!fifths}
            onClick={() => onFifths(false)}
          >
            {say("radar-pitch-chromatic")}
          </Button>
          <Button
            size="pill"
            active={fifths}
            aria-pressed={fifths}
            onClick={() => onFifths(true)}
          >
            {say("radar-pitch-fifths")}
          </Button>
        </fieldset>
        <div className="flex flex-wrap gap-strip">
          <span>
            <span aria-hidden="true">● </span>
            {say("radar-pitch-tone")}
          </span>
          <span>
            <span aria-hidden="true">◎ </span>
            {say("radar-pitch-root")}
          </span>
          <span>
            <span aria-hidden="true">⊘ </span>
            {say("radar-pitch-outside")}
          </span>
        </div>
        <p className="sr-only">{say("radar-pitch-guide")}</p>
        <p className="m-0 border-t border-divider pt-strip">
          {say("radar-pitch-shared", {
            notes: names(shared) || say("radar-pitch-none"),
          })}
        </p>
        <p className="m-0">
          {scale === null
            ? say("radar-pitch-unconstrained")
            : say("radar-pitch-exceptions", {
                scale: scaleLabel(scale, say),
                notes: names(outside) || say("radar-pitch-none"),
              })}
        </p>
      </div>
      <div className="radar-plot">
        <PitchPlot notes={notes} scale={scale} fifths={fifths} labeled />
      </div>
    </>
  )
}
