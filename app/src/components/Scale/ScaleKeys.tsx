import { inScale, ScaleJSON } from "@midiseq/core"
import { FC } from "react"
import { useFormat } from "../../localize/useLocalization"
import { scaleLabel, TONICS } from "../../theory/scales"
import { cn } from "../ui/cn"

// a keyboard on its side, as beside a piano roll: the notes rise up it and
// the black keys reach in from the left
const WHITE_SIZE = 11
const WHITE_LENGTH = 44
// how wide the keyboard is, for laying out around it
export const SCALE_KEYS_WIDTH = WHITE_LENGTH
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
const IN_FILL = "var(--midiseq-theme)"
const OUTSIDE_FILL = "var(--midiseq-record)"

/**
 * An octave of the keyboard, C at the bottom to B at the top, with the keys
 * in the scale lit and its tonic marked with a dot. With `label`, the scale
 * is one without a tonic, named by it, and no key is marked. With
 * `declared`, the keys lit that it leaves out are lit in the error colour.
 * With no scale, the whole keyboard is greyed, none lit, and `label` names it,
 * so what sits beside it doesn't move when a scale comes or goes.
 */
export const ScaleKeys: FC<{
  scale: ScaleJSON | null
  label?: string
  declared?: ScaleJSON | null
}> = ({ scale, label, declared = null }) => {
  const lit = (pitch: number) => scale !== null && inScale(scale, pitch)
  const outside = (pitch: number) =>
    lit(pitch) && declared !== null && !inScale(declared, pitch)
  const names = TONICS.filter((_, pitch) => lit(pitch)).join(" ")
  const outsideNames = TONICS.filter((_, pitch) => outside(pitch)).join(" ")
  const format = useFormat()
  const name = label ?? (scale === null ? "" : scaleLabel(scale, format))
  const keys = names === "" ? name : `${name}: ${names}`

  // `y` is the key's top edge
  const key = (pitch: number, y: number, black: boolean) => {
    const size = black ? BLACK_SIZE : WHITE_SIZE
    const length = black ? BLACK_LENGTH : WHITE_LENGTH
    return (
      <g
        key={pitch}
        data-pitch={pitch}
        data-in-scale={lit(pitch)}
        data-outside={outside(pitch) || undefined}
      >
        <rect
          x={0.5}
          y={y + 0.5}
          width={length - 1}
          height={size - 1}
          rx={1.5}
          fill={
            outside(pitch)
              ? OUTSIDE_FILL
              : lit(pitch)
                ? IN_FILL
                : black
                  ? BLACK_FILL
                  : WHITE_FILL
          }
          stroke="var(--midiseq-piano-edge)"
        />
        {/* a key lit outside the scale is struck across too, so it isn't
            told from the rest by its colour alone (1.4.1) */}
        {outside(pitch) && (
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
        {label === undefined && pitch === scale?.tonic && (
          <circle
            data-tonic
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
      data-scale-keys
      data-muted={scale === null || undefined}
      role="img"
      aria-label={
        outsideNames === ""
          ? keys
          : format("sequencer-scale-keys-outside", {
              keys,
              outside: outsideNames,
            })
      }
      width={WHITE_LENGTH}
      height={HEIGHT}
      className={cn(
        "block flex-none select-none",
        scale === null && "opacity-40",
      )}
    >
      {WHITES.map((pitch, index) => key(pitch, whiteY(index), false))}
      {/* over the whites, straddling the line between two */}
      {BLACKS.map(({ pitch, after }) =>
        key(pitch, whiteY(after) - BLACK_SIZE / 2, true),
      )}
    </svg>
  )
}
