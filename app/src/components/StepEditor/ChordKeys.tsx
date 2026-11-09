import { chordOfNotes, pitchClassName, StepIndex } from "@midiseq/core"
import { comparer } from "mobx"
import { FC } from "react"
import { useMobxSelector } from "../../hooks/useMobxSelector"
import { useStepPreview } from "../../hooks/useStepPreview"
import { useStores } from "../../hooks/useStores"
import { useLocalization } from "../../localize/useLocalization"
import { OctaveKeys } from "../Scale/OctaveKeys"

// a gutter's label, over its value
const LABEL = "text-tiny uppercase tracking-[0.06em] text-fg-tertiary"
const LABELLED = "m-0 text-small font-semibold text-fg"

/** The sounding chord and the stored note count beside the editor's note rows. */
export const ChordKeys: FC<{ step: StepIndex; noteCount: string }> = ({
  step,
  noteCount,
}) => {
  const localized = useLocalization()
  const { player } = useStores()
  const preview = useStepPreview(step)
  const notes = useMobxSelector(
    () =>
      preview.notes
        .filter((note) => player.isVoiceAudible(note.voice))
        .map((note) => note.note),
    [player, preview.notes],
    comparer.shallow,
  )
  const chord = chordOfNotes(notes)
  const name =
    chord?.name ??
    localized[
      preview.status === undefined
        ? "sequencer-step-chord-none"
        : (`sequencer-preview-${preview.status}` as const)
    ]
  const spelled = chord?.pitches.map(pitchClassName).join(" ")
  return (
    <div className="flex flex-col items-start gap-strip border-e border-divider px-panel py-strip @min-[36rem]:flex-row">
      <OctaveKeys
        data-chord-keys
        // The outline contrasts with the accent even when an adjacent key does not.
        className="[&_[data-lit=true]>rect]:stroke-2 [&_[data-lit=true]>rect]:stroke-on-surface"
        aria-busy={preview.status === "pending"}
        lit={(pitch) => chord?.pitches.includes(pitch) ?? false}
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
