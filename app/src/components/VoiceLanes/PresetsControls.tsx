import {
  MAX_PATTERN_LENGTH,
  ModulationTarget,
  PatternTransform,
  RhythmSetting,
  rhythmPreset,
  VoiceIndex,
} from "@midiseq/core"
import { FC, useRef } from "react"
import { usePatchEditor } from "../../actions/patch"
import { usePatchSelector } from "../../hooks/usePatch"
import { useFormat, useLocalization } from "../../localize/useLocalization"
import { useShownModulation } from "../Modulation/ModulatedField"
import { StripControl } from "../Strip/Strip"
import { Button, ButtonGroup } from "../ui/Button"
import { cn } from "../ui/cn"
import { Stepper } from "../ui/Stepper"
import { PatternReading, presetName, readPattern } from "./presets"

// the transforms in the Edit bar, and the two that set every dot after them
const EDITS: readonly PatternTransform[] = [
  "reverse",
  "invert",
  "mirror",
  "double",
  "halve",
  "random",
]
const SWITCHES: readonly PatternTransform[] = ["clear", "fill"]

// a stepper of the panel's, as wide as the strip's Pattern
const STEPPER = "grid w-[5.5rem] min-w-0"

type EuclidChange = { hits?: number; length?: number; rotate?: number }

/**
 * What a voice's dots are (readPattern), and how the Euclidean steppers
 * redraw them: as E(hits, length) turned, each change one undo, a held
 * stepper's run one too, the turn they last drew kept to count on from.
 */
export const useEuclid = (voiceIndex: VoiceIndex) => {
  const voice = usePatchSelector(
    (patch) => patch.voices[voiceIndex],
    [voiceIndex],
  )
  const editor = usePatchEditor()
  const turned = useRef<number | undefined>(undefined)
  const reading = readPattern(voice, turned.current)
  const redraw = (change: keyof EuclidChange, next: EuclidChange) => {
    const size = next.length ?? reading.length
    const turn = Math.min(next.rotate ?? reading.rotate, Math.max(0, size - 1))
    turned.current = turn
    editor.setEuclidean(
      voiceIndex,
      Math.min(next.hits ?? reading.hits, size),
      size,
      turn,
      `euclid-${change}-${voiceIndex}`,
    )
  }
  return { reading, redraw }
}

// each stepper's setting, which its gear lets a CC drive (#257)
const EUCLID_SETTINGS: Record<keyof EuclidChange, RhythmSetting> = {
  hits: "euclidHits",
  length: "euclidLength",
  rotate: "euclidRotate",
}

/**
 * The voice's Preset as its field and list show it: the rhythm its dots are,
 * or Custom — or, while a playing step's envelope drives it, as a select
 * shows its step's value, the preset the step has it at, or As drawn where
 * the step plays the voice's own dots (whose preset, if any, stays checked).
 * `control` goes on what the preset is chosen in, which shows the voice's
 * own value again while it is pointed at, pressed or focused.
 */
export const useShownPreset = (
  voiceIndex: VoiceIndex,
  reading: PatternReading,
) => {
  const localized = useLocalization()
  const target = {
    kind: "voice",
    voice: voiceIndex,
    setting: "preset",
  } as const satisfies ModulationTarget
  const { showing, control } = useShownModulation(target)
  const own = {
    selected: reading.preset?.id,
    name: reading.preset
      ? presetName(localized, reading.preset)
      : localized["sequencer-preset-custom"],
  }
  if (showing === undefined) {
    return { target, control, live: false, ...own }
  }
  const preset =
    typeof showing.value === "string" ? rhythmPreset(showing.value) : undefined
  return {
    target,
    control,
    live: true,
    selected: preset?.id ?? own.selected,
    name: preset
      ? presetName(localized, preset)
      : localized["sequencer-preset-as-drawn"],
  }
}

/**
 * Hits, Length and Rotate: under their names in the panel, or rows of a
 * phone's `sheet`, their buttons 44 px there. Each has the gear that lets a
 * CC drive it, as the strip's controls do, and shows the value a playing
 * step's envelope has it at (see rhythmModulation.ts for how a step plays
 * it); a change is to the voice's own dots, as it always is.
 */
