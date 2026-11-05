import { SCALE_FITS, ScaleFit, ScaleJSON } from "@midiseq/core"
import { FC, ReactNode, useState } from "react"
import {
  Localized,
  useFormat,
  useLocalization,
} from "../../localize/useLocalization"
import {
  makeScale,
  SCALE_CHOICES,
  ScaleChoice,
  ScaleGuess,
  sameScale,
  scaleLabel,
  scaleNameLabel,
  TONICS,
} from "../../theory/scales"
import { Button } from "../ui/Button"
import { ComboBox, ComboOption } from "../ui/ComboBox"
import { cn } from "../ui/cn"

const NONE = ""

const TONIC_OPTIONS = TONICS.map((name, pitch) => ({
  value: pitch,
  label: name,
}))

// a scale found in the notes, as the name select offers it: tonic and all
const DETECTED = "detected:"
const detectedValue = (guess: ScaleGuess) =>
  `${DETECTED}${guess.tonic}:${guess.name}`

/** A scale found in the notes, and how well it fits them, from 0 to 1. */
export interface DetectedScale extends ScaleGuess {
  fit: number
}

/** How well a scale fits the notes, as a bar filled as far. */
const FitBar: FC<{ fit: number }> = ({ fit }) => (
  <span
    data-scale-fit={Math.round(fit * 100)}
    className="block h-1 w-9 overflow-hidden rounded-full bg-current/25"
  >
    <span
      className="block h-full bg-current"
      style={{ width: `${Math.round(fit * 100)}%` }}
    />
  </span>
)

/**
 * A scale's tonic and name, or none. The tonic can be picked before a name,
 * and is kept while there is none, so picking one after starts from it.
 * `choices` narrows the names offered; common ones come first, under a
 * heading of their own where there are others. Given `detected`, the
 * scales found in the notes head the names' list, each with its tonic and a
 * bar for how well it fits, and none comes last, set apart.
 */
export const ScaleSelects: FC<{
  scale: ScaleJSON | null
  onScale: (scale: ScaleJSON | null) => void
  choices?: readonly ScaleChoice[]
  detected?: readonly DetectedScale[]
  className?: string
  // each select as it is to be shown, such as with a gear of its own
  wrap?: (part: "tonic" | "scale", select: ReactNode) => ReactNode
  // what follows the selects in the same row, such as a button to join to them
  after?: ReactNode
}> = ({
  scale,
  onScale,
  choices = SCALE_CHOICES,
  detected,
  className,
  wrap = (_, select) => select,
  after,
}) => {
  const localized = useLocalization()
  const format = useFormat()
  const [tonic, setTonic] = useState(scale?.tonic ?? 0)
  const shownTonic = scale?.tonic ?? tonic
  const fit = scale?.fit ?? "up"
  // a scale from a file or an import that isn't offered still shows as
  // itself
  const known = choices.some((choice) => choice.name === scale?.name)
  // common names come first, under a heading of their own where there are
  // others, or the scales found in the notes over them
  const common = choices.filter((choice) => choice.common)
  const more = choices.filter((choice) => !choice.common)
  const grouped =
    (common.length > 0 && more.length > 0) || detected !== undefined
  const none = { value: NONE, label: localized["sequencer-scale-none"] }
  const names: ComboOption<string>[] = [
    ...(detected === undefined
      ? [none]
      : detected.map((guess) => ({
          value: detectedValue(guess),
          label: scaleLabel(guess, format),
          hint: <FitBar fit={guess.fit} />,
          group: localized["sequencer-scale-detected-notes"],
        }))),
    ...(scale !== null && !known
      ? [
          {
            value: scale.name,
            label:
              SCALE_CHOICES.find((choice) => choice.name === scale.name)
                ?.label ?? scale.name,
          },
        ]
      : []),
    ...(grouped ? [...common, ...more] : choices).map((choice) => ({
      value: choice.name,
      label: scaleNameLabel(choice.name, format),
      group: !grouped
        ? undefined
        : choice.common
          ? localized["sequencer-scale-common"]
          : localized["sequencer-scale-more"],
    })),
    ...(detected === undefined ? [] : [none]),
  ]

  return (
    <div className={cn("flex min-w-0 gap-group", className)}>
      {wrap(
        "tonic",
        <ComboBox
          aria-label={localized["sequencer-scale-tonic"]}
          className="w-[3.4rem] flex-none"
          value={shownTonic}
          options={TONIC_OPTIONS}
          onChange={(next) => {
            setTonic(next)
            if (scale !== null) {
              onScale({ ...scale, tonic: next })
            }
          }}
        />,
      )}
      {wrap(
        "scale",
        <ComboBox
          aria-label={localized["sequencer-scale"]}
          className="min-w-0 flex-1"
          value={scale?.name ?? NONE}
          options={names}
          onChange={(name) => {
            // one found in the notes brings its tonic with it
            const guess = detected?.find((each) => detectedValue(each) === name)
            onScale(
              guess !== undefined
                ? makeScale(guess.tonic, guess.name, fit)
                : name === NONE
                  ? null
                  : makeScale(shownTonic, name, fit),
            )
          }}
        />,
      )}
      {after}
    </div>
  )
}

