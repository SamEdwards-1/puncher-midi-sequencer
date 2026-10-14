import { gmProgramName } from "@midiseq/core"
import type { LocalizationKey } from "./messages"

// a language's strings, as useLocalization gives them
type Strings = Record<LocalizationKey, string>

/**
 * A General MIDI program's name in the language shown. The keys are built
 * from the program number (`sequencer-gm-program-0` to `-127`), so the
 * compiler can't catch a missing one; localization.test.ts does, and until
 * then the core's English name stands in. The webmcp tools keep the core's
 * gmProgramName: agents look instruments up by their English names.
 */
export const instrumentName = (localized: Strings, program: number) =>
  localized[`sequencer-gm-program-${program}` as LocalizationKey] ??
  gmProgramName(program)
