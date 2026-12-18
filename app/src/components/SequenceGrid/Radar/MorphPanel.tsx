import { chordOfNotes, inScale, noteNumberToName } from "@midiseq/core"
import { Fragment } from "react"
import { useFormat, useLocalization } from "../../../localize/useLocalization"
import { Button, ToolbarButton } from "../../ui/Button"
import { AlertIcon, PlayIcon } from "../../ui/mdi"
import { Stepper } from "../../ui/Stepper"
import { measure, tension } from "./morph"
import { motionInto } from "./motion"
import type { MorphEditor } from "./useMorph"

type Props = {
  editor: MorphEditor
  selected: number
  onHear: ((single?: boolean) => void) | null
}

export function MorphPanel({ editor, selected, onHear }: Props) {
  const text = useLocalization()
  const format = useFormat()
  const { metric, steps, original, changed, active, candidate } = editor
  const notes = steps[selected]
  const previous = steps[(selected + steps.length - 1) % steps.length]
  const motion = motionInto(steps, selected)
  const options = editor.options[selected]
  const value = measure(previous, notes, metric)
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
  const movement = metric === "movement"
  const label = movement ? text["morph-movement"] : text["morph-tension"]
  return (
    <section className="morph-panel grid gap-1.5 text-small">
      <div className="radar-heading flex min-w-0 flex-wrap items-center gap-x-strip gap-y-1">
        <span className="text-small text-fg-secondary">
          {format("sequencer-step-number", {
            step: String(selected + 1).padStart(2, "0"),
          })}
        </span>
        <strong className="text-lg text-fg" dir="ltr">
          {changed && name(original[selected]) !== name(notes) && (
            <>{name(original[selected])} → </>
          )}
          {name(notes) ?? "—"}
        </strong>
        <ToolbarButton
          className="ms-auto"
          type="button"
          disabled={!onHear || !notes.length}
          onClick={() => onHear?.(!motion)}
        >
          <PlayIcon size={16} />
          {!motion
            ? format("sequencer-preview-step", { step: selected + 1 })
            : text["motion-hear"]}
        </ToolbarButton>
      </div>
      <div
        className="morph-pitches font-mono text-body"
        aria-live="polite"
        dir="ltr"
      >
        {changed && (
          <del className="text-fg-secondary text-small">
            {original[selected].map(noteNumberToName).join(" ")}
          </del>
        )}
        <div>
          {notes.map((note, i) => (
            <Fragment key={note}>
              {i > 0 && " "}
              {pitch(note)}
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
              format={(index) => String(options[index].value)}
              onChange={(index) => editor.preview(selected, options[index])}
            />
          </div>
        ) : (
          <span>
            {label} <b>{value ?? "—"}</b>
          </span>
        )}
        <span className="text-fg-secondary">
          {movement ? text["morph-tension"] : text["morph-movement"]}{" "}
          <b className="font-mono text-fg">
            {(movement ? tension(notes) : motion?.total) ?? "—"}
          </b>
        </span>
      </div>
      <p className="text-small text-fg-secondary">
        {!active
          ? text["morph-busy"]
          : options.length > 1
            ? movement
              ? text["morph-voice"]
              : text["morph-harmony"]
            : text["morph-none"]}
      </p>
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
      {notes.length > 0 && (
        <div className="morph-neighbors">
          <p className="text-small text-fg-secondary">
            {text["morph-neighbors"]}
          </p>
          <div className="morph-lattice" dir="ltr">
            {notes.map((note, i) => {
              const neighbor = (delta: number) => {
                const target = note + delta
                if (target < 0 || target > 127 || notes.includes(target))
                  return <span />
                const moved = [...notes]
                moved[i] = target
                const chord = chordOfNotes(moved)
                const label = noteNumberToName(target)
                const description = `${noteNumberToName(note)} → ${label}${chord?.type ? " · " + chord.name : ""}`
                return (
                  <Button
                    size="sm"
                    type="button"
                    disabled={!active}
                    title={description}
                    aria-label={description}
                    onClick={() => editor.moveNote(moved)}
                  >
                    <span>
                      {delta < 0 ? "− " : "+ "}
                      {label}
                    </span>
                    {chord?.type && <b>{chord.name}</b>}
                  </Button>
                )
              }
              return (
                // biome-ignore lint/suspicious/noArrayIndexKey: The slot stays focused when its pitch changes.
                <div className="morph-row" key={i}>
                  {neighbor(-1)}
                  <span>{pitch(note)}</span>
                  {neighbor(1)}
                </div>
              )
            })}
          </div>
        </div>
      )}
    </section>
  )
}
