import {
  CustomPresetJSON,
  isEuclidSetting,
  MAX_CUSTOM_PRESETS,
  MAX_PATTERN_LENGTH,
  MAX_PRESET_NAME_LENGTH,
  ModulationTarget,
  PatternTransform,
  presetNameOf,
  RhythmSetting,
  VoiceIndex,
} from "@midiseq/core"
import {
  FC,
  FormEvent,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react"
import { usePatchEditor } from "../../actions/patch"
import { usePatchSelector } from "../../hooks/usePatch"
import {
  useDotSelection,
  useSelectedDotsOf,
} from "../../hooks/useSequencerView"
import { useFormat, useLocalization } from "../../localize/useLocalization"
import { useShownModulation } from "../Modulation/ModulatedField"
import { GearBlocks } from "../Modulation/ModulationButton"
import { StripControl } from "../Strip/Strip"
import { Button, ButtonGroup } from "../ui/Button"
import { cn } from "../ui/cn"
import { ContentSaveOutlineIcon } from "../ui/mdi"
import { Stepper } from "../ui/Stepper"
import {
  PatternReading,
  readingId,
  readingName,
  readPattern,
  shownPreset,
} from "./presets"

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

// === READING THE DOTS ===

const NO_CUSTOM: readonly CustomPresetJSON[] = []
/** The patch's custom presets, in slot order (customPresets.ts). */
export const useCustomPresets = () =>
  usePatchSelector((patch) => patch.customPresets ?? NO_CUSTOM)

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
  const custom = useCustomPresets()
  const editor = usePatchEditor()
  const turned = useRef<number | undefined>(undefined)
  const reading = readPattern(voice, turned.current, custom)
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
  const custom = useCustomPresets()
  const own = {
    selected: readingId(reading),
    name:
      readingName(localized, reading) ?? localized["sequencer-preset-custom"],
  }
  if (showing === undefined) {
    return { target, control, live: false, ...own }
  }
  const preset =
    typeof showing.value === "string"
      ? shownPreset(localized, showing.value, custom)
      : undefined
  return {
    target,
    control,
    live: true,
    selected: preset?.id ?? own.selected,
    name: preset?.name ?? localized["sequencer-preset-as-drawn"],
  }
}

// === CONTROLS ===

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
 * With dots selected, on those alone (transformPattern).
 */
