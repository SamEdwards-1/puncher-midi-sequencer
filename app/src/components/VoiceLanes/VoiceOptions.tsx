import {
  GM_PROGRAMS,
  MAX_PATTERN_LENGTH,
  VOICE_RULES,
  VoiceIndex,
  VoiceSetting,
} from "@midiseq/core"
import {
  FC,
  Fragment,
  lazy,
  Suspense,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react"
import { usePatchEditor } from "../../actions/patch"
import { voiceStyle } from "../../design-system/SequencerPrimitives"
import { useFeatureOpen } from "../../hooks/useFeatureOpen"
import { useMobxGetter } from "../../hooks/useMobxSelector"
import { usePatchSelector } from "../../hooks/usePatch"
import {
  useLinkedInstruments,
  usePresetsPanel,
} from "../../hooks/useSequencerView"
import { useStores } from "../../hooks/useStores"
import { instrumentName } from "../../localize/instrument"
import { useFormat, useLocalization } from "../../localize/useLocalization"
import { BUILTIN_OUTPUT } from "../../stores/MIDIDeviceStore"
import { FitSelect } from "../Scale/ScalePicker"
import {
  COMPACT,
  Named,
  STRIP_JOINED,
  STRIP_SHEET,
  StripControl,
  StripMore,
  StripPanel,
  StripPart,
  StripRow,
  useStripFolds,
} from "../Strip/Strip"
import { IconButton } from "../ui/Button"
import { ComboBox } from "../ui/ComboBox"
import { cn } from "../ui/cn"
import {
  LinkVariantIcon,
  LinkVariantOffIcon,
  VolumeHighIcon,
  VolumeOffIcon,
} from "../ui/mdi"
import { paceOptions } from "../ui/PaceIcon"
import { Slider } from "../ui/Slider"
import { Stepper } from "../ui/Stepper"
import { Toggle } from "../ui/Toggle"
import { PresetsWand } from "./PresetsWand"

// The desktop panel loads when its wand is opened; the phone sheet stays eager.
const PresetsPanel = lazy(() =>
  import("./PresetsPanel").then(({ PresetsPanel }) => ({
    default: PresetsPanel,
  })),
)

// the 128 General MIDI programs, named in the language shown
const instrumentOptions = (localized: Parameters<typeof instrumentName>[0]) =>
  GM_PROGRAMS.map((_, value) => ({
    value,
    label: instrumentName(localized, value),
  }))

// a control as tall as the strip's others, what it holds in its middle
const ROW_HEIGHT = "flex h-[var(--midiseq-control-height,1.7rem)] items-center"

// a stepper in a sheet, wide enough for a finger on either button
const SHEET_STEPPER = "w-44"

// The voice's settings in the strip's order, after how many dots its
// pattern runs to.
const STRIP_ORDER = [
  "pace",
  "rule",
  "velocity",
  "gate",
  "transpose",
  "instrument",
  "channel",
] as const
type VoiceControl = (typeof STRIP_ORDER)[number]

// The ones joined to how many dots the pattern runs to, in one bar with it:
// what it plays and how. The gate is a group of its own, and the transpose
// one with its scale fit.
const PATTERN_GROUP: readonly VoiceControl[] = ["pace", "rule", "velocity"]

// The order they go behind ⋯ as the strip narrows, the least used first:
// the two set once, then velocity, the gate and the transpose with its fit,
// and last the rule and pace that shape the pattern most. The pattern's
// group loses its parts from its far end, velocity first, so what is left
// of it stays one bar; how many dots it runs to stays.
const FOLD_ORDER: readonly VoiceControl[] = [
  "channel",
  "instrument",
  "velocity",
  "gate",
  "transpose",
  "rule",
  "pace",
]

/**
 * The voice's settings at its open card's top, in the dots' columns, built
 * as the strip of the selected dot's options under them is: each under its
 * name, in the voice's colour, each but its velocity with the gear that
 * lets a CC drive it. In groups joined into one bar each, as a button
 * group's buttons are: how many dots the pattern runs to with its pace, rule
 * and velocity; the gate, how long each note sounds; the transpose with its
 * scale fit. At the far end the two set once, instrument and channel. Where
 * the strip hasn't the room, they go behind ⋯ one after another in
 * FOLD_ORDER, its panel holding them in the strip's order, gears and all.
 *
 * In a phone's `sheet` they are a column of rows, each its name then its
 * control, 44 px tall, gears and all: how many dots the pattern runs to
 * after the pace, where a desktop card has it at the dots' head, and the
 * gate a slider across the row with its value beside it. On a desktop
 * card, the Presets wand comes first in the strip, then how many dots the
 * pattern runs to; neither folds behind ⋯. The wand opens the Presets panel
 * under the card, which tells how many dots one step reaches (`reach`).
 */
export const VoiceOptions: FC<{
  voiceIndex: VoiceIndex
  sheet?: boolean
  reach?: number
  /**
   * the layout the lanes are in: a change of it is a new width to fold the
   * strip to at once, before the lanes' motion measures them
   */
  layout?: string
}> = ({ voiceIndex, sheet = false, reach = 0, layout = "" }) => {
  const voice = usePatchSelector(
    (patch) => patch.voices[voiceIndex],
    [voiceIndex],
  )
  const { editVoice } = usePatchEditor()
  const localized = useLocalization()
  const format = useFormat()
  const { strip, folded } = useStripFolds(sheet, layout, FOLD_ORDER)
  const foldedAway = new Set(FOLD_ORDER.slice(0, folded))
  const [moreOpen, setMoreOpen] = useState(false)
  useFeatureOpen("voice_settings")
  useFeatureOpen("voice_more", moreOpen)
  // with nothing left behind ⋯, its panel is shut, not to open again by
  // itself when the strip next narrows
  if (folded === 0 && moreOpen) {
    setMoreOpen(false)
  }
  const [presetsOf, setPresetsOf] = usePresetsPanel()
  const presetsOpen = !sheet && presetsOf === voiceIndex
  const wand = useRef<HTMLDivElement>(null)
  const presetsId = useId()
  // the panel shut as the card closes, not to open again with it
  const closePresets = useRef(() => {})
  closePresets.current = () => {
    if (presetsOpen) setPresetsOf(null)
  }
  useEffect(() => () => closePresets.current(), [])
  // a setting of the voice's that a CC can drive
  const target = (setting: VoiceSetting) =>
    ({ kind: "voice", voice: voiceIndex, setting }) as const
  const gatePercent = (gate: number) => Math.round(gate * 100)

  // One of the controls: under its name in the strip, or a row, its name
  // beside it, in ⋯'s panel (`rows`) or a sheet.
  const control = (name: VoiceControl, rows: boolean) => {
    switch (name) {
      case "pace":
        return <VoicePace voiceIndex={voiceIndex} rows={rows} sheet={sheet} />
      case "rule":
        return (
          <StripControl
            label={localized["sequencer-voice-rule"]}
            target={target("rule")}
            sheet={rows}
            // Narrowed, with the pace, by as much as the strip leaves the
            // card's corner for its expand button beside its close button,
            // so the strip folds no sooner than it did without it.
            className={sheet ? undefined : "w-[6.75rem]"}
          >
            {(shown) => (
              <ComboBox
                aria-label={localized["sequencer-voice-rule"]}
                className={COMPACT}
                value={shown(voice.rule)}
                options={VOICE_RULES.map((rule) => ({
                  value: rule,
                  label: localized[`sequencer-rule-${rule}`],
                }))}
                onChange={(rule) => editVoice(voiceIndex, { rule })}
              />
            )}
          </StripControl>
        )
      case "gate":
        // how long each note sounds: a slider with its value in its name, in
        // a field's frame as tall as the strip's others; in a row, across it
        // with its value after it
        return (
          <StripControl
            label={(shown) =>
              rows ? (
                localized["sequencer-voice-gate"]
              ) : (
                <Named
                  name={localized["sequencer-voice-gate"]}
                  value={`${gatePercent(shown(voice.gate))}%`}
                />
              )
            }
            target={target("gate")}
            sheet={rows}
            // in ⋯'s panel, room for the slider beside its value
            className={sheet ? undefined : rows ? "w-40" : "w-28"}
          >
            {(shown) => (
              <div
                className={cn(
                  ROW_HEIGHT,
                  rows ? "gap-strip" : "ds-field-frame px-2",
                )}
                data-gate
              >
                <Slider
                  min={10}
                  max={100}
                  step={5}
                  value={gatePercent(shown(voice.gate))}
                  aria-label={localized["sequencer-voice-gate"]}
                  onChange={(event) =>
                    editVoice(
                      voiceIndex,
                      { gate: Number(event.target.value) / 100 },
                      `gate-${voiceIndex}`,
                    )
                  }
                />
                {rows && (
                  <span
                    aria-hidden
                    className={cn(
                      "flex-none text-end font-mono text-fg",
                      sheet ? "w-12 text-title" : "w-10",
                    )}
                  >
                    {gatePercent(shown(voice.gate))}%
                  </span>
                )}
              </div>
            )}
          </StripControl>
        )
      case "transpose":
        // the transpose and the scale it fits to, a pair under one name,
        // joined in the strip; in a row, ⋯'s panel or a sheet, a pair apart,
        // the first's gear at the row's name, the second's after it, as the
        // gear left of it would sit on the first (2.5.8); in a sheet too
        // narrow for them side by side, one over the other
        return (
          <StripRow
            label={localized["sequencer-transpose-amt"]}
            sheet={rows}
            target={target("transposeAmt")}
          >
            <div
              className={
                rows
                  ? cn(
                      "flex min-w-0 gap-group",
                      sheet ? "flex-wrap" : "items-end",
                    )
                  : STRIP_JOINED
              }
              data-transpose-group
            >
              <StripPart
                target={target("transposeAmt")}
                gearInName
                className={sheet ? "w-36 flex-none" : "w-[6.5rem]"}
              >
                {(shown) => (
                  <Stepper
                    label={localized["sequencer-transpose-amt"]}
                    value={shown(voice.transposeAmt)}
                    min={-24}
                    max={24}
                    onChange={(transposeAmt) =>
                      editVoice(
                        voiceIndex,
                        { transposeAmt },
                        `transpose-${voiceIndex}`,
                      )
                    }
                  />
                )}
              </StripPart>
              <StripPart
                target={target("transposeFit")}
                className={sheet ? "min-w-[5.5rem] flex-1" : "w-[5.5rem]"}
                beside={rows}
              >
                {(shown) => (
                  <FitSelect
                    aria-label={localized["sequencer-transpose-fit"]}
                    className={COMPACT}
                    value={shown(voice.transposeFit)}
                    onChange={(transposeFit) =>
                      editVoice(voiceIndex, { transposeFit })
                    }
                  />
                )}
              </StripPart>
            </div>
          </StripRow>
        )
      case "velocity":
        // The velocity is the voice's own: no CC drives it, so it has no
        // gear.
        return (
          <StripRow label={localized["sequencer-voice-velocity"]} sheet={rows}>
            <div
              className={cn(
                "grid min-w-0",
                sheet ? SHEET_STEPPER : "w-[6.5rem]",
              )}
            >
              <Stepper
                label={localized["sequencer-voice-velocity"]}
                value={voice.velocity}
                min={1}
                max={127}
                onChange={(velocity) =>
                  editVoice(voiceIndex, { velocity }, `velocity-${voiceIndex}`)
                }
              />
            </div>
          </StripRow>
        )
      default:
        return (
          <ChannelInstrument
            voiceIndex={voiceIndex}
            layout={sheet ? "sheet" : rows ? "panel" : "strip"}
            part={name}
          />
        )
    }
  }

  return (
    // In the voice's colour: what is lit, and a field showing a step's value
    // in the envelopes'.
    <fieldset
      ref={strip}
      aria-label={format("sequencer-voice-settings-of", {
        voice: voiceIndex + 1,
      })}
      data-voice-options
      className={cn(
        "relative z-[6] m-0 flex min-w-0 border-0 [--midiseq-toggle-active:var(--midiseq-voice)]",
        sheet
          ? STRIP_SHEET
          : "flex-nowrap items-end gap-strip p-0 [&>div]:shrink-0",
        // over the card's ring and its close button while the ⋯ panel is
        // open, which reaches past them
        moreOpen && "z-[8]",
      )}
      style={voiceStyle(voiceIndex)}
    >
      <VoiceEnable voiceIndex={voiceIndex} sheet={sheet} />
      {sheet ? (
        STRIP_ORDER.map((name) => (
          <Fragment key={name}>
            {control(name, true)}
            {name === "pace" && <PatternLength voiceIndex={voiceIndex} sheet />}
          </Fragment>
        ))
      ) : (
        <>
          <div className={STRIP_JOINED} data-fold-group="pattern">
            {/* the wand, with no name over it but the one it is read out
              and shown by as a tooltip, and its panel, next in the tab
              order */}
            <div ref={wand} className="flex flex-none items-end" data-presets>
              <PresetsWand
                label={localized["sequencer-presets"]}
                open={presetsOpen}
                controls={presetsId}
                onToggle={() => setPresetsOf(presetsOpen ? null : voiceIndex)}
              />
              {presetsOpen && (
                <Suspense fallback={null}>
                  <PresetsPanel
                    id={presetsId}
                    voiceIndex={voiceIndex}
                    reach={reach}
                    pace={control("pace", false)}
                    anchor={wand}
                    onClose={(refocus) => {
                      setPresetsOf(null)
                      if (refocus) {
                        wand.current
                          ?.querySelector<HTMLElement>("[data-presets-wand]")
                          ?.focus()
                      }
                    }}
                  />
                </Suspense>
              )}
            </div>
            {/* how many dots the pattern runs to, joined to what it plays and
              how: one bar, which loses its parts from its far end as the
              strip narrows */}
            <PatternLength voiceIndex={voiceIndex} />
            {PATTERN_GROUP.filter((name) => !foldedAway.has(name)).map(
              (name) => (
                <div key={name} data-fold={name}>
                  {control(name, false)}
                </div>
              ),
            )}
          </div>
          {STRIP_ORDER.filter(
            (name) => !PATTERN_GROUP.includes(name) && !foldedAway.has(name),
          ).map((name) => (
            <div key={name} data-fold={name}>
              {control(name, false)}
            </div>
          ))}
          {/* ⋯ at the end of the last line, while it holds any */}
          {folded > 0 && (
            <div className="ms-auto flex flex-none items-end" data-fold-more>
              <StripMore
                label={localized["sequencer-voice-more-panel"]}
                open={moreOpen}
                onToggle={() => setMoreOpen(!moreOpen)}
              />
            </div>
          )}
        </>
      )}
      {!sheet && folded > 0 && moreOpen && (
        <StripPanel
          label={localized["sequencer-voice-more-panel"]}
          className="right-0"
          onClose={(refocus) => {
            setMoreOpen(false)
            if (refocus) {
              strip.current
                ?.querySelector<HTMLElement>("[data-strip-more]")
                ?.focus()
            }
          }}
        >
          {STRIP_ORDER.filter((name) => foldedAway.has(name)).map((name) => (
            <Fragment key={name}>{control(name, true)}</Fragment>
          ))}
        </StripPanel>
      )}
    </fieldset>
  )
}

/**
 * The voice's pace, with the gear that lets a CC drive it: under its name
 * in the strip, or a row (`rows`) in ⋯'s panel or a phone's `sheet`.
 */
export const VoicePace: FC<{
  voiceIndex: VoiceIndex
  rows?: boolean
  sheet?: boolean
}> = ({ voiceIndex, rows = false, sheet = false }) => {
  const pace = usePatchSelector(
    (patch) => patch.voices[voiceIndex].pace,
    [voiceIndex],
  )
  const { editVoice } = usePatchEditor()
  const localized = useLocalization()
  const format = useFormat()
  return (
    <StripControl
      label={localized["sequencer-pace"]}
      target={{ kind: "voice", voice: voiceIndex, setting: "pace" }}
      sheet={rows}
      // narrowed with the rule for the card's corner buttons (see the rule's)
      className={sheet ? undefined : "w-[6.25rem]"}
    >
      {(shown) => (
        <ComboBox
          aria-label={localized["sequencer-pace"]}
          className={cn(
            COMPACT,
            // the note a little smaller than the list's, to fit the field
            !sheet && "[&>[data-combobox-icon]]:scale-[0.85]",
          )}
          withIcon
          value={shown(pace)}
          options={paceOptions(format)}
          onChange={(next) => editVoice(voiceIndex, { pace: next })}
        />
      )}
    </StripControl>
  )
}

/**
 * How many of its sixteen dots a voice's pattern runs to, with the gear
 * that lets a CC drive it: at their head in its open card, or a row of a
 * phone's `sheet`.
 */
export const PatternLength: FC<{ voiceIndex: VoiceIndex; sheet?: boolean }> = ({
  voiceIndex,
  sheet = false,
}) => {
  const patternLength = usePatchSelector(
    (patch) => patch.voices[voiceIndex].patternLength,
    [voiceIndex],
  )
  const { editVoice } = usePatchEditor()
  const localized = useLocalization()
  return (
    <StripControl
      label={localized["sequencer-voice-pattern-length"]}
      target={{ kind: "voice", voice: voiceIndex, setting: "patternLength" }}
      sheet={sheet}
      className={sheet ? SHEET_STEPPER : "w-[5.5rem]"}
    >
      {(shown) => (
        <Stepper
          label={localized["sequencer-voice-pattern-length"]}
          value={shown(patternLength)}
          min={1}
          max={MAX_PATTERN_LENGTH}
          onChange={(length) =>
            editVoice(
              voiceIndex,
              { patternLength: length },
              `pattern-${voiceIndex}`,
            )
          }
        />
      )}
    </StripControl>
  )
}

/**
 * The voice's instrument, one field with the link that gives every voice
 * this one's instrument, and beside it the button that mutes the built-in
 * synth. Then its channel. In the strip each is under its name; in the ⋯ panel and
 * a phone's sheet, each is a row, its name beside it, the sheet's controls
 * big enough for a finger. `part` is the one of them it draws, as each
 * folds behind ⋯ on its own.
 */
const ChannelInstrument: FC<{
  voiceIndex: VoiceIndex
  layout: "strip" | "panel" | "sheet"
  part: "instrument" | "channel"
}> = ({ voiceIndex, layout, part }) => {
  const voices = usePatchSelector((patch) => patch.voices)
  const voice = voices[voiceIndex]
  const { editVoice, editVoicesProgram, editVoicesPrograms } = usePatchEditor()
  const localized = useLocalization()
  const options = useMemo(() => instrumentOptions(localized), [localized])
  // linked, a voice's instrument is every voice's; each voice's own from
  // before is kept, to give back when they are unlinked
  const [linkedFrom, setLinkedFrom] = useLinkedInstruments()
  const syncInstruments = linkedFrom !== null
  const setProgram = (program: number) =>
    syncInstruments
      ? editVoicesProgram(program)
      : editVoice(voiceIndex, { program })
  // An instrument only means something to the built-in synth: the voice
  // reaches it when it is one of the outputs, or the voice's own. Otherwise
  // it is shown but can't be changed.
  const { midiDeviceStore } = useStores()
  const outputNames = useMobxGetter(midiDeviceStore, "outputNames")
  // the built-in synth's tick among the outputs in MIDI settings
  const builtInOn = outputNames.all.includes(BUILTIN_OUTPUT)
  const playsBuiltIn =
    builtInOn || outputNames.voices[voiceIndex] === BUILTIN_OUTPUT
  const target = (setting: VoiceSetting) =>
    ({ kind: "voice", voice: voiceIndex, setting }) as const
  const rows = layout !== "strip"
  const sheet = layout === "sheet"
  // in a sheet the bar is as tall as the controls, each button as wide
  const button = sheet ? "w-11!" : undefined
  const icon = sheet ? 18 : 16

  return (
    <>
      {part === "instrument" && (
        <StripRow
          label={localized["sequencer-voice-instrument"]}
          sheet={rows}
          target={target("program")}
        >
          <div
            className={cn(
              "flex min-w-0 items-center",
              sheet ? "gap-group" : "gap-bar",
            )}
          >
            {/* the instrument, the link that gives it to every voice and the
              built-in synth's mute, one filled field as the others are (a
              ds-field-button, components.css): square where they meet */}
            <div
              className={cn(
                "flex min-w-0 items-stretch",
                sheet && "flex-1",
                // on the ⋯ panel's ground, which is the buttons' own, the
                // buttons take the field's, so the group still reads as one
                layout === "panel" &&
                  "[--midiseq-button-bg:var(--midiseq-field-bg,var(--midiseq-background))]",
              )}
              data-instrument-group
            >
              <StripPart
                target={target("program")}
                gearInName
                className={sheet ? "min-w-0 flex-1" : "w-[9.5rem]"}
              >
                {(shown) => (
                  <ComboBox
                    aria-label={localized["sequencer-voice-instrument"]}
                    className={cn(COMPACT, "rounded-e-none")}
                    value={shown(voice.program)}
                    options={options}
                    // muted, it has nothing to play the instrument
                    disabled={!playsBuiltIn}
                    onChange={setProgram}
                  />
                )}
              </StripPart>
              {/* a broken link while each voice has its own, as they do to
                begin with */}
              <IconButton
                aria-label={localized["sequencer-voice-sync-instruments"]}
                aria-pressed={syncInstruments}
                title={localized["sequencer-voice-sync-instruments"]}
                active={syncInstruments}
                disabled={!playsBuiltIn}
                data-instrument-link
                className={cn("ds-field-button h-auto rounded-none", button)}
                onClick={() => {
                  if (linkedFrom === null) {
                    // linked, the voices take this one's instrument, keeping
                    // their own
                    const own = voices.map((each) => each.program)
                    if (own.some((program) => program !== voice.program)) {
                      editVoicesProgram(voice.program)
                    }
                    setLinkedFrom(own)
                  } else {
                    // unlinked, each still on the shared instrument has its own
                    // back; one added while linked has none to go back to, and
                    // one that left it since (an undo, another file) keeps
                    // what it has
                    const back = voices.map((each, index) =>
                      each.program === voice.program &&
                      linkedFrom[index] !== undefined
                        ? linkedFrom[index]
                        : each.program,
                    )
                    if (
                      back.some(
                        (program, index) => program !== voices[index].program,
                      )
                    ) {
                      editVoicesPrograms(back)
                    }
                    setLinkedFrom(null)
                  }
                }}
              >
                {syncInstruments ? (
                  <LinkVariantIcon size={icon} />
                ) : (
                  <LinkVariantOffIcon size={icon} />
                )}
              </IconButton>
              {/* the built-in synth muted, the group's last part */}
              <IconButton
                aria-label={localized["sequencer-synth-mute"]}
                aria-pressed={!builtInOn}
                title={localized["sequencer-synth-mute-hint"]}
                active={!builtInOn}
                className={cn("ds-field-button h-auto rounded-s-none", button)}
                onClick={() =>
                  midiDeviceStore.toggleOutput(BUILTIN_OUTPUT, !builtInOn)
                }
              >
                {builtInOn ? (
                  <VolumeHighIcon size={icon} />
                ) : (
                  <VolumeOffIcon size={icon} />
                )}
              </IconButton>
            </div>
          </div>
        </StripRow>
      )}

      {part === "channel" && (
        <StripControl
          label={localized["sequencer-voice-channel"]}
          target={target("channel")}
          sheet={rows}
          className={sheet ? SHEET_STEPPER : "w-[6.5rem]"}
        >
          {(shown) => (
            <Stepper
              label={localized["sequencer-voice-channel"]}
              value={shown(voice.channel)}
              min={1}
              max={16}
              onChange={(channel) =>
                editVoice(voiceIndex, { channel }, `channel-${voiceIndex}`)
              }
            />
          )}
        </StripControl>
      )}
    </>
  )
}

/** Saved Enable belongs to the pattern tools, independent of listening controls. */
export const VoiceEnable: FC<{ voiceIndex: VoiceIndex; sheet?: boolean }> = ({
  voiceIndex,
  sheet = false,
}) => {
  const enabled = usePatchSelector(
    (patch) => patch.voices[voiceIndex].enabled,
    [voiceIndex],
  )
  const { editVoice } = usePatchEditor()
  const localized = useLocalization()
  const format = useFormat()
  return (
    <StripControl
      label={localized["sequencer-voice-enable"]}
      target={{ kind: "voice", voice: voiceIndex, setting: "enabled" }}
      sheet={sheet}
    >
      {(shown) => (
        <div className={ROW_HEIGHT}>
          <Toggle
            checked={shown(enabled)}
            label={format("sequencer-voice-enable-of", {
              voice: voiceIndex + 1,
            })}
            onChange={(enabled) => editVoice(voiceIndex, { enabled })}
          />
        </div>
      )}
    </StripControl>
  )
}
