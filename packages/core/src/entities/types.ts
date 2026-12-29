import type { PaceId } from "./paces"
import type { ScaleFit, ScaleJSON } from "./scale"

export type StepIndex = number
export type VoiceIndex = 0 | 1 | 2 | 3
export type OutputTarget = "all" | VoiceIndex

export const VOICE_COUNT = 4

// A step's notes are what the voices draw from, so there can be no more of
// them than there are voices. Step Notes may ask for fewer.
export const NOTES_PER_STEP = VOICE_COUNT

// What a step may still carry from a file saved while the count was a
// setting. Anything past NOTES_PER_STEP is shown dimmed and can be trimmed.
export const MAX_NOTES_PER_STEP = 16
export const MAX_PATTERN_LENGTH = 16

// Every patch stores this many steps; its size says how many of them the
// grid shows and plays, so the rest are kept for when it grows again.
export const MAX_STEPS = 64

// how many steps the grid holds, 1 to MAX_STEPS
export type GridSize = number
export type StepState = "normal" | "rest" | "skip"
export type Direction =
  | "fwd"
  | "bwd"
  | "fwdbwd"
  | "bwdfwd"
  | "random"
  | "random+"
export type LoopMode = "recorded" | "all" | "custom"

export type JumpRule =
  | { kind: "always" }
  | { kind: "times"; n: 1 | 2 | 3 | 4 | 5 | 6 | 7 }
  | { kind: "every"; n: 2 | 3 | 4 | 5 | 6 | 7 | 8 }

export interface JumpJSON {
  rule: JumpRule
  // the chance the jump is taken when its rule lets it be
  probability: Probability
  dest: StepIndex | null
  // null means "the next step in the current direction"
  normal: StepIndex | null
}

// A breakpoint on a step's envelope. `time` is in beats from the step's
// start, so an envelope keeps its timing when the sequencer's pace changes:
// a shorter step plays only what fits, a longer one holds the last value.
// `value` is the CC value there, 0-127.
export interface EnvelopePointJSON {
  time: number
  value: number
}

/**
 * How an envelope gets from one point to the next: holding each value until
 * the next point and jumping there, as a MIDI controller's messages do, or
 * along a straight line.
 */
export type EnvelopeShape = "steps" | "ramps"

/**
 * A CC as a curve over one step: breakpoints, stepped or joined by straight
 * lines. The value holds at the first point's before it and the last
 * point's after it, so a single point is a plain CC message sent on
 * landing. Two points at the same time make a jump.
 */
export interface EnvelopeJSON {
  id: number
  cc: number
  // 1-16. A step's CC belongs to no voice, so it goes to every output.
  channel: number
  // Ramps when missing: envelopes were only ever ramps before they could
  // step, so an older file still plays as it did. New ones step.
  shape?: EnvelopeShape
  // sorted by time
  points: EnvelopePointJSON[]
}

export interface StepJSON {
  // sorted ascending; the engine reads the lowest maxNotesPerStep of them
  notes: number[]
  envelopes: EnvelopeJSON[]
  state: StepState
  jump: JumpJSON
}

export interface LoopJSON {
  mode: LoopMode
  end: StepIndex
}

export type Articulation = "none" | "hold" | "tie"
export type Accent = "none" | "+" | "-"
export type Ratchet = 1 | 2 | 3 | 4
export type Probability = 10 | 25 | 33 | 50 | 67 | 75 | 90 | 100
// The passes a dot plays on, in the order they are listed: every pass; the
// last of every 2 to 8; 1 to 7 passes on, then one off; or by whether the
// voice's dot before it played. The same cycles as a jump's rules.
export const PATTERN_CONDITIONS = [
  "always",
  "2:2",
  "3:3",
  "4:4",
  "5:5",
  "6:6",
  "7:7",
  "8:8",
  "1x",
  "2x",
  "3x",
  "4x",
  "5x",
  "6x",
  "7x",
  "last",
  "notLast",
] as const
export type PatternCondition = (typeof PATTERN_CONDITIONS)[number]

export interface PatternStepJSON {
  on: boolean
  articulation: Articulation
  accent: Accent
  // the dot's own velocity, as an offset from its voice's; an accent moves
  // it further (see velocity.ts)
  velocityOffset: number
  ratchet: Ratchet
  probability: Probability
  condition: PatternCondition
}

export type VoiceRule =
  | "nth"
  | "lowest"
  | "highest"
  | "random"
  | "up"
  | "down"
  | "updown"
  | "downup"
  | "updown+"
  | "downup+"
  | "rise"
  | "fall"
  | "outsidein"
  | "insideout"
  | "ends"
  | "shuffle"
  | "walk"
  | "norepeat"

export interface VoiceJSON {
  enabled: boolean
  pace: PaceId
  // the gate, how long a note sounds as a fraction of the pace, 0.1..1
  gate: number
  rule: VoiceRule
  transposeAmt: number
  // Absent means follow the sequence. A pinned chromatic scale has all 12 pitches.
  scale?: ScaleJSON
  // How to fit notes after transposition to the effective scale.
  transposeFit: ScaleFit
  patternLength: number
  pattern: PatternStepJSON[]
  velocity: number
  channel: number
  // General MIDI program, used by the built-in sound
  program: number
}

