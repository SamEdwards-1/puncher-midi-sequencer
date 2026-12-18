import { ScaleSchema, VOICE_FIELDS } from "../entities/schema"
import { PatchJSON, VOICE_COUNT, VoiceJSON } from "../entities/types"
import {
  array,
  Check,
  integer,
  object,
  oneOf,
  optional,
  optionalFields,
  string,
  validate,
} from "../entities/validate"
import { withJoinsAhead } from "./joins"
import { renamedVoice, savedBefore, withGate } from "./renames"

export const PATTERNS_FORMAT = "midiseq-patterns"
export const PATTERNS_VERSION = 5
// Chrome's file pickers take an extension only if it is at most 16
// characters of letters, digits, "+" and "." — no hyphen.
export const PATTERNS_EXTENSION = ".midiseqpat.json"

// A voice whole: its dots and every setting that shapes how it plays them —
// pace, gate, rule, transpose and its fit, velocity, channel, instrument.
// The sequencer and its steps stay with the patch, so a set of voices can be
// tried against another sequence. Files from before the settings came along
// hold only the dots and their length; those still open, and change only
// that — a setting missing from the file isn't given its default, but kept
// as the voice has it. Version 2 renamed a voice's Offset to its Transpose;
// see renames.ts. Version 3 moved each Hold and Tie back a dot, as they now
// join their dot to the one after; see joins.ts. Version 4 renamed a voice's
// Length to its Gate. Version 5 carries optional per-voice scales.
export type VoicePattern = Partial<VoiceJSON> &
  Pick<VoiceJSON, "patternLength" | "pattern">

export const VoicePatternSchema: Check<VoicePattern> = object({
  ...optionalFields(VOICE_FIELDS),
  scale: optional(ScaleSchema),
  patternLength: VOICE_FIELDS.patternLength,
  pattern: VOICE_FIELDS.pattern,
})

export interface PatternsFile {
  format: typeof PATTERNS_FORMAT
  version: number
  app?: { name: string; version: string }
  savedAt?: string
  voices: VoicePattern[]
}

export const PatternsFileSchema: Check<PatternsFile> = object({
  format: oneOf([PATTERNS_FORMAT]),
  version: integer(1),
  app: optional(object({ name: string, version: string })),
  savedAt: optional(string),
  voices: array(VoicePatternSchema, { length: VOICE_COUNT }),
})

export const createPatternsFile = (
  patch: PatchJSON,
  appVersion = "0.0.1",
): PatternsFile => ({
  format: PATTERNS_FORMAT,
  version: PATTERNS_VERSION,
  app: { name: "midiseq", version: appVersion },
  savedAt: new Date().toISOString(),
  voices: patch.voices,
})

export const serializePatterns = (file: PatternsFile): string =>
  `${JSON.stringify(file, null, 2)}\n`

export type PatternsParseResult =
  | { ok: true; voices: VoicePattern[] }
  | { ok: false; error: string }

export const parsePatternsFile = (text: string): PatternsParseResult => {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    return { ok: false, error: "That file isn't JSON." }
  }

  const checked = validate(
    PatternsFileSchema,
    savedBefore(json, 4) && Array.isArray(json.voices)
      ? {
          ...json,
          voices: json.voices.map((voice) =>
            withGate(savedBefore(json, 2) ? renamedVoice(voice) : voice),
          ),
        }
      : json,
  )
  if (!checked.ok) {
    return checked
  }
  if (checked.value.version > PATTERNS_VERSION) {
    return {
      ok: false,
      error: "Those patterns were saved by a newer version of midiseq.",
    }
  }
  const { version, voices } = checked.value
  // A saved v5 voice without an override explicitly follows the sequence.
  // Older files knew nothing about scales, so leave those keys absent.
  if (version >= 5) {
    return {
      ok: true,
      voices: voices.map((voice) => ({ scale: undefined, ...voice })),
    }
  }
  return {
    ok: true,
    voices:
      version < 3
        ? voices.map((voice) => ({
            ...voice,
            pattern: withJoinsAhead(voice.pattern, voice.patternLength),
          }))
        : voices,
  }
}

/** Puts every voice in place, with whatever the file holds of it. */
export const setPatterns = (
  patch: PatchJSON,
  voices: VoicePattern[],
): PatchJSON => ({
  ...patch,
  voices: patch.voices.map((voice, index) => {
    const next = { ...voice, ...voices[index] }
    if (next.scale === undefined) delete next.scale
    return next
  }),
})
