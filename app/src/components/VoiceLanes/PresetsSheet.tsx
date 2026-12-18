import { VoiceIndex } from "@midiseq/core"
import { FC, useId, useRef, useState } from "react"
import { usePatchEditor } from "../../actions/patch"
import { useFeatureOpen } from "../../hooks/useFeatureOpen"
import { useSelectedDotsOf } from "../../hooks/useSequencerView"
import { useFormat, useLocalization } from "../../localize/useLocalization"
import { ModulatedControl } from "../Modulation/ModulatedField"
import { GearBlocksContext } from "../Modulation/ModulationButton"
import { Sheet } from "../Sheet/Sheet"
import { STRIP_SHEET, STRIP_SHEET_LABEL, STRIP_SHEET_ROW } from "../Strip/Strip"
import { cn } from "../ui/cn"
import { ChevronDownIcon } from "../ui/mdi"
import { PresetList } from "./PresetList"
import {
  EuclidSteppers,
  PatternEdits,
  PresetsFoot,
  PresetsNotes,
  SavePreset,
  useEuclid,
  usePatternAutomation,
  useShownPreset,
} from "./PresetsControls"
import { readingId } from "./presets"
import { VoicePace } from "./VoiceOptions"

// a phone has no hover to look at a preset by: choosing one is the look
const NO_PREVIEW = () => {}

/**
 * The open voice's Presets on a phone, the Presets panel as a sheet: a
 * column of rows — Preset, a field as wide as the row naming the rhythm
 * the dots are (or Custom) that opens the list in a sheet of its own,
 * grouped as the panel's is, its gear on the field's corner as well as on
 * the list's checked row (the list is a sheet away); Hits, Length and
 * Rotate, steppers with 44 px buttons; the button that saves the current
 * pattern as a preset, at the right; the voice's Pace; then the edits, a
 * bar that wraps — and what
 * the dots are under them. It stays open as they change the dots, which
 * the card behind it shows; undo is the Edit menu's, as elsewhere. Choosing
 * a preset closes the list, not the sheet, the field having the focus back.
 */
export const PresetsSheet: FC<{
  voiceIndex: VoiceIndex
  /** the voice's summary, under the sheet's name */
  summary: string
  /** how many of the dots one step reaches */
  reach: number
  onClose: () => void
}> = ({ voiceIndex, summary, reach, onClose }) => {
  const localized = useLocalization()
  const format = useFormat()
  const editor = usePatchEditor()
  const { reading, redraw } = useEuclid(voiceIndex)
  const [listOpen, setListOpen] = useState(false)
  useFeatureOpen("rhythm_presets")
  useFeatureOpen("preset_list", listOpen)
  const field = useRef<HTMLButtonElement>(null)
  const labelId = useId()
  const valueId = useId()
  const listLabel = useId()
  const shownPreset = useShownPreset(voiceIndex, reading)
  const current = shownPreset.name
  const closeList = () => {
    setListOpen(false)
    field.current?.focus({ preventScroll: true })
  }
  const name = format("sequencer-presets-of", { voice: voiceIndex + 1 })
  // the dots selected in the voice, which a preset or an edit then changes
  // alone, and what its pattern automation turns off (#310)
  const dots = useSelectedDotsOf(voiceIndex)
  const { automated, noteId, blocks } = usePatternAutomation(voiceIndex)

  return (
    <GearBlocksContext.Provider value={blocks}>
      <Sheet
        label={name}
        voice={voiceIndex}
        title={name}
        summary={summary}
        closeLabel={localized["sequencer-presets-close"]}
        onClose={onClose}
        // under the open card, whose dots show each change as it lands
        below={() =>
          document.querySelector(
            `[data-phone-open-voice][data-lane="${voiceIndex}"]`,
          )
        }
        data-sheet="presets"
      >
        <div
          data-presets-sheet
          className={cn(
            "flex min-w-0 [--midiseq-toggle-active:var(--midiseq-voice)]",
            STRIP_SHEET,
          )}
        >
          <div className={STRIP_SHEET_ROW}>
            <span id={labelId} aria-hidden className={STRIP_SHEET_LABEL}>
              {localized["sequencer-preset"]}
            </span>
            {/* with its gear beside it, as a select's field has it */}
            <ModulatedControl
              target={shownPreset.target}
              live={shownPreset.live}
              control={shownPreset.control}
            >
              <button
                ref={field}
                type="button"
                aria-labelledby={`${labelId} ${valueId}`}
                aria-haspopup="dialog"
                aria-expanded={listOpen}
                data-preset-field
                className="ds-combobox flex h-11 min-w-0 items-center gap-group border px-[0.6rem] text-start text-body"
                onClick={() => setListOpen(true)}
              >
                <span
                  id={valueId}
                  className="min-w-0 flex-1 truncate text-[var(--midiseq-field-fg,var(--midiseq-fg))]"
                >
                  {current}
                </span>
                <ChevronDownIcon
                  size={18}
                  aria-hidden="true"
                  className="flex-none text-fg-secondary"
                />
              </button>
            </ModulatedControl>
          </div>
          <PresetsNotes
            voiceIndex={voiceIndex}
            automated={automated}
            noteId={noteId}
            part="selection"
          />
          <PresetsNotes
            voiceIndex={voiceIndex}
            automated={automated}
            noteId={noteId}
            part="automation"
          />
          <EuclidSteppers
            voiceIndex={voiceIndex}
            reading={reading}
            redraw={redraw}
            sheet
          />
          {/* after the steppers, at the right, as in the panel */}
          <SavePreset voiceIndex={voiceIndex} sheet />
          <VoicePace voiceIndex={voiceIndex} rows sheet />
          <div className="flex flex-col gap-label pt-label">
            <span aria-hidden className={STRIP_SHEET_LABEL}>
              {localized["sequencer-pattern-edit"]}
            </span>
            <PatternEdits voiceIndex={voiceIndex} sheet />
          </div>
          <div className="pt-label">
            <PresetsFoot reading={reading} reach={reach} />
          </div>
        </div>
      </Sheet>
      {/* after the Presets sheet, and so over it, not in it, where its rise
          would hold the list's fixed backdrop to it */}
      {listOpen && (
        <Sheet
          label={localized["sequencer-preset"]}
          voice={voiceIndex}
          title={localized["sequencer-preset"]}
          summary={current}
          closeLabel={localized["sequencer-preset-list-close"]}
          onClose={closeList}
          data-sheet="preset-list"
        >
          <span id={listLabel} hidden>
            {localized["sequencer-preset"]}
          </span>
          <PresetList
            sheet
            voiceIndex={voiceIndex}
            selected={readingId(reading)}
            // the list is where the voice's own preset is chosen, so it
            // shows the voice's own, not a playing step's
            labelledBy={listLabel}
            onPreview={NO_PREVIEW}
            onChoose={(preset) => {
              editor.applyRhythmPreset(voiceIndex, preset, dots)
              closeList()
            }}
          />
        </Sheet>
      )}
    </GearBlocksContext.Provider>
  )
}
