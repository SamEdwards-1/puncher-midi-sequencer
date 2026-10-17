/**
 * The patch as the Rust engine takes it (#381 split it out of WasmEngine.ts).
 * Pure functions over PatchJSON; nothing here touches WASM memory.
 */
import { modulationLookup } from "../entities/lookup"
import {
  modulatedVoice,
  modulationRange,
  rhythmVoice,
} from "../entities/modulation"
import {
  isRhythmSetting,
  presetDot,
  presetLoopBeats,
} from "../entities/rhythmModulation"
import type { PatchJSON, VoiceIndex } from "../entities/types"

/**
 * The patch as the Rust engine takes it. That engine has no presets and no
 * Euclidean code, so what a voice's rhythm modulations draw is worked out
 * here, by the rules in rhythmModulation.ts, and handed over beside the
 * patch (model.rs Patch::rhythms and Patch::presets):
 * - `rhythms`, by voice then step: the dots and length the step's Euclidean
 *   values draw (rhythmVoice), null where it plays the voice as drawn.
 * - `presets`, by voice, null for a voice whose Preset isn't modulated: its
 *   CC; `dots`, by place in the modulation's range — the place a CC value
 *   stands for, as the engine reads any modulation — the voice's dots as
 *   that value draws them (presetDot), null for one that plays them as
 *   drawn; and `loops`, by step, how many beats from the step's start its
 *   envelope counts for (presetLoopBeats). The Rust engine reads the
 *   envelope where each dot starts, or at 0 past the loop, as presetTime.
 *   A custom preset's dots come from the patch's customPresets here, so
 *   Rust never sees those (serde leaves the unknown field behind).
 * A patch with no rhythm modulation goes as it is.
 */
export const enginePatch = (patch: PatchJSON): PatchJSON => {
  if (
    !patch.modulations.some(
      ({ target }) =>
        target.kind === "voice" && isRhythmSetting(target.setting),
    )
  ) {
    return patch
  }
  const lookup = modulationLookup(patch.modulations)
  const rhythms = patch.voices.map((own, voice) =>
    patch.steps.map((_, step) => {
      const drawn = rhythmVoice(patch, voice as VoiceIndex, step)
      return drawn === own
        ? null
        : { pattern: drawn.pattern, patternLength: drawn.patternLength }
    }),
  )
  const presets = patch.voices.map((own, voice) => {
    const modulation = lookup.presets[voice]
    if (modulation === undefined) {
      return null
    }
    return {
      cc: modulation.cc,
      dots: modulationRange(modulation).map((value) =>
        presetDot(own, value, 0, patch.customPresets) === null
          ? null
          : own.pattern.map((_, dot) =>
              presetDot(own, value, dot, patch.customPresets),
            ),
      ),
      loops: patch.steps.map((_, step) =>
        presetLoopBeats(modulatedVoice(patch, voice as VoiceIndex, step, 0)),
      ),
    }
  })
  return { ...patch, rhythms, presets } as PatchJSON
}

/** True when the resident native patch carries (or would carry) the expanded
 * `rhythms`/`presets` fields, so a scalar edit of `patternLength` or an
 * envelope's points can't be sent incrementally: enginePatch would have to
 * redraw them. */
export const rhythmExpanded = (patch: PatchJSON): boolean =>
  Object.hasOwn(patch, "rhythms") ||
  Object.hasOwn(patch, "presets") ||
  patch.modulations.some(
    ({ target }) => target.kind === "voice" && isRhythmSetting(target.setting),
  )