export type ModSource =
  | "seqX"
  | "seqY"
  | "phase"
  | "actionOr"
  | "voice1Random"
  | "voice2Random"
  | "voice3Random"
  | "voice4Random"

export interface ModOutJSON {
  source: ModSource
  enabled: boolean
  cc: number
  min: number
  max: number
  smoothing: number
}

/** A voice's settings that a CC can modulate. */
export type VoiceSetting =
  | "enabled"
  | "pace"
  | "gate"
  | "rule"
  | "transposeAmt"
  | "transposeFit"
  | "patternLength"
  | "channel"
  | "program"
  | RhythmSetting

/**
 * A voice's settings that redraw its dots, as its Presets panel does: the
 * rhythm preset it plays, and the Euclidean rhythm E(hits, length) turned
 * rotate dots. They have no field in VoiceJSON: their own value is what the
 * voice's dots read as (see rhythmModulation.ts, which owns how they play).
 * `euclidLength` is not `patternLength`: it redraws the dots as well as
 * cutting them, and not "length" either, which files before version 7 used
 * for the Gate.
 */
export type RhythmSetting =
  | "preset"
  | "euclidHits"
  | "euclidLength"
  | "euclidRotate"

/** A dot's options that a CC can drive, each dot of each voice on its own. */
export type DotSetting =
  | "articulation"
  | "ratchet"
  | "probability"
  | "condition"

/**
 * The sequencer's settings that a CC can modulate. Not its size, direction,
 * loop, scale, tonic, transpose or recording fit: those are set once and
 * left, so a step moving them has no use (file version 11 drops any a
 * file has, see file/renames.ts).
 */
export type SequencerSetting = "pace" | "maxNotesPerStep" | "syncVoices"

/**
 * An action a CC can drive: Hold, Flip and Transpose for the whole sequence,
 * Sync for one voice, so each voice can be synced on steps of its own.
 */
export type ActionTarget =
  | { kind: "action"; setting: "hold" | "flip" | "transpose" }
  | { kind: "action"; setting: "sync"; voice: VoiceIndex }

export interface DotTarget {
  kind: "dot"
  voice: VoiceIndex
  // its place in the voice's pattern, from 0
  dot: number
  setting: DotSetting
}

export type ModulationTarget =
  | { kind: "voice"; voice: VoiceIndex; setting: VoiceSetting }
  | { kind: "sequencer"; setting: SequencerSetting }
  | ActionTarget
  | DotTarget

/** One of SEQUENCER_SCALES at a tonic. */
export interface ScaleChoiceJSON {
  tonic: number
  name: string
}

/**
 * One of a setting's values, as the setting holds it: a pace's id, a
 * length, a rule, a transpose, a fit, a pattern length, a tonic, a scale's
 * name — null for none — whether an action is on, or a dot's option.
 */
export type ModulationValue = number | string | boolean | null

/**
 * A setting driven by a CC. Where a step has an envelope for `cc`, the
 * setting follows it across that step; elsewhere it keeps its own value.
 * The CC's 0 stands for `from` and its 127 for `to`, with the setting's
 * values between them spread evenly across the rest. `from` is the low end
 * and `to` the high (modulationChoices), so an envelope's line goes up as
 * the value does.
 */
export interface ModulationJSON {
  target: ModulationTarget
  cc: number
  from: ModulationValue
  to: ModulationValue
}

export interface PatchJSON {
  version: 1
  name: string
  size: GridSize
  loop: LoopJSON
  // 1 to NOTES_PER_STEP
  maxNotesPerStep: number
  syncVoices: boolean
  pace: PaceId
  direction: Direction
  transposeAmt: number
  // the Recording fit: how a note recorded outside the scale is fitted to
  // it. Transpose's notes are fitted as each voice's fit says
  transposeFit: ScaleFit
  tempo: number
  // the scale the patch is in, if any: notes outside it are marked, those
  // imported are fitted to it as its fit says and those recorded as the
  // Recording fit says, and the voices fit what they play to it as theirs
  // say
  scale: ScaleJSON | null
  steps: StepJSON[]
  voices: VoiceJSON[]
  modOuts: ModOutJSON[]
  // at most one for each setting
  modulations: ModulationJSON[]
  // rhythms saved from the voices, each in its own slot; absent while there
  // are none (customPresets.ts)
  customPresets?: CustomPresetJSON[]
  // the time signature from each bar where it changes, by bar; absent while
  // the whole song is in 4/4 (signatures.ts)
  signatures?: SignatureJSON[]
}

/**
 * A time signature from `bar` (counting from 1) until the next one changes
 * it (#457). Before the first, the song is in 4/4.
 */
export interface SignatureJSON {
  bar: number
  numerator: number
  denominator: number
}

/**
 * A voice's rhythm saved as a preset of the patch's own (#257): listed under
 * Custom in the Presets, chosen and automated as the built-in ones are. It
 * keeps the pattern exactly — every dot's options, as many dots as the
 * pattern was long — and its pace; not the voice's rule, which is its notes'
 * order, not its rhythm. `id` is its slot, custom-1 to custom-16, which a
 * Preset modulation names (customPresets.ts says why slots).
 */
export interface CustomPresetJSON {
  id: string
  name: string
  pace: PaceId
  dots: PatternStepJSON[]
}

export type ActionButton = "hold" | "sync" | "flip" | "transpose"