/** What becomes of the notes outside the scale: up, down, or left out. */
export const FitButtons: FC<{
  scale: ScaleJSON | null
  onScale: (scale: ScaleJSON) => void
}> = ({ scale, onScale }) => (
  <div className="flex gap-1">
    {SCALE_FITS.map((fit: ScaleFit) => (
      <Button
        key={fit}
        type="button"
        size="field"
        disabled={scale === null}
        active={scale?.fit === fit}
        aria-pressed={scale?.fit === fit}
        onClick={() => scale !== null && onScale({ ...scale, fit })}
      >
        <Localized name={`sequencer-scale-fit-${fit}`} />
      </Button>
    ))}
  </div>
)

/**
 * How a move takes a note that lands outside the scale, as a dropdown for
 * a setting of its own.
 */
export const FitSelect: FC<{
  value: ScaleFit
  onChange: (fit: ScaleFit) => void
  // its name, where no label around it gives it one
  "aria-label"?: string
  className?: string
}> = ({ value, onChange, "aria-label": label, className }) => {
  const localized = useLocalization()
  return (
    <ComboBox
      aria-label={label}
      className={className}
      value={value}
      options={SCALE_FITS.map((fit) => ({
        value: fit,
        label: localized[`sequencer-scale-fit-${fit}`],
      }))}
      onChange={onChange}
    />
  )
}

/**
 * The scales that best fit the notes, as tags to pick with a click, and
 * last chromatic — no scale at all — which is always there; the one in use
 * is lit.
 */
export const ScaleGuesses: FC<{
  guesses: ScaleGuess[]
  scale: ScaleJSON | null
  onScale: (scale: ScaleJSON | null) => void
  className?: string
}> = ({ guesses, scale, onScale, className }) => {
  const format = useFormat()
  const localized = useLocalization()
  return (
    <div
      className={cn("flex min-w-0 flex-wrap gap-1", className)}
      data-scale-guesses
    >
      {guesses.map((guess) => {
        const label = scaleLabel(guess, format)
        const on = sameScale(guess, scale)
        return (
          <Button
            key={label}
            type="button"
            size="pill"
            active={on}
            aria-pressed={on}
            title={label}
            className="max-w-full"
            onClick={() => {
              const next = makeScale(
                guess.tonic,
                guess.name,
                scale?.fit ?? "up",
              )
              if (next !== null) {
                onScale(next)
              }
            }}
          >
            {/* a name never wraps (it would spill out of its pill); one
                longer than the room is cut short, its title the whole */}
            <span className="min-w-0 truncate">{label}</span>
          </Button>
        )
      })}
      <Button
        type="button"
        size="pill"
        active={scale === null}
        aria-pressed={scale === null}
        title={localized["sequencer-scale-chromatic"]}
        className="max-w-full"
        onClick={() => onScale(null)}
      >
        <span className="min-w-0 truncate">
          <Localized name="sequencer-scale-chromatic" />
        </span>
      </Button>
    </div>
  )
}
