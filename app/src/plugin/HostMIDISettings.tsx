/**
 * Settings → MIDI inside a host (#470), in place of the browser's Web MIDI
 * tab (a PlatformUI slot, see pluginUI.ts). The plug-in's recording input is
 * the MIDI that reaches its track in the host, which native forwards as
 * `input` messages through the editor's MIDIInput, so the input filter
 * applies to it as it does to a port. Left out on purpose: Web MIDI access
 * and ports (none to tick), outputs and voice outputs (the host routes them,
 * #464), modulation CCs and clock sync (the host's transport drives it).
 * Must import no Web MIDI or audio module (the plugin bundle check).
 */
import { FC } from "react"
import { MIDIFilterSettings } from "../components/Settings/MIDIFilterSettings"
import { Section } from "../components/Settings/Section"
import { Localized, useLocalization } from "../localize/useLocalization"

export const HostMIDISettings: FC = () => {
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
      <MIDIFilterSettings hint="sequencer-host-filter-hint" />
    </div>
  )
}
