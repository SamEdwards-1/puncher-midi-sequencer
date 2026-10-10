import {
  GM_PROGRAMS,
  MAX_PATTERN_LENGTH,
  VOICE_RULES,
  VoiceIndex,
  VoiceSetting,
} from "@midiseq/core"
import LinkVariantIcon from "mdi-react/LinkVariantIcon"
import LinkVariantOffIcon from "mdi-react/LinkVariantOffIcon"
import VolumeHighIcon from "mdi-react/VolumeHighIcon"
import VolumeOffIcon from "mdi-react/VolumeOffIcon"
import { FC, useState } from "react"
import { usePatchEditor } from "../../actions/patch"
import { voiceStyle } from "../../design-system/SequencerPrimitives"
import { useMobxGetter } from "../../hooks/useMobxSelector"
import { usePatchSelector } from "../../hooks/usePatch"
import { useLinkedInstruments } from "../../hooks/useSequencerView"
import { useStores } from "../../hooks/useStores"
import { useFormat, useLocalization } from "../../localize/useLocalization"
import { BUILTIN_OUTPUT } from "../../stores/MIDIDeviceStore"
import { FitSelect } from "../Scale/ScalePicker"
import {
  COMPACT,
  Named,
  STRIP_SHEET,
  StripControl,
  StripMore,
  StripPanel,
  StripPart,
  StripRow,
  useStripFold,
} from "../Strip/Strip"
import { Button } from "../ui/Button"
import { ComboBox } from "../ui/ComboBox"
import { cn } from "../ui/cn"
import { PACE_OPTIONS } from "../ui/PaceIcon"
import { Slider } from "../ui/Slider"
import { Stepper } from "../ui/Stepper"

const INSTRUMENT_OPTIONS = GM_PROGRAMS.map((label, value) => ({
  value,
  label,
}))

// a control as tall as the strip's others, what it holds in its middle
const ROW_HEIGHT = "flex h-[var(--midiseq-control-height,1.7rem)] items-center"

// a stepper in a sheet, wide enough for a finger on either button
const SHEET_STEPPER = "w-44"

/**
 * The voice's settings at its open card's top, in the dots' columns, built
 * as the strip of the selected dot's options under them is: each under its
 * name, in the voice's colour, each but its velocity with the gear that
 * lets a CC drive it. In the order they shape the sound — pace, rule,
 * length, transpose with its scale fit, velocity — and at the far end the
 * two set once, instrument and channel, which go behind ⋯ where the strip
 * hasn't the room. Narrower still, the strip wraps.
 *
 * In a phone's `sheet` they are a column of rows, each its name then its
 * control, 44 px tall, gears and all: how many dots the pattern runs to
 * after the pace, where a desktop card has it at the dots' head, and the
 * length a slider across the row with its value beside it. On a desktop
 * card, how many dots the pattern runs to comes first in the strip.
 */
