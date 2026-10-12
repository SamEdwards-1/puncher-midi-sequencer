import {
  type NoteCollision,
  noteCollisions,
  type StepNote,
  type StepPreview,
} from "@midiseq/core"

/** Notes and their collision numbering are made and published as one picture. */
export interface PreparedNotes {
  notes: StepNote[]
  collisions: NoteCollision[]
}

export type PreparedStepPreview = StepPreview &
  PreparedNotes & {
    // A StepWork request id, or null for the empty picture before its first reply.
    revision: number | null
    roundId?: number
  }

/** Called by preview runners, never by React rendering or the player scheduler. */
export const prepareNotes = (notes: StepNote[]): PreparedNotes => ({
  notes,
  collisions: noteCollisions(notes),
})
