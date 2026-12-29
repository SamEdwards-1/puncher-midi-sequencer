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
import { Button, ButtonGroup, ToolbarButton } from "../ui/Button"
import { Dialog } from "../ui/Dialog"
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  PlayIcon,
  StopIcon,
} from "../ui/mdi"
import { Select } from "../ui/Select"
import { Stepper } from "../ui/Stepper"
import { Tooltip } from "../ui/Tooltip"
import { ChordPalette } from "./ChordPalette"
import {
  ProgressionList,
  progressionNameKey,
  progressionNumerals,
} from "./ProgressionList"
import { ProgressionScore } from "./ProgressionScore"
import { useProgressionAudition } from "./useProgressionAudition"
import "./chordDialog.css"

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
  <div className="flex min-w-0 flex-col gap-1 text-small text-fg-secondary">
    <span>{label}</span>
    {children}
  </div>
)

/**
 * The toolbar's chord button or a step's menu, which do the same thing:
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
  const [custom, setCustom] = useState(false)
  const [draft, setDraft] = useState<string[]>([])
  const [active, setActive] = useState(0)
  const preset = chordProgression(progression)
  const tokens = custom ? draft : (preset?.chords.split(" ") ?? [])
  const chords = tokens.map(parseChord)
  const add = (token: string) => {
    if (draft.length >= MAX_STEPS) return
    setDraft([...draft, token])
    setActive(draft.length)
  }
  const remove = () => {
    setDraft(draft.filter((_, index) => index !== active))
    setActive(Math.min(active, Math.max(0, draft.length - 2)))
  }
  const move = (offset: number) => {
    const to = active + offset
    const next = [...draft]
    next.splice(to, 0, ...next.splice(active, 1))
    setDraft(next)
    setActive(to)
  }
  const [defaults] = useState(() => chordImportDefaults(patch))
  const current = useStepSelection(patch.size)
  const [selection] = useState(current)
  const [tonic, setTonic] = useState(defaults.tonic)
  const [notesPerStep, setNotesPerStep] = useState(defaults.notesPerStep)
  const [voicing, setVoicing] = useState<ChordVoicing>(defaults.voicing)
  const [octave, setOctave] = useState(defaults.octave)

  const options: ChordImportOptions = {
    progression: custom ? chords : progression,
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
      feature="chord_progression"
      title={localized["sequencer-chord-import-title"]}
      closeLabel={localized["sequencer-export-cancel"]}
      onClose={onClose}
      large
      stacked
      footer={
        <>
          <div className="progression-placement">
            <p className="m-0 text-small" data-chord-place>
              {placement.removed.length > 0
                ? format("sequencer-chord-import-replaces", {
                    from: placement.removed[0] + 1,
                    to: placement.removed[placement.removed.length - 1] + 1,
                  })
                : placement.at === 0
                  ? localized["sequencer-chord-import-at-start"]
                  : format("sequencer-chord-import-after", {
                      step: placement.at,
                    })}
            </p>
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
          </div>
          <Button type="button" onClick={onClose}>
            <Localized name="sequencer-export-cancel" />
          </Button>
          <Button type="button" primary disabled={!plan?.fits} onClick={insert}>
            <Localized name="sequencer-chord-import-import" />
          </Button>
        </>
      }
    >
      <section className="progression-sidebar">
        <ButtonGroup
          aria-label={localized["sequencer-chord-import-progression"]}
          size="md"
          className="w-full"
        >
          <Button
            active={!custom}
            aria-pressed={!custom}
            className="flex-1 justify-center"
            onClick={() => setCustom(false)}
          >
            <Localized name="sequencer-presets" />
          </Button>
          <Button
            active={custom}
            aria-pressed={custom}
            className="flex-1 justify-center"
            onClick={() => setCustom(true)}
          >
            <Localized name="sequencer-preset-custom" />
          </Button>
        </ButtonGroup>
        <h3 id={listLabel} className="progression-label">
          <Localized
            name={
              custom
                ? "sequencer-chord-builder-palette"
                : "sequencer-chord-import-progression"
            }
          />
        </h3>
        {custom ? (
          <ChordPalette
            tonic={tonic}
            full={draft.length >= MAX_STEPS}
            onAdd={add}
          />
        ) : (
          <ProgressionList
            selected={progression}
            labelledBy={listLabel}
            spoken={spoken}
            onSelect={setProgression}
          />
        )}
      </section>
      <section className="progression-detail">
        <div className="progression-preview">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="progression-label">
                {format("sequencer-steps-count", { count: tokens.length })}
              </span>
              <h3 className="progression-name">
                {custom
                  ? localized["sequencer-chord-builder-custom"]
                  : localized[progressionNameKey(progression)]}
              </h3>
            </div>
            {progressionAudition && (
              <Tooltip content={offReason ?? playLabel}>
                <ToolbarButton
                  aria-label={playLabel}
                  active={audition.running}
                  stateInLabel
                  disabled={audition.disabled || !plan?.fits}
                  onClick={audition.running ? audition.stop : audition.play}
                >
                  {audition.running ? (
                    <StopIcon size={14} />
                  ) : (
                    <PlayIcon size={14} />
                  )}
                  {playLabel}
                </ToolbarButton>
              </Tooltip>
            )}
          </div>
          {plan ? (
            <ProgressionScore
              plan={plan}
              tokens={tokens}
              label={(index) =>
                format("sequencer-chord-import-step", {
                  step: plan.steps[index].step + 1,
                  chord: spokenChord(tonic, chords[index], format),
                })
              }
              sounding={audition.sounding}
              selected={custom ? active : null}
              off={
                offReason ??
                (!plan.fits
                  ? format("sequencer-chord-import-no-room", {
                      count: tokens.length,
                      room: MAX_STEPS - patch.size,
                    })
                  : undefined)
              }
              onChoose={
                !progressionAudition && !custom
                  ? undefined
                  : (index) => {
                      if (custom) setActive(index)
                      if (
                        progressionAudition &&
                        !audition.disabled &&
                        plan.fits
                      )
                        audition.soundChord(index)
                    }
              }
            />
          ) : (
            <div className="progression-empty">
              <p className="m-0 mb-3">
                <Localized name="sequencer-chord-builder-empty" />
              </p>
              {preset && (
                <Button
                  size="sm"
                  onClick={() => {
                    setDraft(preset.chords.split(" "))
                    setActive(0)
                  }}
                >
                  {format("sequencer-chord-builder-copy", {
                    name: localized[progressionNameKey(progression)],
                  })}
                </Button>
              )}
            </div>
          )}
          {custom && draft.length > 0 && (
            <div className="progression-edit">
              <span>
                {format("sequencer-step-number", {
                  step: placement.at + active + 1,
                })}
              </span>
              <Button
                size="sm"
                disabled={active === 0}
                onClick={() => move(-1)}
                aria-label={localized["sequencer-chord-builder-earlier"]}
                title={localized["sequencer-chord-builder-earlier"]}
              >
                <ChevronLeftIcon size={16} />
              </Button>
              <Button
                size="sm"
                disabled={active === draft.length - 1}
                onClick={() => move(1)}
                aria-label={localized["sequencer-chord-builder-later"]}
                title={localized["sequencer-chord-builder-later"]}
              >
                <ChevronRightIcon size={16} />
              </Button>
              <Button size="sm" onClick={remove}>
                <Localized name="sequencer-modulation-remove" />
              </Button>
            </div>
          )}
        </div>
        <div className="progression-fields">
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
              onChange={(event) =>
                setVoicing(event.target.value as ChordVoicing)
              }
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
        </div>
      </section>
    </Dialog>
  )
}
