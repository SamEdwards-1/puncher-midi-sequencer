import { chordOfNotes, pitchClassName, ScaleJSON } from "@midiseq/core"
import { FC } from "react"
import { useLocalization } from "../../localize/useLocalization"
import { OctaveKeys } from "../Scale/OctaveKeys"

// a gutter's label, over its value
const LABEL = "text-tiny uppercase tracking-[0.06em] text-fg-tertiary"
const LABELLED = "m-0 text-small font-semibold text-fg"

/** The selected step’s stored chord and note count beside its editable notes. */
export const ChordKeys: FC<{
  notes: readonly number[]
  scale: ScaleJSON | null
  noteCount: string
}> = ({ notes, scale, noteCount }) => {
  const localized = useLocalization()
  const chord = chordOfNotes(notes)
  const name = chord?.name ?? localized["sequencer-step-chord-none"]
  const spelled = chord?.pitches.map(pitchClassName).join(" ")
  return (
    <div className="flex flex-col items-start gap-strip border-e border-divider px-panel py-strip @min-[36rem]:flex-row">
      <OctaveKeys
        data-chord-keys
        pitches={chord?.pitches ?? []}
        declared={scale}
        mark={chord?.root ?? null}
        muted={chord === null}
        label={spelled && spelled !== name ? `${name}: ${spelled}` : name}
      />
      <dl className="m-0 flex flex-col gap-label">
        <dt className={LABEL}>{localized["sequencer-step-notes"]}</dt>
        <dd className={LABELLED} data-note-count>
          {noteCount}
        </dd>
        <dt className={LABEL}>{localized["sequencer-step-chord"]}</dt>
        <dd className={LABELLED} dir="auto">
          {name}
        </dd>
      </dl>
    </div>
  )
}
