import {
  Chord,
  ChordImportOptions,
  ChordVoicing,
  chordImportPlan,
  chordImportStepLimit,
  chordName,
  chordProgression,
  firstFreeStep,
  NOTES_PER_STEP,
  PaceId,
  PatchJSON,
  parseChord,
  progressionChords,
} from "@midiseq/core"
import { FC, ReactNode, useId, useMemo, useState } from "react"
import { usePatchEditor } from "../../actions/patch"
import { usePatch } from "../../hooks/usePatch"
import {
  Format,
  LocalizationKey,
  Localized,
  useFormat,
  useLocalization,
} from "../../localize/useLocalization"
import { scaleLabel, TONICS } from "../../theory/scales"
import { Button } from "../ui/Button"
import { Checkbox } from "../ui/Checkbox"
import { ComboBox } from "../ui/ComboBox"
import { cn } from "../ui/cn"
import { Dialog } from "../ui/Dialog"
import { paceLabel, paceOptions } from "../ui/PaceIcon"
import { Select } from "../ui/Select"
import { Stepper } from "../ui/Stepper"
import {
  ProgressionList,
  progressionNameKey,
  progressionNumerals,
} from "./ProgressionList"
import { useProgressionAudition } from "./useProgressionAudition"

const MIN_OCTAVE = 2
const MAX_OCTAVE = 6
const OFFERED_PACES: PaceId[] = ["2bar", "1bar", "2nd", "4th", "8th"]

// hidden steps don't count: they play no part until the sequence grows
const holdsNotes = (patch: PatchJSON) =>
  patch.steps.slice(0, patch.size).some(({ notes }) => notes.length > 0)

// "A minor": a chord's plain root name, then its type as it is said aloud
const spokenChord = (tonic: number, chord: Chord, say: Format) =>
  `${chordName(tonic, { ...chord, quality: "major" })} ${say(
    `sequencer-chord-quality-${chord.quality}` as LocalizationKey,
  )}`

const Row: FC<{ label: string; children: ReactNode }> = ({
  label,
  children,
}) => (
  <div className="grid grid-cols-[7rem_minmax(0,1fr)] items-center gap-3 text-small">
    <span>{label}</span>
    {children}
  </div>
)

// its own component because #481 makes it a button that sounds the chord
const ChordCell: FC<{
  number: number
  name: string
  label: string
  sounding: boolean
  // why it can't be pressed, if it can't
  off?: string
  onSound: () => void
}> = ({ number, name, label, sounding, off, onSound }) => (
  <li>
    <button
      type="button"
      aria-label={label}
      // the strip's selected state: a ring and weight as well as the colour
      aria-current={sounding ? "true" : undefined}
      disabled={off !== undefined}
      title={off}
      className={cn(
        "flex min-h-11 min-w-12 flex-col items-center rounded-sm px-2 py-1 disabled:opacity-60",
        sounding
          ? "bg-theme font-semibold text-on-surface ring-2 ring-fg"
          : "bg-highlight text-fg",
      )}
      onClick={onSound}
    >
      <span className={cn("text-tiny", !sounding && "text-fg-tertiary")}>
        {number}
      </span>
      <span dir="ltr" className="text-body" data-chord-name>
        {name}
      </span>
    </button>
  </li>
)

/**
 * File → Import chord progression…: pick a progression, a key and how it lands,
 * see what it will do, and import it as one undo (#478). Its defaults are
 * worked out once, on opening. What it shows comes from `chordImportPlan`, the
 * same plan the import follows, so the summary can't disagree with the result.
 */
