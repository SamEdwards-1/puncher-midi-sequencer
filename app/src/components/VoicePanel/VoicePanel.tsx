import {
  GM_PROGRAMS,
  MAX_PATTERN_LENGTH,
  VOICE_RULES,
  VoiceIndex,
  VoiceSetting,
} from "@midiseq/core"
import LinkVariantIcon from "mdi-react/LinkVariantIcon"
import VolumeHighIcon from "mdi-react/VolumeHighIcon"
import VolumeOffIcon from "mdi-react/VolumeOffIcon"
import { FC } from "react"
import { usePatchEditor } from "../../actions/patch"
import {
  VoiceNumber,
  voiceStyle,
} from "../../design-system/SequencerPrimitives"
import { useMobxGetter } from "../../hooks/useMobxSelector"
import { usePatchSelector } from "../../hooks/usePatch"
import {
  useSelectedVoice,
  useSyncInstruments,
} from "../../hooks/useSequencerView"
import { useStores } from "../../hooks/useStores"
import { Localized, useLocalization } from "../../localize/useLocalization"
import { BUILTIN_OUTPUT } from "../../stores/MIDIDeviceStore"
import { ModulatedField } from "../Modulation/ModulatedField"
import { FitSelect } from "../Scale/ScalePicker"
import { IconButton } from "../ui/Button"
import { ComboBox } from "../ui/ComboBox"
import { cn } from "../ui/cn"
import { Field, FieldGroup, Fields } from "../ui/Field"
import { PACE_OPTIONS } from "../ui/PaceIcon"
import { Panel, PanelHeader } from "../ui/Panel"
import { Slider } from "../ui/Slider"
import { Stepper } from "../ui/Stepper"
import { Toggle } from "../ui/Toggle"

const INSTRUMENT_OPTIONS = GM_PROGRAMS.map((label, value) => ({
  value,
  label,
}))

const TAB =
  "flex h-9 flex-1 items-center justify-center gap-[0.4rem] whitespace-nowrap border-b-[0.15rem] bg-transparent text-body hover:bg-highlight"

const VOICES: VoiceIndex[] = [0, 1, 2, 3]

/**
 * A phone's Voices tab: a voice's settings, a tab for each voice. Elsewhere
 * they are in the open voice's card among the lanes (`VoiceOptions`).
 * `header` is left off when the panel sits under a tab that names it.
 */
