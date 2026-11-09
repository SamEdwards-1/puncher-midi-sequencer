// The one drawing of an octave of keyboard, shared by the key diagram
// (ScaleKeys: a scale's keys) and the step editor's chord diagram (ChordKeys:
// a step's notes, #521). Both diagrams use the same key fills and scale markings.

import { inScale, pitchClassName, ScaleJSON } from "@midiseq/core"
import { FC, SVGAttributes } from "react"
import { useFormat } from "../../localize/useLocalization"
import { cn } from "../ui/cn"

// a keyboard on its side, as beside a piano roll: the notes rise up it and
// the black keys reach in from the left
const WHITE_SIZE = 11
export const OCTAVE_KEYS_WIDTH = 44
const BLACK_SIZE = 7
const BLACK_LENGTH = 27

// each white key's pitch class, bottom to top
const WHITES = [0, 2, 4, 5, 7, 9, 11]
// each black key's pitch class, with the white key just below it
const BLACKS = [
  { pitch: 1, after: 0 },
  { pitch: 3, after: 1 },
  { pitch: 6, after: 3 },
  { pitch: 8, after: 4 },
  { pitch: 10, after: 5 },
]

const HEIGHT = WHITES.length * WHITE_SIZE

const WHITE_FILL = "var(--midiseq-piano-white)"
const BLACK_FILL = "color-mix(in srgb, var(--midiseq-piano-white) 55%, black)"
const LIT_FILL = "var(--midiseq-theme)"
const OUTSIDE_FILL = "var(--midiseq-record)"

/**
 * An octave of the keyboard, C at the bottom to B at the top. The given
 * pitches are lit; those outside the declared scale use the error colour and
 * a diagonal strike, and `mark`'s key is dotted. `muted` greys the keyboard,
 * kept in place so what sits beside it doesn't move. `label` is its
 * accessible name; other attributes go on the svg.
 */
export const OctaveKeys: FC<
  {
    pitches: readonly number[]
    declared: ScaleJSON | null
    mark: number | null
    muted: boolean
    label: string
  } & Omit<SVGAttributes<SVGSVGElement>, "role">
> = ({ pitches, declared, mark, muted, label, className, ...props }) => {
  const format = useFormat()
  const outside =
    declared === null
      ? []
      : pitches.filter((pitch) => !inScale(declared, pitch))
  // `y` is the key's top edge
  const key = (pitch: number, y: number, black: boolean) => {
    const size = black ? BLACK_SIZE : WHITE_SIZE
    const length = black ? BLACK_LENGTH : OCTAVE_KEYS_WIDTH
    const isOutside = outside.includes(pitch)
    const isLit = pitches.includes(pitch)
    const naturalFill = black ? BLACK_FILL : WHITE_FILL
    const fill = isOutside ? OUTSIDE_FILL : isLit ? LIT_FILL : naturalFill
    return (
      <g
        key={pitch}
        data-pitch={pitch}
        data-lit={isLit}
        data-outside={isOutside || undefined}
      >
        <rect
          x={0.5}
          y={y + 0.5}
          width={length - 1}
          height={size - 1}
          rx={1.5}
          fill={fill}
          stroke="var(--midiseq-piano-edge)"
        />
        {/* a key lit outside is struck across too, so it isn't told from
            the rest by its colour alone (1.4.1) */}
        {isOutside && (
          <line
            data-outside-mark
            x1={length - size}
            y1={y + size - 1.5}
            x2={length - 1.5}
            y2={y + 1.5}
            stroke="var(--midiseq-on-surface)"
            strokeWidth={1.5}
            strokeLinecap="round"
          />
        )}
        {pitch === mark && (
          <circle
            data-mark
            cx={length - 5}
            cy={y + size / 2}
            r={2}
            fill="var(--midiseq-on-surface)"
          />
        )}
      </g>
    )
  }

  // the top edge of the white key `index` up from C
  const whiteY = (index: number) => HEIGHT - (index + 1) * WHITE_SIZE

  return (
    <svg
      data-muted={muted || undefined}
      role="img"
      aria-label={
        outside.length
          ? format("sequencer-scale-keys-outside", {
              keys: label,
              outside: outside.map(pitchClassName).join(" "),
            })
          : label
      }
      width={OCTAVE_KEYS_WIDTH}
      height={HEIGHT}
      className={cn(
        "block flex-none select-none",
        muted && "opacity-40",
        className,
      )}
      {...props}
    >
      {WHITES.map((pitch, index) => key(pitch, whiteY(index), false))}
      {/* over the whites, straddling the line between two */}
      {BLACKS.map(({ pitch, after }) =>
        key(pitch, whiteY(after) - BLACK_SIZE / 2, true),
      )}
    </svg>
  )
}