export const ChordProgressionDialog: FC<{ onClose: () => void }> = ({
  onClose,
}) => {
  const localized = useLocalization()
  const format = useFormat()
  const patch = usePatch()
  const { importChordProgression } = usePatchEditor()
  const listLabel = useId()

  const [progression, setProgression] = useState("pop-axis")
  const length = (id: string) => {
    const found = chordProgression(id)
    return found === undefined ? 0 : progressionChords(found).length
  }
  const [tonic, setTonic] = useState(() => patch.scale?.tonic ?? 0)
  const [fromStep, setFromStep] = useState(() =>
    Math.min(
      firstFreeStep(patch),
      chordImportStepLimit(patch, length(progression)),
    ),
  )
  const [notesPerStep, setNotesPerStep] = useState(() =>
    Math.min(NOTES_PER_STEP, patch.maxNotesPerStep),
  )
  const [voicing, setVoicing] = useState<ChordVoicing>("smooth")
  const [octave, setOctave] = useState(4)
  const [pace, setPace] = useState<PaceId>(() =>
    holdsNotes(patch) ? patch.pace : "1bar",
  )
  const [wholeChord, setWholeChord] = useState(() => !holdsNotes(patch))

  const options: ChordImportOptions = {
    progression,
    tonic,
    fromStep,
    notesPerStep,
    voicing,
    octave,
    pace,
    wholeChord,
  }
  const plan = chordImportPlan(patch, options)
  const audition = useProgressionAudition(options)
  const offReason = audition.disabled
    ? localized["sequencer-chord-import-off-playing"]
    : undefined
  const found = chordProgression(progression)
  const chords = found === undefined ? [] : progressionChords(found)
  const limit = chordImportStepLimit(patch, length(progression))

  // what the patch's pace was on opening stays offered, whatever is chosen
  const [openingPace] = useState(patch.pace)
  const paces = useMemo(
    () =>
      paceOptions(format).filter(
        ({ value }) => OFFERED_PACES.includes(value) || value === openingPace,
      ),
    [format, openingPace],
  )

  const spoken = (id: string) => {
    const found = chordProgression(id)
    if (found === undefined) return id
    return format("sequencer-chord-import-option-name", {
      name: localized[progressionNameKey(id)],
      numerals: progressionNumerals(found.chords),
      chords: found.chords
        .split(" ")
        .map((text) => spokenChord(tonic, parseChord(text), format))
        .join(", "),
    })
  }

  return (
    <Dialog
      title={localized["sequencer-chord-import-title"]}
      closeLabel={localized["sequencer-export-cancel"]}
      onClose={onClose}
      large
      stacked
      footer={
        <>
          <Button type="button" onClick={onClose}>
            <Localized name="sequencer-export-cancel" />
          </Button>
          <Button
            type="button"
            primary
            onClick={() => {
              importChordProgression(options)
              onClose()
            }}
          >
            <Localized name="sequencer-chord-import-import" />
          </Button>
        </>
      }
    >
      <section className="flex max-h-[30dvh] min-h-[8rem] min-w-0 flex-col gap-1 sm:max-h-none sm:flex-1">
        <h3
          id={listLabel}
          className="m-0 text-small font-normal text-fg-secondary"
        >
          <Localized name="sequencer-chord-import-progression" />
        </h3>
        <ProgressionList
          selected={progression}
          labelledBy={listLabel}
          spoken={spoken}
          onSelect={(id) => {
            setProgression(id)
            setFromStep((from) =>
              Math.min(from, chordImportStepLimit(patch, length(id))),
            )
          }}
        />
      </section>
      <section className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-y-auto">
        <div className="flex items-start gap-3">
          <ol
            className="m-0 flex min-w-0 flex-1 list-none flex-wrap gap-1 p-0"
            data-chord-strip
          >
            {plan?.steps.map(({ step, name }, index) => (
              <ChordCell
                key={step}
                number={index + 1}
                name={name}
                label={format("sequencer-chord-import-step", {
                  step: index + 1,
                  chord: spokenChord(tonic, chords[index], format),
                })}
                sounding={audition.sounding === index}
                off={offReason}
                onSound={() => audition.soundChord(index)}
              />
            ))}
          </ol>
          <Button
            type="button"
            disabled={audition.disabled}
            title={offReason}
            onClick={audition.running ? audition.stop : audition.play}
          >
            <Localized
              name={
                audition.running
                  ? "sequencer-chord-import-stop"
                  : "sequencer-chord-import-play"
              }
            />
          </Button>
        </div>
        <output
          className="flex flex-col gap-[0.1rem] text-small text-fg-secondary"
          data-chord-summary
        >
          {plan !== null && (
            <>
              <p className="m-0">
                {format("sequencer-chord-import-summary", {
                  from: plan.steps[0].step + 1,
                  to: plan.steps[plan.steps.length - 1].step + 1,
                  notes: notesPerStep,
                  pace: paceLabel(format, pace),
                })}
              </p>
              {plan.replaces > 0 && (
                <p className="m-0">
                  {format("sequencer-chord-import-replaces", {
                    count: plan.replaces,
                  })}
                </p>
              )}
              {plan.scaleChanges && (
                <p className="m-0">
                  {plan.scale === null
                    ? localized["sequencer-chord-import-scale-cleared"]
                    : format("sequencer-chord-import-scale-becomes", {
                        scale: scaleLabel(plan.scale, format),
                      })}
                </p>
              )}
              {plan.size > patch.size && (
                <p className="m-0">
                  {format("sequencer-chord-import-grows", {
                    count: plan.size,
                  })}
                </p>
              )}
            </>
          )}
        </output>
        <Row label={localized["sequencer-chord-import-key"]}>
          <Select
            aria-label={localized["sequencer-chord-import-key"]}
            value={tonic}
            onChange={(event) => setTonic(Number(event.target.value))}
          >
            {TONICS.map((name, pitch) => (
              <option key={name} value={pitch}>
                {name}
              </option>
            ))}
          </Select>
        </Row>
        <Row label={localized["sequencer-import-from-step"]}>
          <Stepper
            label={localized["sequencer-import-from-step"]}
            value={fromStep + 1}
            min={1}
            max={limit + 1}
            onChange={(value) => setFromStep(value - 1)}
          />
        </Row>
        <Row label={localized["sequencer-import-notes-per-step"]}>
          <Stepper
            label={localized["sequencer-import-notes-per-step"]}
            value={notesPerStep}
            min={1}
            max={NOTES_PER_STEP}
            onChange={setNotesPerStep}
          />
        </Row>
        <Row label={localized["sequencer-chord-import-voicing"]}>
          <Select
            aria-label={localized["sequencer-chord-import-voicing"]}
            value={voicing}
            onChange={(event) => setVoicing(event.target.value as ChordVoicing)}
          >
            <option value="smooth">
              {localized["sequencer-chord-import-voicing-smooth"]}
            </option>
            <option value="root">
              {localized["sequencer-chord-import-voicing-root"]}
            </option>
          </Select>
        </Row>
        <Row label={localized["sequencer-chord-import-octave"]}>
          <Stepper
            label={localized["sequencer-chord-import-octave"]}
            value={octave}
            min={MIN_OCTAVE}
            max={MAX_OCTAVE}
            onChange={setOctave}
          />
        </Row>
        <Row label={localized["sequencer-chord-import-lasts"]}>
          <ComboBox
            aria-label={localized["sequencer-chord-import-lasts"]}
            value={pace}
            options={paces}
            onChange={setPace}
          />
        </Row>
        <Checkbox
          label={localized["sequencer-chord-import-whole-chord"]}
          checked={wholeChord}
          onChange={setWholeChord}
        />
      </section>
    </Dialog>
  )
}
