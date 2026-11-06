import { sequenceCCs } from "@midiseq/core"
import { FC, lazy, Suspense } from "react"
import { exportOptionsFor, useMidiExport } from "../../actions/file"
import { useSelectionActions } from "../../actions/selection"
import { useExportSettings } from "../../hooks/useExportSettings"
import { usePatch } from "../../hooks/usePatch"
import { useCopiedSteps, useStepSelection } from "../../hooks/useSequencerView"
import { Localized, useFormat } from "../../localize/useLocalization"
import { ContextMenu, MenuDivider, MenuItem, Point } from "../ui/Menu"
import { onMac } from "../ui/platform"
import { isEmpty, showsAsRest } from "./restSteps"

// the keys already bound in useKeyboardShortcuts, spelt the platform's way
const COPY_KEYS = onMac ? "⌘C" : "Ctrl+C"
const PASTE_KEYS = onMac ? "⌘V" : "Ctrl+V"

// opened from the menu, so loaded the first time it is
const ChordProgressionDialog = lazy(() =>
  import("../FileMenu/ChordProgressionDialog").then(
    ({ ChordProgressionDialog }) => ({ default: ChordProgressionDialog }),
  ),
)

/**
 * The menu's chord progression dialog. Each place showing a StepMenu renders it
 * beside the menu, because the dialog outlives the menu that opens it.
 */
export const InsertChordsDialog: FC<{
  after: number | null
  onClose: () => void
}> = ({ after, onClose }) => (
  <Suspense fallback={null}>
    {after !== null && (
      <ChordProgressionDialog insertAfter={after} onClose={onClose} />
    )}
  </Suspense>
)

/**
 * What a right-click on a step offers, for the steps selected — the one
 * clicked, or the group it is in: copy, paste and clear, turning them into
 * rests or skips, and room made for
 * as many steps either side, or the steps taken out with those after them
 * moving back to close the gap. A group pastes in as a run, shifting the
 * steps from there on along. The selection goes to the steps inserted, so
 * the editor shows the room made. There is no inserting after the grid's
 * last step: the room would be past its end, out of sight. A chord progression
 * can go there, since it makes the sequence longer as it goes in.
 *
 * A single step also exports as a MIDI file: the step as the voices play
 * it, a track each, as the sequence's export has them, with the export
 * settings — unless, as the export dialog would say, those leave it no
 * voice and no CC to write.
 */
export const StepMenu: FC<{
  at: Point
  onClose: () => void
  // opens the chord progression dialog, to insert after this step
  onInsertChords: (after: number) => void
}> = ({ at, onClose, onInsertChords }) => {
  const patch = usePatch()
  const [copied] = useCopiedSteps()
  const selected = useStepSelection(patch.size)
  const states = new Set(selected.map((step) => patch.steps[step].state))
  // a rest has nothing to clear, or to make a rest of
  const resting = selected.every((step) =>
    showsAsRest(patch.steps, step, patch.size),
  )
  // an empty step, that is no rest, has nothing to copy, or to take out
  const empty = selected.every(
    (step) =>
      isEmpty(patch.steps[step]) && !showsAsRest(patch.steps, step, patch.size),
  )
  const actions = useSelectionActions()
  const { exportStep } = useMidiExport()
  const exportSettings = useExportSettings()
  const format = useFormat()
  const last = selected[selected.length - 1]
  const exported =
    selected.length === 1
      ? exportOptionsFor(exportSettings, patch, sequenceCCs(patch, selected))
      : null
  const exportable =
    exported !== null && (exported.voices.length > 0 || exported.ccs.length > 0)

  return (
    <ContextMenu
      label={
        selected.length === 1
          ? format("sequencer-step-number", { step: selected[0] + 1 })
          : format("sequencer-steps-selected", { count: selected.length })
      }
      at={at}
      onClose={onClose}
    >
      {(close) => (
        <>
          <MenuItem
            close={close}
            disabled={empty}
            shortcut={COPY_KEYS}
            onSelect={actions.copy}
          >
            <Localized name="sequencer-step-copy" />
          </MenuItem>
          <MenuItem
            close={close}
            disabled={copied === null}
            shortcut={PASTE_KEYS}
            onSelect={actions.paste}
          >
            <Localized name="sequencer-step-paste" />
          </MenuItem>
          <MenuItem
            close={close}
            disabled={!exportable}
            onSelect={() => void exportStep(selected[0])}
          >
            <Localized name="sequencer-step-export-midi" />
          </MenuItem>
          <MenuDivider />
          <MenuItem
            close={close}
            disabled={resting}
            onSelect={() => actions.setState("rest")}
          >
            <Localized name="sequencer-step-convert-rest" />
          </MenuItem>
          <MenuItem
            close={close}
            disabled={states.size === 1 && states.has("skip")}
            onSelect={() => actions.setState("skip")}
          >
            <Localized name="sequencer-step-skip" />
          </MenuItem>
          <MenuDivider />
          <MenuItem close={close} onSelect={actions.insertBefore}>
            <Localized name="sequencer-step-insert-before" />
          </MenuItem>
          <MenuItem
            close={close}
            disabled={last + 1 >= patch.size}
            onSelect={actions.insertAfter}
          >
            <Localized name="sequencer-step-insert-after" />
          </MenuItem>
          <MenuItem close={close} onSelect={() => onInsertChords(last)}>
            <Localized name="sequencer-file-import-chord-progression" />
          </MenuItem>
          <MenuDivider />
          <MenuItem close={close} disabled={resting} onSelect={actions.clear}>
            <Localized name="sequencer-step-clear" />
          </MenuItem>
          <MenuItem close={close} disabled={empty} onSelect={actions.remove}>
            <Localized name="sequencer-step-delete" />
          </MenuItem>
        </>
      )}
    </ContextMenu>
  )
}
