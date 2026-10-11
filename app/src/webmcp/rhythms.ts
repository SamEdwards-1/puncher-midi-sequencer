/**
 * The Presets panel as WebMCP tools: the named rhythms, the Euclidean
 * steppers and the Edit bar's transforms. Each change is the same patch
 * command the panel runs (applyRhythmPreset, setEuclidean, transformPattern
 * in @midiseq/core), so a call and a click leave a voice alike, as one entry
 * in the undo history. Refusals happen before anything changes.
 */
import {
  applyRhythmPreset,
  MAX_PATTERN_LENGTH,
  PATTERN_TRANSFORMS,
  PatternTransform,
  RHYTHM_PRESETS,
  RhythmPreset,
  rhythmPreset,
  setEuclidean,
  transformPattern,
  VoiceIndex,
} from "@midiseq/core"
import { describeVoice, presetShownName } from "./describe"
import { InputError, readNumber, readVoice } from "./input"
import {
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

const VOICE_FIELD = integer("The voice's number, 1 to 4", 1, 4)

const NOTATION =
  "x plays, X plays with an accent +, o is a ghost note (on, at 50% probability), . rests, and ~ carries the dot before through it, so a note sounds on over several dots"

const APPLY = object(
  {
    voice: VOICE_FIELD,
    preset: text(
      "The preset's id, as list_rhythm_presets gives it: four-on-the-floor, tresillo, son-clave-3-2",
    ),
  },
  ["voice", "preset"],
)

const EUCLIDEAN = object(
  {
    voice: VOICE_FIELD,
    hits: integer(
      "How many of the dots play, spread as evenly as they go; 0 to length",
      0,
      MAX_PATTERN_LENGTH,
    ),
    length: integer("How many dots the pattern has", 1, MAX_PATTERN_LENGTH),
    rotate: integer(
      "How many dots come off the rhythm's start and go round to its end, so its hits fall that many dots earlier; 0 to length − 1, 0 unless given",
      0,
      MAX_PATTERN_LENGTH - 1,
    ),
  },
  ["voice", "hits", "length"],
)

const TRANSFORM = object(
  {
    voice: VOICE_FIELD,
    kind: oneOf(
      PATTERN_TRANSFORMS,
      "reverse plays the dots backwards; invert turns each on dot off and each off one on; mirror makes the second half the first played backwards; double plays each dot twice (8 dots become 16, at most 16); halve keeps every other dot (16 become 8); random shuffles the dots, as many staying on; clear turns every dot off; fill turns every dot on",
    ),
  },
  ["voice", "kind"],
)

const readPreset = (value: unknown): RhythmPreset => {
  const id = typeof value === "string" ? value.trim().toLowerCase() : value
  const preset = typeof id === "string" ? rhythmPreset(id) : undefined
  if (preset === undefined) {
    throw new InputError(
      `preset can't be ${JSON.stringify(value)}; it is one of ${RHYTHM_PRESETS.map(
        (each) => each.id,
      ).join(", ")}`,
    )
  }
  return preset
}

const readTransform = (value: unknown): PatternTransform => {
  const kind = typeof value === "string" ? value.trim().toLowerCase() : value
  if (!PATTERN_TRANSFORMS.includes(kind as PatternTransform)) {
    throw new InputError(
      `kind can't be ${JSON.stringify(value)}; it is one of ${PATTERN_TRANSFORMS.join(", ")}`,
    )
  }
  return kind as PatternTransform
}

export const rhythmTools = ({ stores, view, edit }: ToolContext) => {
  const { sequencerStore, player, playbackSettings } = stores

  // shown as the panel is, on the voice's open card, which Sync follows
  const done = (voice: VoiceIndex) => {
    view.selectVoice(voice)
    player.setSelectedVoice(voice)
    return {
      voice: describeVoice(
        sequencerStore.patch,
        voice,
        playbackSettings.accentAmount,
      ),
      can_undo: stores.history.canUndo,
    }
  }

  return [
    tool({
      name: "list_rhythm_presets",
      title: "List the rhythm presets",
      description: `Lists the named rhythms the Presets panel offers, to put on a voice with apply_rhythm_preset. Each has an id, its group (pulses, drums, clave, phrases, polymeters, variations), the pace its dots are apart (${PACE_HINT}), the rule it sets where it sets one, its dots as notation — ${NOTATION}; a dot's number is its place in the string — and its name as the app shows it, in the language it is in. A preset that plays some dots only on a condition says from which dot, and on which condition.`,
      input: NO_INPUT,
      annotations: { readOnlyHint: true },
      run: () => ({
        presets: RHYTHM_PRESETS.map((preset) => ({
          id: preset.id,
          name: presetShownName(preset),
          group: preset.group,
          pace: preset.pace,
          ...(preset.rule !== undefined && { rule: preset.rule }),
          dots: preset.dots,
          ...(preset.condition !== undefined && {
            condition: {
              from_dot: preset.condition.from + 1,
              condition: preset.condition.value,
            },
          }),
        })),
      }),
    }),

    tool({
      name: "apply_rhythm_preset",
      title: "Put a rhythm preset on a voice",
      description:
        "Puts a named rhythm on a voice, as choosing it in the Presets panel does: its dots, with their accents, ghost notes and held notes, as the voice's pattern, their number as its length, the preset's pace, and its rule where it has one. The dots it replaces keep none of their options. It is one entry in the undo history. The voice's card opens, which also makes it the voice Sync plays. Returns the voice as it now is.",
      input: APPLY,
      run: (input) => {
        const voice = readVoice(input.voice)
        const preset = readPreset(input.preset)
        edit(applyRhythmPreset(sequencerStore.patch, voice, preset.id))
        return done(voice)
      },
    }),

    tool({
      name: "set_euclidean",
      title: "Set a voice's Euclidean rhythm",
      description:
        "Redraws a voice's dots as the Euclidean rhythm E(hits, length), as the Presets panel's Hits, Length and Rotate steppers do: hits dots on, spread as evenly as they go over length dots, starting on a hit, then rotated: rotate dots come off its start and go round to its end. E(3, 8) is the tresillo x..x..x.; rotated 1 it is ..x..x.x. E(5, 8) is the cinquillo. Only which dots play changes; each keeps its other options, and the pattern takes that length. It is one entry in the undo history. The voice's card opens, which also makes it the voice Sync plays. Returns the voice as it now is.",
      input: EUCLIDEAN,
      run: (input) => {
        const voice = readVoice(input.voice)
        const length = readNumber(input.length, "length", 1, MAX_PATTERN_LENGTH)
        const hits = readNumber(input.hits, "hits", 0, length)
        const rotate = present(input.rotate)
          ? readNumber(input.rotate, "rotate", 0, length - 1)
          : 0
        edit(setEuclidean(sequencerStore.patch, voice, hits, length, rotate))
        return done(voice)
      },
    }),

    tool({
      name: "transform_pattern",
      title: "Transform a voice's pattern",
      description:
        "Reshapes the dots a voice's pattern plays, as the Presets panel's Edit bar does. Whole dots move with their options, and notes held over several dots stay joined where their dots still sit side by side; invert, clear and fill only turn dots on or off. It is one entry in the undo history. The voice's card opens, which also makes it the voice Sync plays. Returns the voice as it now is.",
      input: TRANSFORM,
      run: (input) => {
        const voice = readVoice(input.voice)
        const kind = readTransform(input.kind)
        edit(transformPattern(sequencerStore.patch, voice, kind))
        return done(voice)
      },
    }),
  ]
}
