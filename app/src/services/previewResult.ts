import {
  type NoteCollision,
  noteCollisions,
  type StepDot,
  type StepNote,
  type StepPreview,
} from "@midiseq/core"

/**
 * Notes and their collision numbering are made and published as one
 * picture, with the dots the voices come to, which the lanes lay out against
 * the roll's time.
 */
export interface PreparedNotes {
  notes: StepNote[]
  collisions: NoteCollision[]
  dots: StepDot[]
}

export type PreparedStepPreview = StepPreview &
  PreparedNotes & {
    // A StepWork request id, or null for the empty picture before its first reply.
    revision: number | null
    roundId?: number
  }

/** Called by preview runners, never by React rendering or the player scheduler. */
export const prepareNotes = (
  notes: StepNote[],
  dots: StepDot[] = [],
): PreparedNotes => ({
  notes,
  collisions: noteCollisions(notes),
  dots,
})
