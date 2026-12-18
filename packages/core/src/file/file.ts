import { toBeatTimes } from "../entities/envelope"
import { paceBeats } from "../entities/paces"
import { PatchSchema } from "../entities/schema"
import { PatchJSON } from "../entities/types"
import {
  Check,
  integer,
  object,
  oneOf,
  optional,
  string,
  validate,
} from "../entities/validate"
import { withPatchJoinsAhead } from "./joins"
import {
  renamedPatch,
  savedBefore,
  withGates,
  withJumpProbabilities,
  withoutDotAccentOrVelocity,
  withoutEuclidBesidePreset,
  withoutSequencerAutomation,
  withRisingModulations,
  withScaleNames,
} from "./renames"

export const FILE_FORMAT = "midiseq"
export const FILE_VERSION = 13
export const FILE_EXTENSION = ".midiseq.json"

export interface FileView {
  selectedVoice?: number
  selectedStep?: number
}

export interface MidiseqFile {
  format: typeof FILE_FORMAT
  version: number
  app?: { name: string; version: string }
  savedAt?: string
  patch: PatchJSON
  ui?: FileView
}

export const MidiseqFileSchema: Check<MidiseqFile> = object({
  // checked on open, so another JSON file is refused rather than misread
  format: oneOf([FILE_FORMAT]),
  version: integer(1),
  app: optional(object({ name: string, version: string })),
  savedAt: optional(string),
  patch: PatchSchema,
  ui: optional(
    object({
      selectedVoice: optional(integer(0, 3)),
      selectedStep: optional(integer(0, 63)),
    }),
  ),
})

export const createFile = (
  patch: PatchJSON,
  ui: FileView = {},
  appVersion = "0.0.1",
): MidiseqFile => ({
  format: FILE_FORMAT,
  version: FILE_VERSION,
  app: { name: "midiseq", version: appVersion },
  savedAt: new Date().toISOString(),
  patch,
  ui,
})

// Pretty-printed, so saved files diff well in version control.
export const serializeFile = (file: MidiseqFile): string =>
  `${JSON.stringify(file, null, 2)}\n`

export type ParseResult =
  | { ok: true; file: MidiseqFile; patch: PatchJSON }
  | { ok: false; error: string }

/**
 * Brings a file up to the current version, one step at a time.
 *
 * 1 → 2: envelope point times were fractions of the step, and are now beats
 * from its start. Scaled by the pace the file was saved with, every envelope
 * sounds exactly as it did.
 *
 * 2 → 3: Shift became Transpose, and a voice's Offset its own Transpose. The
 * settings are renamed before the file is checked, as it is checked under
 * the new names; see renames.ts.
 *
 * 3 → 4: a jump's chance was one of its rules, and is now a probability of
 * its own beside the rule. A chance becomes an always rule at that
 * probability, and every other rule is taken every time it passes. This too
 * happens before the check, as the chance rule no longer exists. A scale's
 * modulation, which ran between scales at tonics, became two, the tonic's
 * and the scale's: one from before runs between the scales' names alone.
 *
 * 4 → 5: a dot's accent and velocity can no longer be modulated. Their
 * modulations are dropped before the check, which no longer knows them; the
 * envelopes on their CCs stay, as plain CC envelopes.
 *
 * 5 → 6: a dot's Hold and Tie joined it to the dot before, and now join it
 * to the dot after. Each moves back a dot, with any modulation of it, so the
 * voice plays as it did; see joins.ts.
 *
 * 6 → 7: a voice's Length, how long its notes sound, became its Gate. The
 * setting is renamed before the file is checked, with any modulation of it;
 * see renames.ts.
 *
 * 7 → 8: a voice's rhythm can be modulated: its preset and its Euclidean
 * hits, length and rotate (rhythmModulation.ts). Nothing in an older file
 * changes; the version marks files that may name these settings, which a
 * version-7 app doesn't know. None of the names was used before, so none
 * needs reading differently by version. (`euclidLength` is not `length`,
 * which files before 7 used for the Gate.)
 *
 * 8 → 9: a voice's Preset modulation became pattern automation (#310): read
 * dot by dot, within one loop of the pattern, changing dots only — no
 * longer the whole step's dots, length, pace and rule — and it excludes the
 * voice's Euclidean Hits, Length and Rotate modulations (rhythmModulation.ts).
 * A voice that had both keeps its Preset's; the others are dropped before
 * the check, their envelopes staying as plain CC envelopes (renames.ts).
 * The version also keeps a version-8 app from playing a newer file's
 * presets the old way.
 *
 * 9 → 10: a patch may hold custom presets (`customPresets`, customPresets.ts),
 * and a Preset modulation may name their slots, custom-1 to custom-16.
 * Nothing in an older file changes; the version keeps a version-9 app, which
 * would drop the presets and read a range ending on a slot as running to the
 * last built-in preset, from opening a newer file.
 *
 * 10 → 11: the sequencer's size, direction, loop, scale, tonic, transpose
 * and recording fit can no longer be modulated: set once and left. Any
 * modulation of them is dropped before the check, their CCs' envelopes
 * staying as plain CC envelopes (renames.ts).
 *
 * 11 → 12: every modulation runs low to high, its From at the CC's 0 and its
 * To at its 127, so an envelope's line goes up as the value does. A range
 * that fell has its ends swapped and its CC's points turned over before the
 * check, so each step plays what it played (renames.ts). That includes every
 * Pace and Probability range made by default, which ran from the longest pace
 * and the highest probability. The version keeps a version-11 app from
 * reading the turned-over points the old way up.
 *
 * 12 → 13: a patch may hold time signatures (`signatures`, signatures.ts,
 * #457). Nothing in an older file changes, as one without them is all in
 * 4/4; the version keeps a version-12 app, which would play a newer file in
 * 4/4, from opening it. (Plug-in dev builds from before main's 11 → 12 saved
 * signatures as version 12; `signatures` isn't gated by version, so those
 * still open.)
 * 12 → 13: a voice may have its own scale. Older patches inherit the
 * sequence scale. Older readers would silently discard overrides.
 */
