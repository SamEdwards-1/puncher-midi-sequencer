import {
  GM_PROGRAMS,
  VOICE_RULES,
  VoiceIndex,
  VoiceSetting,
} from "@midiseq/core"
import DotsHorizontalIcon from "mdi-react/DotsHorizontalIcon"
import LinkVariantIcon from "mdi-react/LinkVariantIcon"
import VolumeHighIcon from "mdi-react/VolumeHighIcon"
import VolumeOffIcon from "mdi-react/VolumeOffIcon"
import {
  FC,
  RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"
import { usePatchEditor } from "../../actions/patch"
import { voiceStyle } from "../../design-system/SequencerPrimitives"
import { useMobxGetter } from "../../hooks/useMobxSelector"
import { usePatchSelector } from "../../hooks/usePatch"
import { useSyncInstruments } from "../../hooks/useSequencerView"
import { useStores } from "../../hooks/useStores"
import { useFormat, useLocalization } from "../../localize/useLocalization"
import { BUILTIN_OUTPUT } from "../../stores/MIDIDeviceStore"
import { FitSelect } from "../Scale/ScalePicker"
import {
  COMPACT,
  Named,
  STRIP_LABEL,
  STRIP_SHEET_LABEL,
  StripControl,
  StripPart,
  StripRow,
  useStripFold,
} from "../Strip/Strip"
import { IconButton } from "../ui/Button"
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

/**
 * The voice's settings at its open card's top, in the dots' columns, built
 * as the strip of the selected dot's options under them is: each under its
 * name, in the voice's colour, each but its velocity with the gear that
 * lets a CC drive it. In the order they shape the sound — pace, rule,
 * length, transpose with its scale fit, velocity — and at the far end the
 * two set once, channel and instrument, which go behind ⋯ where the strip
 * hasn't the room. Narrower still, the strip wraps.
 */
export const VoiceOptions: FC<{ voiceIndex: VoiceIndex }> = ({
  voiceIndex,
}) => {
  const voice = usePatchSelector(
    (patch) => patch.voices[voiceIndex],
    [voiceIndex],
  )
  const { editVoice } = usePatchEditor()
  const localized = useLocalization()
  const format = useFormat()
  const { strip, inline } = useStripFold(false, undefined, {
    end: "[data-voice-end]",
    inline: "[data-voice-set-once]",
  })
  // the far end, which holds ⋯ alone where the panel hangs from it
  const end = useRef<HTMLDivElement>(null)
  const [moreOpen, setMoreOpen] = useState(false)
  const moreName = localized["sequencer-voice-more"]
  // a setting of the voice's that a CC can drive
  const target = (setting: VoiceSetting) =>
    ({ kind: "voice", voice: voiceIndex, setting }) as const

  return (
    // In the voice's colour: what is lit, and a field showing a step's value
    // in the envelopes'.
    <fieldset
      ref={strip}
      aria-label={format("sequencer-voice-settings-of", {
        voice: voiceIndex + 1,
      })}
      data-voice-options
      className="relative z-[6] m-0 flex min-w-0 flex-wrap items-end gap-x-2.5 gap-y-2 border-0 p-0 [--midiseq-toggle-active:var(--midiseq-voice)]"
      style={voiceStyle(voiceIndex)}
    >
      <StripControl
        label={localized["sequencer-pace"]}
        target={target("pace")}
        className="w-[6.5rem]"
      >
        {(shown) => (
          <ComboBox
            aria-label={localized["sequencer-pace"]}
            className={cn(
              COMPACT,
              // the note a little smaller than the list's, to fit the field
              "[&>[data-combobox-icon]]:scale-[0.85]",
            )}
            withIcon
            value={shown(voice.pace)}
            options={PACE_OPTIONS}
            onChange={(pace) => editVoice(voiceIndex, { pace })}
          />
        )}
      </StripControl>

      <StripControl
        label={localized["sequencer-voice-rule"]}
        target={target("rule")}
        className="w-[8rem]"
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

      {/* a slider with its value in its name, as compact as a select */}
      <StripControl
        label={(shown) => (
          <Named
            name={localized["sequencer-voice-length"]}
            value={`${Math.round(shown(voice.length) * 100)}%`}
          />
        )}
        target={target("length")}
        className="w-24"
      >
        {(shown) => (
          <div className={ROW_HEIGHT}>
            <Slider
              min={10}
              max={100}
              step={5}
              value={Math.round(shown(voice.length) * 100)}
              aria-label={localized["sequencer-voice-length"]}
              onChange={(event) =>
                editVoice(
                  voiceIndex,
                  { length: Number(event.target.value) / 100 },
                  `length-${voiceIndex}`,
                )
              }
            />
          </div>
        )}
      </StripControl>

      {/* the transpose and the scale it fits to, a pair under one name */}
      <StripRow label={localized["sequencer-transpose-amt"]}>
        <div className="flex items-end gap-1.5">
          <StripPart target={target("transposeAmt")} className="w-[6.5rem]">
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
          <StripPart target={target("transposeFit")} className="w-[5.5rem]">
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
      <StripRow label={localized["sequencer-voice-velocity"]}>
        <div className="grid w-[6.5rem] min-w-0">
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

      {/* The strip's far end, one element whichever it holds, so the lanes'
          motion drops it in with the rest. */}
      <div
        ref={end}
        className={cn(
          "flex flex-none items-end",
          // ⋯ at the strip's end; the two themselves follow on
          !inline && "ml-auto",
        )}
        data-voice-end
      >
        {inline ? (
          <div className="flex items-end gap-x-2.5" data-voice-set-once>
            <ChannelInstrument voiceIndex={voiceIndex} />
          </div>
        ) : (
          <IconButton
            aria-label={moreName}
            title={moreName}
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
            className="h-7 w-7 bg-background-secondary"
            onClick={() => setMoreOpen(!moreOpen)}
          >
            <DotsHorizontalIcon size={16} aria-hidden="true" />
          </IconButton>
        )}
      </div>
      {!inline && moreOpen && (
        <MorePanel
          voiceIndex={voiceIndex}
          label={moreName}
          anchor={end}
          onClose={() => setMoreOpen(false)}
        />
      )}
    </fieldset>
  )
}

/**
 * The voice's channel, and its instrument with the buttons beside it: one
 * that gives every voice this one's instrument, and one that mutes the
 * built-in synth. In the strip each is under its name; in the ⋯ panel each
 * is a row, its name beside it.
 */
const ChannelInstrument: FC<{ voiceIndex: VoiceIndex; rows?: boolean }> = ({
  voiceIndex,
  rows = false,
}) => {
  const voices = usePatchSelector((patch) => patch.voices)
  const voice = voices[voiceIndex]
  const { editVoice, editVoicesProgram } = usePatchEditor()
  const localized = useLocalization()
  // with Sync on, a voice's instrument is every voice's
  const [syncInstruments, setSyncInstruments] = useSyncInstruments()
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
  // in the panel, a row each, its name to the left
  const row = rows
    ? "grid min-h-10 grid-cols-[5.5rem_auto] items-center gap-2.5"
    : undefined
  const rowLabel = rows ? STRIP_SHEET_LABEL : STRIP_LABEL

  return (
    <>
      <div className={row ?? "flex flex-col gap-[3px]"}>
        <span aria-hidden className={rowLabel}>
          {localized["sequencer-voice-channel"]}
        </span>
        <StripPart target={target("channel")} className="w-[6.5rem]">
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
        </StripPart>
      </div>

      <div className={row ?? "flex flex-col gap-[3px]"}>
        <span aria-hidden className={rowLabel}>
          {localized["sequencer-voice-instrument"]}
        </span>
        <div className="flex min-w-0 items-center gap-0.5">
          <StripPart target={target("program")} className="w-[9.5rem]">
            {(shown) => (
              <ComboBox
                aria-label={localized["sequencer-voice-instrument"]}
                className={COMPACT}
                value={shown(voice.program)}
                options={INSTRUMENT_OPTIONS}
                // muted, it has nothing to play the instrument
                disabled={!playsBuiltIn}
                onChange={setProgram}
              />
            )}
          </StripPart>
          <IconButton
            aria-label={localized["sequencer-voice-sync-instruments"]}
            aria-pressed={syncInstruments}
            title={localized["sequencer-voice-sync-instruments"]}
            active={syncInstruments}
            disabled={!playsBuiltIn}
            onClick={() => {
              // turned on, the voices take this one's instrument
              if (
                !syncInstruments &&
                voices.some((each) => each.program !== voice.program)
              ) {
                editVoicesProgram(voice.program)
              }
              setSyncInstruments(!syncInstruments)
            }}
          >
            <LinkVariantIcon size={16} />
          </IconButton>
          <IconButton
            aria-label={localized["sequencer-synth-mute"]}
            aria-pressed={!builtInOn}
            title={localized["sequencer-synth-mute-hint"]}
            active={!builtInOn}
            onClick={() =>
              midiDeviceStore.toggleOutput(BUILTIN_OUTPUT, !builtInOn)
            }
          >
            {builtInOn ? (
              <VolumeHighIcon size={16} />
            ) : (
              <VolumeOffIcon size={16} />
            )}
          </IconButton>
        </div>
      </div>
    </>
  )
}

/**
 * Channel and instrument, behind ⋯ where the strip hasn't the room for
 * them: a panel of the same controls, a row each, hung under the button and
 * kept inside the window. It closes on a press elsewhere — the button
 * toggles it itself — or on Escape.
 */
const MorePanel: FC<{
  voiceIndex: VoiceIndex
  label: string
  anchor: RefObject<HTMLElement | null>
  onClose: () => void
}> = ({ voiceIndex, label, anchor, onClose }) => {
  const panel = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState({ x: 0, y: 0 })
  // under the button, its right edge with the button's
  useLayoutEffect(() => {
    const element = panel.current
    const button = anchor.current?.getBoundingClientRect()
    if (element === null || button === undefined) {
      return
    }
    const { width, height } = element.getBoundingClientRect()
    const margin = 8
    setAt({
      x: Math.min(
        Math.max(margin, button.right - width),
        window.innerWidth - width - margin,
      ),
      y: Math.min(
        Math.max(margin, button.bottom + 4),
        window.innerHeight - height - margin,
      ),
    })
  }, [anchor])

  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (
        !panel.current?.contains(target) &&
        !anchor.current?.contains(target)
      ) {
        closeRef.current()
      }
    }
    // a list or a popover of its own closes first
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key === "Escape" &&
        !event.defaultPrevented &&
        panel.current?.querySelector(
          "[role='listbox'], [data-modulation-popover]",
        ) === null
      ) {
        closeRef.current()
        anchor.current?.querySelector("button")?.focus()
      }
    }
    window.addEventListener("pointerdown", onPointerDown)
    window.addEventListener("keydown", onKeyDown)
    return () => {
      window.removeEventListener("pointerdown", onPointerDown)
      window.removeEventListener("keydown", onKeyDown)
    }
  }, [anchor])

  return (
    <div
      ref={panel}
      role="dialog"
      aria-label={label}
      data-voice-more
      className="fixed z-30 flex flex-col ds-popover border px-3 py-1.5 shadow-[0_1rem_3rem_var(--midiseq-shadow)] [&>*+*]:border-t [&>*+*]:border-divider"
      style={{ left: at.x, top: at.y }}
    >
      <ChannelInstrument voiceIndex={voiceIndex} rows />
    </div>
  )
}
