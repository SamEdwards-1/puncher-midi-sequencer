/**
 * Settings → MIDI inside a host (#470), in place of the browser's Web MIDI
 * tab (a PlatformUI slot, see pluginUI.ts). The plug-in's recording input is
 * the MIDI that reaches its track in the host, which native forwards as
 * `input` messages through the editor's MIDIInput, so the input filter
 * applies to it as it does to a port. With a native that has voice ports
 * (#516), each voice can also go to a MIDI output port already on the
 * computer: Puncher lists and opens them natively (plugin/VoicePorts.h), for
 * Live 11, where one Puncher can't otherwise reach a track per voice. With
 * CC bindings (#570) it lists the host parameters bound to a CC. Left
 * out on purpose: Web MIDI access and ports (none to tick), the combined
 * outputs (the host routes them), modulation CCs and clock sync (the host's
 * transport drives it). Must import no Web MIDI or audio module (the plugin
 * bundle check).
 */
import { VoiceIndex } from "@midiseq/core"
import { FC, useEffect } from "react"
import { MIDIFilterSettings } from "../components/Settings/MIDIFilterSettings"
import { Section } from "../components/Settings/Section"
import { Button } from "../components/ui/Button"
import { Select } from "../components/ui/Select"
import { useMobxGetter } from "../hooks/useMobxSelector"
import {
  Localized,
  useFormat,
  useLocalization,
} from "../localize/useLocalization"
import type { CCBindingsStore } from "./CCBindingsStore"
import { hostParamName } from "./HostParamMenu"
import type { VoicePortsStore } from "./VoicePortsStore"

const VOICES: VoiceIndex[] = [0, 1, 2, 3]

/** The browser's voice rows (MIDISettings), on ports native reports. */
const VoicePortRows: FC<{ store: VoicePortsStore }> = ({ store }) => {
  const localized = useLocalization()
  const format = useFormat()
  const ports = useMobxGetter(store, "ports")
  // a port added in loopMIDI shows up without reloading the plug-in
  useEffect(() => store.refresh(), [store])
  if (ports === null) return null
  const chosen = ports.voices.filter((name): name is string => name !== null)
  // a saved port that isn't on the computer stays listed, so it can be seen
  // and changed; native doesn't send to it until it's back
  const listed = [
    ...ports.available,
    ...new Set(chosen.filter((name) => !ports.available.includes(name))),
  ]
  return (
    <Section name={localized["sequencer-host-voice-ports"]}>
      <p className="m-0 pb-1 text-tiny text-fg-tertiary">
        <Localized name="sequencer-host-voice-ports-hint" />
      </p>
      {VOICES.map((voice) => (
        // biome-ignore lint/a11y/noLabelWithoutControl: the select is the row
        <label
          key={voice}
          className="grid grid-cols-[5rem_1fr] items-center py-[0.2rem] text-body text-fg-secondary"
        >
          {`${localized["sequencer-output-voice"]} ${voice + 1}`}
          <Select
            value={ports.voices[voice] ?? ""}
            onChange={(event) =>
              store.choose(
                voice,
                event.target.value === "" ? null : event.target.value,
              )
            }
          >
            <option value="">{localized["sequencer-output-none"]}</option>
            {listed.map((name) => (
              <option key={name} value={name}>
                {ports.available.includes(name)
                  ? name
                  : format("sequencer-output-disconnected", { name })}
              </option>
            ))}
          </Select>
        </label>
      ))}
    </Section>
  )
}

/** The CC bindings (#570), each with its Remove; made from the controls'
 * "Bind to CC" (HostParamMenu). */
const CCBindingRows: FC<{ store: CCBindingsStore }> = ({ store }) => {
  const localized = useLocalization()
  const format = useFormat()
  const info = useMobxGetter(store, "info")
  if (info === null) return null
  return (
    <Section name={localized["sequencer-cc-bindings"]}>
      <p className="m-0 pb-1 text-tiny text-fg-tertiary">
        <Localized name="sequencer-cc-bindings-hint" />
      </p>
      {info.learning !== null && (
        <p className="m-0 py-[0.2rem] text-body text-fg-secondary">
          {`${hostParamName(info.learning, localized, format)}: ${localized["sequencer-cc-waiting"]}`}
        </p>
      )}
      {info.bindings.length === 0 && info.learning === null && (
        <p className="m-0 py-[0.2rem] text-body text-fg-secondary">
          {localized["sequencer-cc-none"]}
        </p>
      )}
      {info.bindings.map((binding) => {
        const name = hostParamName(binding.param, localized, format)
        return (
          <div
            key={binding.param}
            className="grid grid-cols-[1fr_auto_auto] items-center gap-3 py-[0.2rem] text-body text-fg-secondary"
          >
            <span>{name}</span>
            <span>
              {format("sequencer-cc-binding", {
                cc: binding.cc,
                channel: binding.channel,
              })}
            </span>
            <Button
              aria-label={`${localized["sequencer-cc-unbind"]}: ${name}`}
              onClick={() => store.unbind(binding.param)}
            >
              {localized["sequencer-cc-unbind"]}
            </Button>
          </div>
        )
      })}
    </Section>
  )
}

export const HostMIDISettings: FC<{
  voicePorts?: VoicePortsStore
  ccBindings?: CCBindingsStore
}> = ({ voicePorts, ccBindings }) => {
  const localized = useLocalization()
  return (
    <div className="flex flex-col">
      <Section name={localized["sequencer-host-input-section"]}>
        <p className="m-0 py-1 text-body text-fg-secondary">
          <Localized name="sequencer-host-input" />
        </p>
        <p className="m-0 text-tiny text-fg-tertiary">
          <Localized name="sequencer-host-input-hint" />
        </p>
      </Section>
      {voicePorts !== undefined && <VoicePortRows store={voicePorts} />}
      {ccBindings !== undefined && <CCBindingRows store={ccBindings} />}
      <MIDIFilterSettings hint="sequencer-host-filter-hint" />
    </div>
  )
}