export const VoicePanel: FC<{ header?: boolean; className?: string }> = ({
  header = true,
  className = "border-l border-divider",
}) => {
  const voices = usePatchSelector((patch) => patch.voices)
  const [selected, setSelected] = useSelectedVoice()
  const { editVoice, editVoicesProgram } = usePatchEditor()
  const localized = useLocalization()
  const voice = voices[selected]
  // with Sync on, a voice's instrument is every voice's
  const [syncInstruments, setSyncInstruments] = useSyncInstruments()
  const setProgram = (program: number) =>
    syncInstruments
      ? editVoicesProgram(program)
      : editVoice(selected, { program })
  // An instrument only means something to the built-in synth: the voice
  // reaches it when it is one of the outputs, or the voice's own. Otherwise
  // it is shown but can't be changed.
  const { midiDeviceStore } = useStores()
  const outputNames = useMobxGetter(midiDeviceStore, "outputNames")
  // the built-in synth's tick among the outputs in MIDI settings
  const builtInOn = outputNames.all.includes(BUILTIN_OUTPUT)
  const playsBuiltIn =
    builtInOn || outputNames.voices[selected] === BUILTIN_OUTPUT
  // a setting of the voice's that a CC can drive
  const target = (setting: VoiceSetting) =>
    ({ kind: "voice", voice: selected, setting }) as const

  return (
    <Panel
      aria-label={localized["sequencer-voices"]}
      scrolls
      className={className}
    >
      {header && (
        <PanelHeader>
          <Localized name="sequencer-voices" />
        </PanelHeader>
      )}

      <div className="flex border-b border-divider">
        {VOICES.map((index) => (
          <button
            key={index}
            type="button"
            data-active={index === selected}
            data-enabled={voices[index].enabled}
            className={cn(
              TAB,
              index === selected
                ? "border-voice text-fg"
                : "border-transparent text-fg-secondary",
              !voices[index].enabled && "opacity-55",
            )}
            style={voiceStyle(index)}
            onClick={() => setSelected(index)}
          >
            {localized["sequencer-voice"]} <VoiceNumber voice={index} />
          </button>
        ))}
      </div>

      <Fields>
        <ModulatedField
          label={localized["sequencer-voice-enable"]}
          target={target("enabled")}
        >
          {(shown) => (
            <Toggle
              label={localized["sequencer-voice-enable"]}
              checked={shown(voice.enabled)}
              onChange={(enabled) => editVoice(selected, { enabled })}
            />
          )}
        </ModulatedField>

        <ModulatedField
          label={localized["sequencer-pace"]}
          target={target("pace")}
        >
          {(shown) => (
            <ComboBox
              value={shown(voice.pace)}
              options={PACE_OPTIONS}
              onChange={(pace) => editVoice(selected, { pace })}
            />
          )}
        </ModulatedField>

        <ModulatedField
          label={localized["sequencer-voice-length"]}
          target={target("length")}
        >
          {(shown) => (
            <Slider
              min={10}
              max={100}
              step={5}
              value={Math.round(shown(voice.length) * 100)}
              aria-label={localized["sequencer-voice-length"]}
              onChange={(event) =>
                editVoice(
                  selected,
                  { length: Number(event.target.value) / 100 },
                  `length-${selected}`,
                )
              }
            />
          )}
        </ModulatedField>

        <ModulatedField
          label={localized["sequencer-voice-rule"]}
          target={target("rule")}
        >
          {(shown) => (
            <ComboBox
              value={shown(voice.rule)}
              options={VOICE_RULES.map((rule) => ({
                value: rule,
                label: localized[`sequencer-rule-${rule}`],
              }))}
              onChange={(rule) => editVoice(selected, { rule })}
            />
          )}
        </ModulatedField>

        <FieldGroup>
          <ModulatedField
            label={localized["sequencer-transpose-amt"]}
            target={target("transposeAmt")}
          >
            {(shown) => (
              <Stepper
                label={localized["sequencer-transpose-amt"]}
                value={shown(voice.transposeAmt)}
                min={-24}
                max={24}
                onChange={(transposeAmt) =>
                  editVoice(selected, { transposeAmt }, `transpose-${selected}`)
                }
              />
            )}
          </ModulatedField>

          <ModulatedField
            label={localized["sequencer-transpose-fit"]}
            target={target("transposeFit")}
          >
            {(shown) => (
              <FitSelect
                value={shown(voice.transposeFit)}
                onChange={(transposeFit) =>
                  editVoice(selected, { transposeFit })
                }
              />
            )}
          </ModulatedField>
        </FieldGroup>

        <Field label={localized["sequencer-voice-velocity"]}>
          <Stepper
            label={localized["sequencer-voice-velocity"]}
            value={voice.velocity}
            min={1}
            max={127}
            onChange={(velocity) =>
              editVoice(selected, { velocity }, `velocity-${selected}`)
            }
          />
        </Field>

        <ModulatedField
          label={localized["sequencer-voice-channel"]}
          target={target("channel")}
        >
          {(shown) => (
            <Stepper
              label={localized["sequencer-voice-channel"]}
              value={shown(voice.channel)}
              min={1}
              max={16}
              onChange={(channel) =>
                editVoice(selected, { channel }, `channel-${selected}`)
              }
            />
          )}
        </ModulatedField>

        <ModulatedField
          label={localized["sequencer-voice-instrument"]}
          target={target("program")}
        >
          {(shown) => (
            <div className="flex min-w-0 items-center gap-1">
              <div className="grid min-w-0 flex-1">
                <ComboBox
                  value={shown(voice.program)}
                  options={INSTRUMENT_OPTIONS}
                  // muted, it has nothing to play the instrument
                  disabled={!playsBuiltIn}
                  onChange={setProgram}
                />
              </div>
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
          )}
        </ModulatedField>

        <ModulatedField
          label={localized["sequencer-voice-pattern-length"]}
          target={target("patternLength")}
        >
          {(shown) => (
            <Stepper
              label={localized["sequencer-voice-pattern-length"]}
              value={shown(voice.patternLength)}
              min={1}
              max={MAX_PATTERN_LENGTH}
              onChange={(patternLength) =>
                editVoice(selected, { patternLength }, `pattern-${selected}`)
              }
            />
          )}
        </ModulatedField>
      </Fields>
    </Panel>
  )
}