const migrate = (file: MidiseqFile): MidiseqFile => {
  if (file.version >= FILE_VERSION) {
    return file
  }
  const patch = file.version < 2 ? inBeats(file.patch) : file.patch
  return {
    ...file,
    version: FILE_VERSION,
    patch: file.version < 6 ? withPatchJoinsAhead(patch) : patch,
  }
}

// 1 → 2: a patch's envelope times in beats, scaled by its pace
const inBeats = (patch: PatchJSON): PatchJSON => {
  const stepBeats = paceBeats(patch.pace)
  return {
    ...patch,
    steps: patch.steps.map((step) => ({
      ...step,
      envelopes: step.envelopes.map((envelope) => ({
        ...envelope,
        points: toBeatTimes(envelope.points, stepBeats),
      })),
    })),
  }
}

// a file from before a version that changed what it may hold, in what it
// holds now, ready to be checked
const brought = (json: unknown): unknown => {
  let patch = savedBefore(json, 3) ? renamedPatch(json.patch) : undefined
  if (savedBefore(json, 4)) {
    patch = withScaleNames(withJumpProbabilities(patch ?? json.patch))
  }
  if (savedBefore(json, 5)) {
    patch = withoutDotAccentOrVelocity(patch ?? json.patch)
  }
  if (savedBefore(json, 7)) {
    patch = withGates(patch ?? json.patch)
  }
  if (savedBefore(json, 9)) {
    patch = withoutEuclidBesidePreset(patch ?? json.patch)
  }
  if (savedBefore(json, 11)) {
    patch = withoutSequencerAutomation(patch ?? json.patch)
  }
  if (savedBefore(json, 12)) {
    patch = withRisingModulations(patch ?? json.patch)
  }
  return patch === undefined ? json : { ...(json as object), patch }
}

export const parseFile = (text: string): ParseResult => {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    return { ok: false, error: "That file isn't JSON." }
  }

  // the first thing wrong with it, and where
  const checked = validate(MidiseqFileSchema, brought(json))
  if (!checked.ok) {
    return checked
  }
  if (checked.value.version > FILE_VERSION) {
    return {
      ok: false,
      error: "That file was saved by a newer version of midiseq.",
    }
  }

  const file = migrate(checked.value)
  return { ok: true, file, patch: file.patch }
}
