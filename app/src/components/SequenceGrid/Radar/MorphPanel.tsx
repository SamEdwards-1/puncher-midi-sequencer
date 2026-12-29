import { chordOfNotes, inScale, noteNumberToName } from "@midiseq/core"
import { Fragment } from "react"
import { useFormat, useLocalization } from "../../../localize/useLocalization"
import { Button, ToolbarButton } from "../../ui/Button"
import { AlertIcon, PlayIcon } from "../../ui/mdi"
import { Stepper } from "../../ui/Stepper"
import { LabeledToggle } from "../../ui/Toggle"
import { MiniRoll, pitchColor } from "./shared/MiniRoll"
import { contextFor, displayScore } from "./shared/metrics"

import type { MorphEditor } from "./useMorph"

type Props = {
  editor: MorphEditor
  selected: number
  onHear: (() => void) | null
}

export function MorphPanel({ editor, selected, onHear }: Props) {
  const text = useLocalization()
  const format = useFormat()
  const { metric, steps, original, changed, active, candidate } = editor
  const notes = steps[selected]
  const {
    locks,
    context: { jump, successor },
    comparingJump,
  } = editor
  const options = editor.options[selected]
  const value = metric.score(contextFor(steps, selected, candidate))
  const position = options.findIndex((o) => o.value === value)
  const scale = candidate.scale
  const pitch = (note: number) => {
    const label = noteNumberToName(note)
    if (!scale || inScale(scale, note)) return label
    const warning = text["sequencer-step-out-of-scale"]
    return (
      <span
        className="inline-flex items-center gap-0.5 text-error"
        title={warning}
      >
        {label}
        <AlertIcon size={14} role="img" aria-label={warning} />
      </span>
    )
  }
  const name = (pitches: readonly number[]) => chordOfNotes(pitches)?.name
  const chord = name(notes) ?? "—"
  const previous = changed ? name(original[selected]) : undefined
  const compare = previous && previous !== chord
  const previousPitches = changed
    ? original[selected].map(noteNumberToName).join(" ")
    : undefined
  const label = text[metric.label]
  const destination = (i: number) =>
    [
      String(i + 1).padStart(2, "0"),
      name(steps[i]),
      ...steps[i].map(noteNumberToName),
    ].join(" ")
  return (
    <section className="morph-panel grid gap-1.5 text-small">
      <div className="radar-heading flex min-w-0 items-center gap-x-strip">
        <span className="shrink-0 text-small text-fg-secondary">
          {format("sequencer-step-number", {
            step: String(selected + 1).padStart(2, "0"),
          })}
        </span>
        <strong
          className="flex h-7 min-w-0 flex-wrap-reverse content-end overflow-hidden text-lg leading-7 text-fg"
          dir="ltr"
          title={compare ? `${previous} → ${chord}` : chord}
        >
          {/* If the pair doesn't fit, the last line (the draft) stays visible. */}
          {compare && (
            <span className="whitespace-pre text-sm leading-7 text-fg-secondary">
              {`${previous} → `}
            </span>
          )}
          <span className="truncate">{chord}</span>
        </strong>
        <ToolbarButton
          className="ms-auto"
          type="button"
          disabled={!onHear || !notes.length}
          onClick={() => onHear?.()}
        >
          <PlayIcon size={16} />
          {text["motion-hear"]}
        </ToolbarButton>
      </div>
      <div
        className="morph-pitches font-mono text-body"
        aria-live="polite"
        dir="ltr"
      >
        {previousPitches && (
          <del
            className="truncate text-fg-secondary text-small"
            title={previousPitches}
          >
            {previousPitches}
          </del>
        )}
        <div className="min-w-0 overflow-x-auto whitespace-nowrap pb-1 [scrollbar-width:none]">
          {notes.map((note, i) => (
            <Fragment key={note}>
              {i > 0 && " "}
              <span
                className="mini-pitch"
                style={{ borderBottom: `2px solid ${pitchColor(note)}` }}
              >
                {pitch(note)}
              </span>
            </Fragment>
          ))}
        </div>
      </div>
      <div className="morph-adjust flex flex-wrap items-center justify-between gap-2">
        {active && options.length > 1 && position >= 0 ? (
          <div className="min-w-40 flex-1">
            <Stepper
              label={label}
              inlineLabel={label}
              min={0}
              max={options.length - 1}
              value={position}
              format={(index) => displayScore(metric, options[index].value)}
              onChange={(index) => editor.preview(selected, options[index])}
            />
          </div>
        ) : (
          <span>
            {label} <b>{displayScore(metric, value)}</b>
          </span>
        )}
        <span className="text-fg-secondary">{text[metric.unit]}</span>
      </div>
      {(!active || options.length <= 1) && (
        <p className="text-small text-fg-secondary">
          {!active
            ? text[
                candidate.steps[selected].state === "normal"
                  ? "morph-busy"
                  : "wheel-stopped"
              ]
            : value === null
              ? text[metric.unavailable ?? "wheel-gap"]
              : locks.bass
                ? text["wheel-bass-block"]
                : locks.pitches
                  ? text["wheel-pitches-block"]
                  : text["morph-none"]}
        </p>
      )}
      <div className="wheel-locks flex flex-wrap items-center gap-x-4 gap-y-1">
        <LabeledToggle
          className="min-h-7 flex-row-reverse"
          disabled={!active}
          checked={locks.bass}
          label={text["wheel-bass"]}
          onChange={(bass) => editor.changeLocks({ ...locks, bass })}
        />
        <LabeledToggle
          className="min-h-7 flex-row-reverse"
          disabled={!active}
          checked={locks.pitches}
          label={text["wheel-pitches"]}
          onChange={(pitches) => editor.changeLocks({ ...locks, pitches })}
        />
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {changed && (
          <Button size="sm" onClick={editor.cancel}>
            {text["sequencer-export-cancel"]}
          </Button>
        )}
        <Button
          size="sm"
          primary
          className="ms-auto"
          disabled={!changed}
          onClick={editor.apply}
        >
          {text["morph-apply"]}
        </Button>
      </div>
      {jump !== null && (
        <div className="wheel-compare flex flex-wrap items-center gap-1">
          <Button
            size="sm"
            type="button"
            aria-pressed={comparingJump}
            onClick={editor.toggleJump}
          >
            {comparingJump
              ? text["sequencer-next-step"]
              : format("wheel-preview", {
                  step: String(jump + 1).padStart(2, "0"),
                })}
          </Button>
          <span dir="ltr">{destination(comparingJump ? successor : jump)}</span>
        </div>
      )}
      <MiniRoll key={selected} editor={editor} selected={selected} />
    </section>
  )
}
