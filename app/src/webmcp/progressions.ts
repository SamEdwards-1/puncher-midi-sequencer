/**
 * Chord progressions as WebMCP tools. An import is the same patch command the
 * dialog runs (importChordProgression in @midiseq/core), from the same defaults
 * (chordImportDefaults), so a call and a click leave a patch alike, as one entry
 * in the undo history. Refusals happen before anything changes.
 */
import {
  CHORD_PROGRESSIONS,
  ChordImportOptions,
  ChordProgression,
  ChordVoicing,
  chordImportDefaults,
  chordImportPlan,
  chordImportStepLimit,
  chordProgression,
  importChordProgression,
  MAX_STEPS,
  NOTES_PER_STEP,
  noteNumberToName,
  progressionChords,
} from "@midiseq/core"
import { formatInPage, LocalizationKey } from "../localize/messages"
import { scaleLabel } from "../theory/scales"
import {
  InputError,
  PACE_NAMES,
  readBoolean,
  readNumber,
  readPace,
  readTonicName,
} from "./input"
import {
  boolean,
  integer,
  NO_INPUT,
  object,
  oneOf,
  PACE_HINT,
  present,
  ToolContext,
  text,
  tool,
} from "./tool"

const VOICINGS: ChordVoicing[] = ["smooth", "root"]

const NOTATION =
  "Chords are separated by spaces. Each is an optional b or #, a Roman numeral, then an optional type. The numeral counts semitones from the major scale whatever the progression's mode, so bVI is 8 above the key note in major and minor alike. Upper case is major and lower case minor. The types are 7 (a dominant seventh on upper case, a minor seventh on lower), maj7, m7b5 (half-diminished), o (diminished) and sus4. Each chord takes one step, so one written twice lasts twice as long"

const IMPORT = object(
  {
    progression: text(
      "The progression's id, as list_chord_progressions gives it: pop-axis, twelve-bar",
    ),
    key: text(
      "The key note, a note name without an octave, such as C#; the patch's tonic, or C, unless given",
    ),
    from_step: integer(
      "The step the first chord goes on, from 1; no further than the step after the sequence's last, and where the whole progression still fits. The step after the last holding notes unless given",
      1,
      MAX_STEPS,
    ),
    notes_per_step: integer(
      "How many different notes each chord has, which becomes the patch's Notes per step; the patch's unless given",
      1,
      NOTES_PER_STEP,
    ),
    voicing: oneOf(
      VOICINGS,
      "smooth takes each chord in the inversion moving least from the one before; root keeps every chord in root position. smooth unless given",
    ),
    octave: integer(
      "The key note's octave, C4 being middle C; 4 unless given",
      2,
      6,
    ),
    pace: text(
      `How long each chord lasts, one of ${PACE_NAMES.join(", ")} (${PACE_HINT}), which becomes the whole sequence's pace; 1bar if no step holds notes, else the patch's, unless given`,
    ),
    whole_chord: boolean(
      "Whether to turn on voices 1 up to the number of notes, each with the Nth rule, so each plays its own note. True if no step holds notes, else false, unless given",
    ),
  },
  ["progression"],
)

const readProgression = (value: unknown): ChordProgression => {
  const id = typeof value === "string" ? value.trim().toLowerCase() : value
  const found = typeof id === "string" ? chordProgression(id) : undefined
  if (found === undefined) {
    throw new InputError(
      `progression can't be ${JSON.stringify(value)}; it is one of ${CHORD_PROGRESSIONS.map(
        ({ id }) => id,
      ).join(", ")}`,
    )
  }
  return found
}

const readVoicing = (value: unknown): ChordVoicing => {
  if (!VOICINGS.includes(value as ChordVoicing)) {
    throw new InputError(
      `voicing can't be ${JSON.stringify(value)}; it is one of ${VOICINGS.join(", ")}`,
    )
  }
  return value as ChordVoicing
}

export const progressionTools = ({ stores, edit }: ToolContext) => {
  const { sequencerStore, recorder, history } = stores

  return [
    tool({
      name: "list_chord_progressions",
      title: "List the chord progressions",
      description: `Lists the chord progressions to import into the steps with import_chord_progression. Each has an id, its name as the app shows it, in the language it is in, its group (pop, minor, jazz, blues, modal), the scale that holds it (null where no listed scale does, which clears the patch's scale on import), its chords as notation, and how many steps it takes. ${NOTATION}.`,
      input: NO_INPUT,
      annotations: { readOnlyHint: true },
      run: () => ({
        progressions: CHORD_PROGRESSIONS.map((progression) => ({
          id: progression.id,
          name: formatInPage(
            `sequencer-chord-progression-name-${progression.id}` as LocalizationKey,
          ),
          group: progression.group,
          scale: progression.scale,
          chords: progression.chords,
          steps: progressionChords(progression).length,
        })),
      }),
    }),

    tool({
      name: "import_chord_progression",
      title: "Import a chord progression",
      description:
        "Writes a chord progression into the steps, as File → Insert chord progression… does: one chord to a step, replacing those steps' notes and making them play, keeping their jumps and envelopes. The sequence grows to fit and never shrinks, and a Custom loop ending before the last chord moves out to it. The patch keeps a scale that holds every note written; otherwise it takes the progression's scale, or none where no listed scale holds it. A take ends first. It is one entry in the undo history. Returns the steps written, each with its number from 1, chord name and note names, the size, the scale, how many steps already held notes (replaced), and whether there is anything to undo.",
      input: IMPORT,
      run: (input) => {
        const patch = sequencerStore.patch
        const progression = readProgression(input.progression)
        const defaults = chordImportDefaults(patch, progression.id)
        const limit = chordImportStepLimit(
          patch,
          progressionChords(progression).length,
        )
        if (present(input.from_step)) {
          // read against the limit: the command would bring it back instead
          readNumber(input.from_step, "from_step", 1, limit + 1)
        }
        const options: ChordImportOptions = {
          ...defaults,
          progression: progression.id,
          ...(present(input.key) && {
            tonic: readTonicName(input.key, "key"),
          }),
          ...(present(input.from_step) && {
            fromStep: Number(input.from_step) - 1,
          }),
          ...(present(input.notes_per_step) && {
            notesPerStep: readNumber(
              input.notes_per_step,
              "notes_per_step",
              1,
              NOTES_PER_STEP,
            ),
          }),
          ...(present(input.voicing) && {
            voicing: readVoicing(input.voicing),
          }),
          ...(present(input.octave) && {
            octave: readNumber(input.octave, "octave", 2, 6),
          }),
          ...(present(input.pace) && { pace: readPace(input.pace) }),
          ...(present(input.whole_chord) && {
            wholeChord: readBoolean(input.whole_chord, "whole_chord"),
          }),
        }
        const plan = chordImportPlan(patch, options)
        if (plan === null) {
          throw new InputError(`There is no progression ${progression.id}`)
        }
        recorder.setRecording(false)
        edit(importChordProgression(sequencerStore.patch, options))
        return {
          steps: plan.steps.map(({ step, name, notes }) => ({
            step: step + 1,
            chord: name,
            notes: notes.map(noteNumberToName),
          })),
          size: plan.size,
          scale: plan.scale === null ? null : scaleLabel(plan.scale),
          replaced: plan.replaces,
          can_undo: history.canUndo,
        }
      },
    }),
  ]
}
