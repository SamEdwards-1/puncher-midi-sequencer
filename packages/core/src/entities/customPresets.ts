/**
 * Custom presets (#257): rhythms saved from a voice into the patch, listed
 * under Custom in the Presets, and chosen, previewed and automated as the
 * built-in ones are (rhythmModulation.ts plays them).
 *
 * Where they live: the patch, and so its file. A Preset modulation names
 * presets by id, and an envelope naming a custom one has to find it wherever
 * the file is opened, so the presets travel with the patch — saved with its
 * file and the browser's copy of it, and in its undo history, so a delete is
 * undone as any edit is. #257's other home, a library in the browser's local
 * storage shared by every project, which files would embed and offer to
 * import, isn't built: that is the next step, and it can be added beside
 * this without changing it.
 *
 * Why slots (guard): ids are the fixed custom-1 to custom-16, never names or
 * random ids, so Preset's choices (PRESET_CHOICES) are one list, the same
 * for every patch. A modulation's range is a run of those choices, its CC
 * values places in the run, and its ends are cached by modulation
 * (modulation.ts rangeEnds); were the choices the patch's own presets,
 * saving or deleting one would move every value after it to another CC
 * value, and leave those caches stale. A slot that holds nothing plays the
 * dots as drawn, as any unknown id does. Don't make the choices depend on
 * the patch.
 *
 * A new preset takes the slot after the highest one held, so the list keeps
 * the order they were saved in, and a slot just emptied isn't refilled at
 * once — an envelope still naming it would play the newcomer. Only once
 * custom-16 is held does it go back to the lowest free slot.
 */
import {
  PresetRhythm,
  presetDots,
  rhythmPreset,
  withRhythm,
} from "./rhythmPresets"
import { CustomPresetJSON, PatchJSON, VoiceJSON } from "./types"

/** How many presets a patch can save: a slot each, all of them choices of Preset. */
export const MAX_CUSTOM_PRESETS = 16

/** The slots, in the order Preset's choices and the Custom list have them. */
export const CUSTOM_PRESET_IDS: readonly string[] = Array.from(
  { length: MAX_CUSTOM_PRESETS },
  (_, index) => `custom-${index + 1}`,
)

/** The longest name a custom preset keeps, so a list row can show it. */
export const MAX_PRESET_NAME_LENGTH = 40

export const isCustomPresetId = (id: unknown): id is string =>
  typeof id === "string" && CUSTOM_PRESET_IDS.includes(id)

/** A patch's custom presets, in slot order; none for a patch without. */
export const customPresetsOf = (
  patch: Pick<PatchJSON, "customPresets">,
): readonly CustomPresetJSON[] => patch.customPresets ?? []

/** The custom preset in a slot, if one is there. */
export const customPreset = (
  custom: readonly CustomPresetJSON[] | undefined,
  id: string,
): CustomPresetJSON | undefined => custom?.find((preset) => preset.id === id)

/**
 * A preset's rhythm, by id: a built-in one's, or one of `custom`'s (the
 * patch's). Undefined for an id neither has, an empty slot among them.
 */
export const presetRhythm = (
  id: string,
  custom?: readonly CustomPresetJSON[],
): PresetRhythm | undefined => {
  const builtIn = rhythmPreset(id)
  if (builtIn !== undefined) {
    return {
      dots: presetDots(builtIn),
      pace: builtIn.pace,
      rule: builtIn.rule,
    }
  }
  const saved = customPreset(custom, id)
  return saved && { dots: saved.dots, pace: saved.pace }
}

/**
 * A voice as a preset leaves it, built-in or custom (withRhythm); the voice
 * itself for an id neither has.
 */
export const withPreset = (
  voice: VoiceJSON,
  id: string,
  custom?: readonly CustomPresetJSON[],
): VoiceJSON => {
  const rhythm = presetRhythm(id, custom)
  return rhythm === undefined ? voice : withRhythm(voice, rhythm)
}

/**
 * The slot a preset saved now goes in (see the top of this file), or
 * undefined with all of them held.
 */
export const nextCustomPresetId = (
  custom: readonly CustomPresetJSON[] | undefined,
): string | undefined => {
  const held = new Set((custom ?? []).map((preset) => preset.id))
  const highest = CUSTOM_PRESET_IDS.reduce(
    (top, id, index) => (held.has(id) ? index : top),
    -1,
  )
  return (
    CUSTOM_PRESET_IDS[highest + 1] ??
    CUSTOM_PRESET_IDS.find((id) => !held.has(id))
  )
}

/** A name as a custom preset keeps it: trimmed, one space between words, at most MAX_PRESET_NAME_LENGTH. */
export const presetNameOf = (name: string): string =>
  name.trim().replace(/\s+/g, " ").slice(0, MAX_PRESET_NAME_LENGTH).trim()

/**
 * A voice's rhythm as a custom preset in slot `id`: as many of its dots as
 * its pattern is long, each a copy with all its options, and its pace.
 */
export const customPresetFrom = (
  voice: VoiceJSON,
  id: string,
  name: string,
): CustomPresetJSON => ({
  id,
  name: presetNameOf(name),
  pace: voice.pace,
  dots: voice.pattern.slice(0, voice.patternLength).map((dot) => ({ ...dot })),
})

/** Custom presets in slot order, the order the patch keeps them in. */
export const bySlot = (
  custom: readonly CustomPresetJSON[],
): CustomPresetJSON[] =>
  [...custom].sort(
    (a, b) => CUSTOM_PRESET_IDS.indexOf(a.id) - CUSTOM_PRESET_IDS.indexOf(b.id),
  )