export const EuclidSteppers: FC<{
  voiceIndex: VoiceIndex
  reading: PatternReading
  redraw: ReturnType<typeof useEuclid>["redraw"]
  sheet?: boolean
}> = ({ voiceIndex, reading, redraw, sheet = false }) => {
  const localized = useLocalization()
  const { hits, length, rotate } = reading
  const label = (name: string) =>
    // in the panel the first names the three
    !sheet && name === localized["sequencer-euclid-hits"]
      ? `${localized["sequencer-euclid"]} · ${name}`
      : name
  const stepper = (
    name: string,
    value: number,
    min: number,
    max: number,
    change: keyof EuclidChange,
  ) => (
    <StripControl
      key={change}
      label={label(name)}
      target={{
        kind: "voice",
        voice: voiceIndex,
        setting: EUCLID_SETTINGS[change],
      }}
      sheet={sheet}
      className={sheet ? "w-44" : STEPPER}
    >
      {(shown) => (
        <Stepper
          label={name}
          value={shown(value)}
          min={min}
          max={max}
          onChange={(next) => redraw(change, { [change]: next })}
        />
      )}
    </StripControl>
  )
  return (
    <>
      {stepper(localized["sequencer-euclid-hits"], hits, 0, length, "hits")}
      {stepper(
        localized["sequencer-euclid-length"],
        length,
        1,
        MAX_PATTERN_LENGTH,
        "length",
      )}
      {stepper(
        localized["sequencer-euclid-rotate"],
        rotate,
        0,
        Math.max(0, length - 1),
        "rotate",
      )}
    </>
  )
}

/**
 * The edits that reshape what is there, each one undo: two bars in the
 * panel; in a phone's `sheet`, one bar that wraps, every button 44 px tall.
 */
export const PatternEdits: FC<{ voiceIndex: VoiceIndex; sheet?: boolean }> = ({
  voiceIndex,
  sheet = false,
}) => {
  const editor = usePatchEditor()
  const localized = useLocalization()
  const edit = (kind: PatternTransform) => (
    <Button
      key={kind}
      size="sm"
      className={cn(
        "justify-center",
        // four to a row on a 375 px phone
        sheet && "h-11 min-w-0 flex-[1_1_4.5rem] rounded-[10px] px-1",
      )}
      onClick={() => editor.transformPattern(voiceIndex, kind)}
    >
      {localized[`sequencer-pattern-${kind}`]}
    </Button>
  )
  if (sheet) {
    return (
      // biome-ignore lint/a11y/useSemanticElements: a fieldset would take the sheet's bar layout, which is one row
      <div
        role="group"
        aria-label={localized["sequencer-pattern-edit"]}
        data-pattern-edits
        className="flex flex-wrap gap-label"
      >
        {[...EDITS, ...SWITCHES].map(edit)}
      </div>
    )
  }
  return (
    <div className="flex flex-wrap gap-group">
      <ButtonGroup aria-label={localized["sequencer-pattern-edit"]}>
        {EDITS.map(edit)}
      </ButtonGroup>
      <ButtonGroup aria-label={localized["sequencer-pattern-switch"]}>
        {SWITCHES.map(edit)}
      </ButtonGroup>
    </div>
  )
}

/**
 * What the dots are, read out as a stepper or an edit changes them, and how
 * many of them one step reaches (`reach`).
 */
export const PresetsFoot: FC<{ reading: PatternReading; reach: number }> = ({
  reading,
  reach,
}) => {
  const localized = useLocalization()
  const format = useFormat()
  const { hits, length, rotate } = reading
  const dotsOn = format("sequencer-presets-dots-on", { on: hits, length })
  const euclid =
    rotate === 0
      ? format("sequencer-presets-euclid", { hits, length })
      : format("sequencer-presets-euclid-rotated", { hits, length, rotate })
  const named = reading.preset && (
    <b className="font-medium text-fg-secondary">
      {presetName(localized, reading.preset)}
    </b>
  )
  return (
    <div
      data-presets-foot
      className="flex flex-wrap justify-between gap-x-strip text-tiny text-fg-tertiary"
    >
      <span aria-live="polite">
        {reading.euclidean ? (
          <>
            {euclid}
            {named && <> · {named}</>}
          </>
        ) : named ? (
          <>
            {dotsOn} · {named}
          </>
        ) : (
          `${dotsOn} · ${localized["sequencer-presets-not-euclidean"]}`
        )}
      </span>
      <span>
        {reach >= length
          ? format("sequencer-presets-reach-all", { length })
          : format("sequencer-presets-reach", { reach, length })}
      </span>
    </div>
  )
}
