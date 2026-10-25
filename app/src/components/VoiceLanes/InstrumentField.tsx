/**
 * The voice's instrument: a General MIDI program picker, the link that gives
 * every voice this one's instrument, and the button that mutes the built-in
 * synth. Browser only — an instrument means something only to the built-in
 * synth — so it lives in its own module, handed to VoiceOptions through the
 * platform UI slot (platform/browserUI.tsx); the plugin editor never bundles
 * it (issue #425).
 */
import { GM_PROGRAMS, VoiceSetting } from "@midiseq/core"
import { FC, useMemo } from "react"
import { usePatchEditor } from "../../actions/patch"
import { useMobxGetter } from "../../hooks/useMobxSelector"
import { usePatchSelector } from "../../hooks/usePatch"
import { useLinkedInstruments } from "../../hooks/useSequencerView"
import { useStores } from "../../hooks/useStores"
import { instrumentName } from "../../localize/instrument"
import { useLocalization } from "../../localize/useLocalization"
import type { InstrumentFieldProps } from "../../platform/PlatformUI"
import { BUILTIN_OUTPUT } from "../../stores/MIDIDeviceStore"
import { COMPACT, StripPart, StripRow } from "../Strip/Strip"
import { IconButton } from "../ui/Button"
import { ComboBox } from "../ui/ComboBox"
import { cn } from "../ui/cn"
import {
  LinkVariantIcon,
  LinkVariantOffIcon,
  VolumeHighIcon,
  VolumeOffIcon,
} from "../ui/mdi"

// the 128 General MIDI programs, named in the language shown
const instrumentOptions = (localized: Parameters<typeof instrumentName>[0]) =>
  GM_PROGRAMS.map((_, value) => ({
    value,
    label: instrumentName(localized, value),
  }))

export const InstrumentField: FC<InstrumentFieldProps> = ({
  voiceIndex,
  layout,
}) => {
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
    <StripRow label={localized["sequencer-voice-instrument"]} sheet={rows}>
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
  )
}
