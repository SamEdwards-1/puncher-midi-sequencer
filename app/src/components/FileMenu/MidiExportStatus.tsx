import { useSyncExternalStore } from "react"
import { useStores } from "../../hooks/useStores"
import { useLocalization } from "../../localize/useLocalization"
import { Loading } from "../ui/Loading"

export const MidiExportStatus = () => {
  const { midiExporter } = useStores()
  const name = useSyncExternalStore(
    midiExporter.subscribe,
    midiExporter.snapshot,
  )
  const localized = useLocalization()
  return name === null ? null : (
    <Loading
      label={`${localized["sequencer-export-midi"]}: ${name}`}
      onCancel={midiExporter.cancel}
      cancelLabel={localized["sequencer-export-cancel"]}
    />
  )
}
