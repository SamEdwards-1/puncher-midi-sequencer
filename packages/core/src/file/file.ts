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
import { renamedPatch, savedBefore } from "./renames"

export const FILE_FORMAT = "midiseq"
export const FILE_VERSION = 3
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
 */
const migrate = (file: MidiseqFile): MidiseqFile => {
  if (file.version >= FILE_VERSION) {
    return file
  }
  return {
    ...file,
    version: FILE_VERSION,
    patch: file.version < 2 ? inBeats(file.patch) : file.patch,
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

export const parseFile = (text: string): ParseResult => {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    return { ok: false, error: "That file isn't JSON." }
  }

  // the first thing wrong with it, and where
  const checked = validate(
    MidiseqFileSchema,
    savedBefore(json, 3) ? { ...json, patch: renamedPatch(json.patch) } : json,
  )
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
