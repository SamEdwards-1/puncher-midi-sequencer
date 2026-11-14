import {
  Chord,
  ChordImportOptions,
  ChordVoicing,
  chordImportDefaults,
  chordImportPlan,
  chordName,
  chordPlacement,
  chordProgression,
  MAX_STEPS,
  NOTES_PER_STEP,
  parseChord,
  progressionChords,
} from "@midiseq/core"
import { FC, ReactNode, useEffect, useId, useRef, useState } from "react"
import { usePatchEditor } from "../../actions/patch"
import { usePatch } from "../../hooks/usePatch"
import { useStepSelection } from "../../hooks/useSequencerView"
import {
  Format,
  LocalizationKey,
  Localized,
  useFormat,
  useLocalization,
} from "../../localize/useLocalization"
import { usePlatformUI } from "../../platform/PlatformUI"
import { scaleLabel, TONICS } from "../../theory/scales"
import { Button, ToolbarButton } from "../ui/Button"
import { cn } from "../ui/cn"
import { Dialog } from "../ui/Dialog"
import { PlayIcon, StopIcon } from "../ui/mdi"
import { Select } from "../ui/Select"
import { Stepper } from "../ui/Stepper"
import { Tooltip } from "../ui/Tooltip"
import {
  ProgressionList,
  progressionNameKey,
  progressionNumerals,
} from "./ProgressionList"
import { useProgressionAudition } from "./useProgressionAudition"

const MIN_OCTAVE = 2
const MAX_OCTAVE = 6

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

// its own component because #481 makes it a button that sounds the chord;
// without an audition (the plug-in, PlatformUI's progressionAudition) it
// only shows the chord
const ChordCell: FC<{
  number: number
  name: string
  label: string
  sounding: boolean
  // why it can't be pressed, if it can't
  off?: string
  onSound?: () => void
}> = ({ number, name, label, sounding, off, onSound }) => (
  <li>
    {onSound === undefined ? (
      <span
        aria-label={label}
        role="img"
        className="flex min-h-11 min-w-12 flex-col items-center rounded-sm bg-highlight px-2 py-1 text-fg"
      >
        <span className="text-tiny text-fg-tertiary">{number}</span>
        <span dir="ltr" className="text-body" data-chord-name>
          {name}
        </span>
      </span>
    ) : (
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
            ? "bg-theme font-semibold text-on-surface ring-2 ring-fg ring-inset"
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
    )}
  </li>
)

/**
 * File → Insert chord progression… or a step's menu, which do the same thing:
 * pick a progression, a key and how it sounds, see what it will do, and insert
 * it as one undo (#478, #505). Where it goes follows the selection, see
 * chordCommands. The selection and defaults are read once, on opening. What it
 * shows comes from `chordImportPlan`, the same plan the insert follows, so the
 * summary can't disagree with the result.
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
  const [defaults] = useState(() => chordImportDefaults(patch))
  const current = useStepSelection(patch.size)
  const [selection] = useState(current)
  const [tonic, setTonic] = useState(defaults.tonic)
  const [notesPerStep, setNotesPerStep] = useState(defaults.notesPerStep)
  const [voicing, setVoicing] = useState<ChordVoicing>(defaults.voicing)
  const [octave, setOctave] = useState(defaults.octave)

  const options: ChordImportOptions = {
    progression,
    tonic,
    selection,
    notesPerStep,
    voicing,
    octave,
  }
  const plan = chordImportPlan(patch, options)
  const audition = useProgressionAudition(options)
  const { progressionAudition } = usePlatformUI()
  const offReason = audition.disabled
    ? localized["sequencer-chord-import-off-playing"]
    : undefined
  const found = chordProgression(progression)
  const chords = found === undefined ? [] : progressionChords(found)
  const placement = chordPlacement(patch, selection)
  const playLabel =
    localized[
      audition.running
        ? "sequencer-chord-import-stop"
        : "sequencer-chord-import-play"
    ]

  const insert = () => {
    if (plan === null || !plan.fits) return
    importChordProgression(options)
    onClose()
  }
  const latestInsert = useRef(insert)
  latestInsert.current = insert
  // Enter anywhere in the dialog inserts, list included. A button keeps its own
  // Enter, and a list open in a field has used it (preventDefault). Run after
  // this event so a stepper's typed value, committed by the same Enter, counts.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as Element | null
      if (
        event.key !== "Enter" ||
        event.repeat ||
        event.isComposing ||
        event.defaultPrevented ||
        target?.closest("button, a") ||
        !target?.closest("[role=dialog]")
      )
        return
      queueMicrotask(() => latestInsert.current())
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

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
            disabled={plan?.fits === false}
            onClick={insert}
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
          onSelect={setProgression}
        />
      </section>
      <section className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-y-auto">
        <div className="flex items-center gap-3">
          <ol
            className="m-0 flex min-w-0 flex-1 list-none flex-wrap gap-1 p-1"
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
                onSound={
                  progressionAudition
                    ? () => audition.soundChord(index)
                    : undefined
                }
              />
            ))}
          </ol>
          {/* Play as the transport bar's compact one is: its icon alone, named
              for screen readers; title carries why it's off while playing */}
          {progressionAudition && (
            <Tooltip content={offReason ?? playLabel}>
              <ToolbarButton
                type="button"
                round
                aria-label={playLabel}
                active={audition.running}
                stateInLabel
                disabled={audition.disabled}
                onClick={audition.running ? audition.stop : audition.play}
              >
                {audition.running ? (
                  <StopIcon size={16} />
                ) : (
                  <PlayIcon size={16} />
                )}
              </ToolbarButton>
            </Tooltip>
          )}
        </div>
        <output
          className="flex flex-col gap-[0.1rem] text-small text-fg-secondary"
          data-chord-summary
        >
          {plan !== null && (
            <>
              {!plan.fits && (
                <p className="m-0 text-error" data-chord-no-room>
                  {format("sequencer-chord-import-no-room", {
                    count: plan.steps.length,
                    room: MAX_STEPS - patch.size,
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
              {/* never a line saying the sequence grows, by the user's call on #509 */}
              {plan.fits && plan.size <= patch.size && (
                <p className="m-0">
                  {format(
                    plan.size < patch.size
                      ? "sequencer-chord-import-shrinks"
                      : "sequencer-chord-import-stays",
                    { count: plan.size },
                  )}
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
        <p className="m-0 text-small" data-chord-place>
          {placement.removed.length > 0
            ? format("sequencer-chord-import-replaces", {
                from: placement.removed[0] + 1,
                to: placement.removed[placement.removed.length - 1] + 1,
              })
            : placement.at === 0
              ? localized["sequencer-chord-import-at-start"]
              : format("sequencer-chord-import-after", { step: placement.at })}
        </p>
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
      </section>
    </Dialog>
  )
}