export const PatternEdits: FC<{ voiceIndex: VoiceIndex; sheet?: boolean }> = ({
  voiceIndex,
  sheet = false,
}) => {
  const editor = usePatchEditor()
  const localized = useLocalization()
  const dots = useSelectedDotsOf(voiceIndex)
  const edit = (kind: PatternTransform) => (
    <Button
      key={kind}
      size="sm"
      className={cn(
        "justify-center",
        // four to a row on a 375 px phone
        sheet && "h-11 min-w-0 flex-[1_1_4.5rem] rounded-[10px] px-1",
      )}
      onClick={() => editor.transformPattern(voiceIndex, kind, dots)}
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

// === AUTOMATION, NOTES, SAVING AND THE FOOT ===

/**
 * Whether a voice's pattern is automated (#310), and by what: its Preset,
 * or any of its Hits, Length and Rotate, which exclude each other
 * (rhythmConflict turns the other's gears off wherever they are). While its
 * Preset is, its Presets turn their Pace gear off too: a preset's envelope
 * changes dots only, and Pace keeps its own modulation, in the strip.
 * `blocks` goes to a GearBlocksContext round the panel or the sheet, whose
 * gears it turns off are described by the note `noteId` names (PresetsNotes).
 */
export const usePatternAutomation = (voiceIndex: VoiceIndex) => {
  const localized = useLocalization()
  const automated = usePatchSelector(
    (patch) => {
      const settings = patch.modulations.flatMap(({ target }) =>
        target.kind === "voice" && target.voice === voiceIndex
          ? [target.setting]
          : [],
      )
      return settings.includes("preset")
        ? "preset"
        : settings.some(isEuclidSetting)
          ? "euclid"
          : null
    },
    [voiceIndex],
  )
  const noteId = useId()
  const blocks = useMemo<GearBlocks>(
    () => ({
      describedBy: automated === null ? undefined : noteId,
      reason: (target) =>
        automated === "preset" &&
        target.kind === "voice" &&
        target.voice === voiceIndex &&
        target.setting === "pace"
          ? localized["sequencer-modulation-blocked-pace"]
          : undefined,
    }),
    [automated, noteId, voiceIndex, localized],
  )
  return { automated, noteId, blocks }
}

/**
 * The Presets' notes on what they act on (#310): the dots selected in the
 * voice, which a preset or an edit then changes alone, with the button that
 * lets go of them; and, while its pattern is automated, which gears that
 * turns off and why.
 */
export const PresetsNotes: FC<{
  voiceIndex: VoiceIndex
  automated: ReturnType<typeof usePatternAutomation>["automated"]
  noteId: string
  part: "selection" | "automation"
}> = ({ voiceIndex, automated, noteId, part }) => {
  const localized = useLocalization()
  const format = useFormat()
  const dots = useSelectedDotsOf(voiceIndex)
  const [, setSelection] = useDotSelection()
  if (part === "automation") {
    return automated === null ? null : (
      <p
        id={noteId}
        data-presets-automated={automated}
        className="m-0 max-w-[36rem] text-tiny text-fg-tertiary"
      >
        {
          localized[
            automated === "preset"
              ? "sequencer-presets-automated"
              : "sequencer-presets-automated-euclid"
          ]
        }
      </p>
    )
  }
  return dots === undefined ? null : (
    <div
      data-presets-selection
      className="flex flex-wrap items-center gap-x-strip gap-y-label text-small text-fg"
    >
      <span>
        {format("sequencer-presets-selection", { count: dots.length })}
      </span>
      <Button size="sm" onClick={() => setSelection(null)}>
        {localized["sequencer-presets-selection-clear"]}
      </Button>
    </div>
  )
}

/**
 * Saving the voice's rhythm as a custom preset (#257, customPresets.ts says
 * where it is kept): a button that opens a name field under it, filled in
 * as Pattern n; Save (or Enter) puts it under Custom in the list, each one
 * undo, Cancel or Escape leaves it. With every slot held the button stays
 * in the tab order, aria-disabled, its tooltip saying to delete one first.
 * In the panel it shares the Euclidean steppers' row, `contents` so its
 * pieces are that row's own: the button at the row's right end, and the
 * name field, once open, on a line of its own under the row, at its right
 * too. In a phone's `sheet`, a row of its own at the right, 44 px tall.
 */
export const SavePreset: FC<{ voiceIndex: VoiceIndex; sheet?: boolean }> = ({
  voiceIndex,
  sheet = false,
}) => {
  const localized = useLocalization()
  const format = useFormat()
  const editor = usePatchEditor()
  const custom = useCustomPresets()
  const full = custom.length >= MAX_CUSTOM_PRESETS
  const [naming, setNaming] = useState(false)
  const [name, setName] = useState("")
  const [said, setSaid] = useState("")
  const openerId = useId()
  const fieldId = useId()
  const field = useRef<HTMLInputElement>(null)
  const fallback = format("sequencer-preset-save-default", {
    count: custom.length + 1,
  })
  useEffect(() => {
    if (naming) {
      field.current?.focus()
      field.current?.select()
    }
  }, [naming])
  const done = () => {
    setNaming(false)
    document.getElementById(openerId)?.focus({ preventScroll: true })
  }
  const save = (event: FormEvent) => {
    event.preventDefault()
    const kept = presetNameOf(name) || fallback
    editor.saveCustomPreset(voiceIndex, kept)
    setSaid(format("sequencer-preset-saved", { name: kept }))
    done()
  }
  const tall = sheet && "h-11 rounded-[10px]"
  return (
    <div
      data-preset-save
      className={sheet ? "flex flex-col items-end gap-label" : "contents"}
    >
      <Button
        id={openerId}
        size="sm"
        className={cn(!sheet && "ms-auto", tall)}
        aria-expanded={naming}
        aria-controls={naming ? fieldId : undefined}
        aria-disabled={full || undefined}
        title={full ? localized["sequencer-preset-save-full"] : undefined}
        onClick={() => {
          if (full || naming) return
          setName(fallback)
          setNaming(true)
        }}
      >
        <ContentSaveOutlineIcon size={14} aria-hidden="true" />
        {localized["sequencer-preset-save"]}
      </Button>
      {naming && (
        <form
          id={fieldId}
          className={cn(
            "flex flex-wrap items-center justify-end gap-group",
            sheet ? "self-stretch" : "basis-full",
          )}
          onSubmit={save}
        >
          <input
            ref={field}
            type="text"
            aria-label={localized["sequencer-preset-save-name"]}
            maxLength={MAX_PRESET_NAME_LENGTH}
            value={name}
            className={cn(
              "ds-text-input box-border min-w-0 max-w-80 flex-1 basis-40 rounded-control border border-divider px-[0.4rem] text-body text-fg focus:border-theme focus:outline-none",
              sheet ? "h-11" : "h-[1.7rem]",
            )}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              // Escape leaves the name, not the panel or sheet round it
              if (event.key === "Escape") {
                event.preventDefault()
                event.stopPropagation()
                done()
              }
            }}
          />
          <Button type="submit" size="sm" primary className={cn(tall)}>
            {localized["sequencer-preset-save-confirm"]}
          </Button>
          <Button size="sm" className={cn(tall)} onClick={done}>
            {localized["sequencer-export-cancel"]}
          </Button>
        </form>
      )}
      <span aria-live="polite" className="sr-only">
        {said}
      </span>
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
  const name = readingName(localized, reading)
  const named = name !== undefined && (
    <b className="font-medium text-fg-secondary">{name}</b>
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
