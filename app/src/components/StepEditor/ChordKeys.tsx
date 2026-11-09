import { chordOfNotes, pitchClassName } from "@midiseq/core"
import { FC } from "react"
import { useLocalization } from "../../localize/useLocalization"
import { OctaveKeys } from "../Scale/OctaveKeys"

/** What the chord diagram names `notes`: the chord, or None with no notes. */
export const useChordLabel = (notes: readonly number[]) => {
  const localized = useLocalization()
  return chordOfNotes(notes)?.name ?? localized["sequencer-step-chord-none"]
}

/**
 * The step editor's chord diagram (#521): the key diagram's octave of
 * keyboard (OctaveKeys) with the pitch classes of `notes` lit and the
 * chord's root dotted, named as "Am: A C E". With no notes it is greyed with
 * none lit, kept in place so the editor beside it doesn't move.
 */
export const ChordKeys: FC<{ notes: readonly number[] }> = ({ notes }) => {
  const chord = chordOfNotes(notes)
  const name = useChordLabel(notes)
  const spelled = chord?.pitches.map(pitchClassName).join(" ") ?? ""
  return (
    <OctaveKeys
      data-chord-keys
      lit={(pitch) => chord?.pitches.includes(pitch) ?? false}
      mark={chord?.root ?? null}
      muted={chord === null}
      // a name that is itself the notes (one note, no chord) says them once
      label={spelled === "" || spelled === name ? name : `${name}: ${spelled}`}
    />
  )
}
