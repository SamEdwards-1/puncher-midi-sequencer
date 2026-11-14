import { FC, lazy, Suspense, useEffect, useRef, useState } from "react"
import { useFileActions, useMidiFileLoader } from "../../actions/file"
import { useMobxGetter } from "../../hooks/useMobxSelector"
import { useSelectedStep } from "../../hooks/useSequencerView"
import { useStores } from "../../hooks/useStores"
import {
  Localized,
  useFormat,
  useLocalization,
} from "../../localize/useLocalization"
import { usePlatformUI } from "../../platform/PlatformUI"
import { MidiImportSession } from "../../services/MidiImportSession"
import { MidiImportPreview } from "../../services/midiImportProtocol"
import { RecentFile } from "../../services/RecentFilesStorage"
import { Loading } from "../ui/Loading"
import { MenuBarMenu, MenuDivider, MenuGroup, MenuItem } from "../ui/Menu"

// opened from the menu, so loaded the first time they are rather than with
// the page
const ChordProgressionDialog = lazy(() =>
  import("./ChordProgressionDialog").then(({ ChordProgressionDialog }) => ({
    default: ChordProgressionDialog,
  })),
)
const ExportMidiDialog = lazy(() =>
  import("./ExportMidiDialog").then(({ ExportMidiDialog }) => ({
    default: ExportMidiDialog,
  })),
)
const ImportMidiDialog = lazy(() =>
  import("./ImportMidiDialog").then(({ ImportMidiDialog }) => ({
    default: ImportMidiDialog,
  })),
)

export const FileMenu: FC = () => {
  const localized = useLocalization()
  const { items, dialogs } = useFileMenu()
  return (
    <>
      <MenuBarMenu label={localized["sequencer-file"]}>{items}</MenuBarMenu>
      {dialogs}
    </>
  )
}

/**
 * The File menu's items, and the dialogs they open: for the menu bar's File
 * menu, or on a phone, the one menu its top bar has room for.
 */
export const useFileMenu = () => {
  const { newPatch, open, openRecent, save, saveAs } = useFileActions()
  const { recentFiles } = useStores()
  const recentPatches = useMobxGetter(recentFiles, "patch")
  const recentMidi = useMobxGetter(recentFiles, "midi")
  const localized = useLocalization()
  const format = useFormat()
  // the whole sequence, or the step in the editor when it was asked for
  const [exporting, setExporting] = useState<
    { kind: "sequence" } | { kind: "step"; step: number } | null
  >(null)
  const [rendering, setRendering] = useState(false)
  // the browser's slot (lazy there); the plugin has no audio export
  const { RenderAudioDialog } = usePlatformUI()
  const [importingChords, setImportingChords] = useState(false)
  const [selectedStep] = useSelectedStep()
  const { load: loadMidiFile, cancel: cancelMidi } = useMidiFileLoader()
  const importRevision = useRef(0)
  useEffect(
    () => () => {
      importRevision.current++
    },
    [],
  )
  const closeImport = () => {
    importRevision.current++
    cancelMidi()
    setImporting(null)
  }
  // a MIDI file picked: being read, then waiting for its import options
  const [importing, setImporting] = useState<
    | { status: "loading"; name: string }
    | {
        status: "ready"
        name: string
        prepared: MidiImportPreview
        session: MidiImportSession
      }
    | null
  >(null)
  // from the picker, or again from the recent MIDI files
  const importMidi = async (recent?: RecentFile) => {
    const revision = ++importRevision.current
    const loaded = await loadMidiFile(
      (name) => setImporting({ status: "loading", name }),
      recent,
    )
    if (revision === importRevision.current)
      setImporting(loaded === null ? null : { status: "ready", ...loaded })
    else loaded?.session.dispose()
  }

  const items = (close: () => void) => (
    <>
      <MenuItem close={close} onSelect={newPatch}>
        <Localized name="sequencer-file-new" />
      </MenuItem>
      <MenuItem close={close} onSelect={open}>
        <Localized name="sequencer-file-open" />
      </MenuItem>
      <MenuItem close={close} onSelect={save}>
        <Localized name="sequencer-file-save" />
      </MenuItem>
      <MenuItem close={close} onSelect={saveAs}>
        <Localized name="sequencer-file-save-as" />
      </MenuItem>
      <MenuDivider />
      <MenuItem close={close} onSelect={() => importMidi()}>
        <Localized name="sequencer-file-import-midi" />
      </MenuItem>
      <MenuItem close={close} onSelect={() => setImportingChords(true)}>
        <Localized name="sequencer-file-import-chord-progression" />
      </MenuItem>
      <MenuDivider />
      <MenuItem
        close={close}
        onSelect={() => setExporting({ kind: "sequence" })}
      >
        <Localized name="sequencer-file-export-midi" />
      </MenuItem>
      <MenuItem
        close={close}
        onSelect={() => setExporting({ kind: "step", step: selectedStep })}
      >
        <Localized name="sequencer-file-export-step-midi" />
      </MenuItem>
      {RenderAudioDialog !== null && (
        <MenuItem close={close} onSelect={() => setRendering(true)}>
          <Localized name="sequencer-file-render-audio" />
        </MenuItem>
      )}
      {recentPatches.length > 0 && (
        <>
          <MenuDivider />
          <MenuGroup label={localized["sequencer-file-recent-patches"]}>
            {recentPatches.map((recent, index) => (
              <MenuItem
                // a name can be there twice, from two folders
                key={`${index}-${recent.name}`}
                close={close}
                onSelect={() => openRecent(recent)}
              >
                {recent.name}
              </MenuItem>
            ))}
          </MenuGroup>
        </>
      )}
      {recentMidi.length > 0 && (
        <>
          <MenuDivider />
          <MenuGroup label={localized["sequencer-file-recent-midi"]}>
            {recentMidi.map((recent, index) => (
              <MenuItem
                key={`${index}-${recent.name}`}
                close={close}
                onSelect={() => importMidi(recent)}
              >
                {recent.name}
              </MenuItem>
            ))}
          </MenuGroup>
        </>
      )}
    </>
  )

  const dialogs = (
    <>
      {/* always rendered, so its status region is listening before a read */}
      <Loading
        label={
          importing?.status === "loading"
            ? format("sequencer-import-loading", { name: importing.name })
            : null
        }
        onCancel={closeImport}
        cancelLabel={localized["sequencer-export-cancel"]}
      />
      <Suspense fallback={null}>
        {importing?.status === "ready" && (
          <ImportMidiDialog
            name={importing.name}
            prepared={importing.prepared}
            session={importing.session}
            onClose={closeImport}
          />
        )}
        {importingChords && (
          <ChordProgressionDialog onClose={() => setImportingChords(false)} />
        )}
        {exporting !== null && (
          <ExportMidiDialog
            step={exporting.kind === "step" ? exporting.step : undefined}
            onClose={() => setExporting(null)}
          />
        )}
        {rendering && RenderAudioDialog !== null && (
          <RenderAudioDialog onClose={() => setRendering(false)} />
        )}
      </Suspense>
    </>
  )

  return { items, dialogs }
}
