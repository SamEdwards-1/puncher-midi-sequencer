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
  // always rendered, so its status region is listening before an export
  return (
    <Loading
      label={
        name === null ? null : `${localized["sequencer-export-midi"]}: ${name}`
      }
      onCancel={midiExporter.cancel}
      cancelLabel={localized["sequencer-export-cancel"]}
    />
  )
}