export const VoiceOptions: FC<{ voiceIndex: VoiceIndex; sheet?: boolean }> = ({
  voiceIndex,
  sheet = false,
}) => {
  const voice = usePatchSelector(
    (patch) => patch.voices[voiceIndex],
    [voiceIndex],
  )
  const { editVoice } = usePatchEditor()
  const localized = useLocalization()
  const format = useFormat()
  const { strip, inline } = useStripFold(sheet, undefined, {
    end: "[data-voice-end]",
    inline: "[data-voice-set-once]",
  })
  const [moreOpen, setMoreOpen] = useState(false)
  // a setting of the voice's that a CC can drive
  const target = (setting: VoiceSetting) =>
    ({ kind: "voice", voice: voiceIndex, setting }) as const
  const lengthOf = (length: number) => Math.round(length * 100)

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
        sheet ? STRIP_SHEET : "flex-wrap items-end gap-strip p-0",
      )}
      style={voiceStyle(voiceIndex)}
    >
      {!sheet && <PatternLength voiceIndex={voiceIndex} />}

      <StripControl
        label={localized["sequencer-pace"]}
        target={target("pace")}
        sheet={sheet}
        className={sheet ? undefined : "w-[6.5rem]"}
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
            value={shown(voice.pace)}
            options={PACE_OPTIONS}
            onChange={(pace) => editVoice(voiceIndex, { pace })}
          />
        )}
      </StripControl>

      {sheet && <PatternLength voiceIndex={voiceIndex} sheet />}

      <StripControl
        label={localized["sequencer-voice-rule"]}
        target={target("rule")}
        sheet={sheet}
        className={sheet ? undefined : "w-[8rem]"}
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

      {/* a slider with its value in its name, as compact as a select; in a
          sheet, across the row with its value after it */}
      <StripControl
        label={(shown) =>
          sheet ? (
            localized["sequencer-voice-length"]
          ) : (
            <Named
              name={localized["sequencer-voice-length"]}
              value={`${lengthOf(shown(voice.length))}%`}
            />
          )
        }
        target={target("length")}
        sheet={sheet}
        className={sheet ? undefined : "w-24"}
      >
        {(shown) => (
          <div className={cn(ROW_HEIGHT, sheet && "gap-strip")}>
            <Slider
              min={10}
              max={100}
              step={5}
              value={lengthOf(shown(voice.length))}
              aria-label={localized["sequencer-voice-length"]}
              onChange={(event) =>
                editVoice(
                  voiceIndex,
                  { length: Number(event.target.value) / 100 },
                  `length-${voiceIndex}`,
                )
              }
            />
            {sheet && (
              <span
                aria-hidden
                className="w-12 flex-none text-right font-mono text-title text-fg"
              >
                {lengthOf(shown(voice.length))}%
              </span>
            )}
          </div>
        )}
      </StripControl>

      {/* the transpose and the scale it fits to, a pair under one name; in
          a sheet too narrow for them side by side, one over the other */}
      <StripRow label={localized["sequencer-transpose-amt"]} sheet={sheet}>
        <div
          className={cn(
            "flex min-w-0 gap-group",
            sheet ? "flex-wrap" : "items-end",
          )}
        >
          <StripPart
            target={target("transposeAmt")}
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

      {/* The velocity is the voice's own: no CC drives it, so it has no
          gear. */}
      <StripRow label={localized["sequencer-voice-velocity"]} sheet={sheet}>
        <div
          className={cn("grid min-w-0", sheet ? SHEET_STEPPER : "w-[6.5rem]")}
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

      {sheet ? (
        <ChannelInstrument voiceIndex={voiceIndex} layout="sheet" />
      ) : (
        // The strip's far end, one element whichever it holds, so the
        // lanes' motion drops it in with the rest: instrument and channel
        // in a row where they fit, otherwise the ⋯ button, at the end of
        // the last line.
        <div
          className={cn("flex flex-none items-end", !inline && "ml-auto")}
          data-voice-end
        >
          {inline ? (
            <div className="flex items-end gap-strip" data-voice-set-once>
              <ChannelInstrument voiceIndex={voiceIndex} layout="strip" />
            </div>
          ) : (
            <StripMore
              label={localized["sequencer-voice-more"]}
              open={moreOpen}
              onToggle={() => setMoreOpen(!moreOpen)}
            />
          )}
        </div>
      )}
      {!sheet && !inline && moreOpen && (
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
          <ChannelInstrument voiceIndex={voiceIndex} layout="panel" />
        </StripPanel>
      )}
    </fieldset>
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
 * big enough for a finger.
 */
const ChannelInstrument: FC<{
  voiceIndex: VoiceIndex
  layout: "strip" | "panel" | "sheet"
}> = ({ voiceIndex, layout }) => {
  const voices = usePatchSelector((patch) => patch.voices)
  const voice = voices[voiceIndex]
  const { editVoice, editVoicesProgram, editVoicesPrograms } = usePatchEditor()
  const localized = useLocalization()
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
      <StripRow label={localized["sequencer-voice-instrument"]} sheet={rows}>
        <div
          className={cn(
            "flex min-w-0 items-center",
            sheet ? "gap-group" : "gap-bar",
          )}
        >
          {/* the instrument and the link that gives it to every voice, one
              field: square where they meet */}
          <div
            className={cn("flex min-w-0 items-stretch", sheet && "flex-1")}
            data-instrument-group
          >
            <StripPart
              target={target("program")}
              className={sheet ? "min-w-0 flex-1" : "w-[9.5rem]"}
            >
              {(shown) => (
                <ComboBox
                  aria-label={localized["sequencer-voice-instrument"]}
                  className={cn(COMPACT, "rounded-r-none")}
                  value={shown(voice.program)}
                  options={INSTRUMENT_OPTIONS}
                  // muted, it has nothing to play the instrument
                  disabled={!playsBuiltIn}
                  onChange={setProgram}
                />
              )}
            </StripPart>
            {/* a broken link while each voice has its own, as they do to
                begin with */}
            <Button
              size="icon"
              aria-label={localized["sequencer-voice-sync-instruments"]}
              aria-pressed={syncInstruments}
              title={localized["sequencer-voice-sync-instruments"]}
              active={syncInstruments}
              disabled={!playsBuiltIn}
              data-instrument-link
              className={cn(
                "h-auto rounded-l-none border border-l-0 border-solid border-[var(--midiseq-field-border,var(--midiseq-divider))]",
                button,
              )}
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
            </Button>
          </div>
          {/* the built-in synth muted, framed as the field beside it is */}
          <Button
            size="icon"
            aria-label={localized["sequencer-synth-mute"]}
            aria-pressed={!builtInOn}
            title={localized["sequencer-synth-mute-hint"]}
            active={!builtInOn}
            className={cn(
              "box-border border border-solid border-fg/15",
              sheet && "h-11",
              button,
            )}
            onClick={() =>
              midiDeviceStore.toggleOutput(BUILTIN_OUTPUT, !builtInOn)
            }
          >
            {builtInOn ? (
              <VolumeHighIcon size={icon} />
            ) : (
              <VolumeOffIcon size={icon} />
            )}
          </Button>
        </div>
      </StripRow>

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
    </>
  )
}
