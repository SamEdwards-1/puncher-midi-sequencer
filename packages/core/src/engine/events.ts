import { OutputTarget, StepIndex, VoiceIndex } from "../entities/types"

export interface NoteOnEvent {
  type: "noteOn"
  beat: number
  voice: VoiceIndex
  note: number
  velocity: number
  channel: number
}

export interface NoteOffEvent {
  type: "noteOff"
  beat: number
  voice: VoiceIndex
  note: number
  channel: number
}

// A voice's instrument changing, as a modulation drives it: for the
// built-in synth, which is all an instrument means anything to.
export interface ProgramEvent {
  type: "program"
  beat: number
  voice: VoiceIndex
  channel: number
  program: number
}

// What sends a CC: a step's envelope — told apart where its CC drives a
// modulated setting — or a mod output.
export interface CCOutEvent {
  type: "cc"
  beat: number
  cc: number
  value: number
  channel: number
  output: OutputTarget
  source: "step" | "modulation" | "mod"
}

// Playhead move. `position` is how far the sequencer has counted through its
// order; `step` is the stored step it plays, the one the grid shows playing,
// which differs from the position while Flip is held (see `viewIndex` and
// `positionOf`). Anything shown takes `step`. `voiceDots` is
// the pattern dot each voice plays first from here on, so a display can show
// where every voice is while the sequencer sits on this step.
export interface StepAdvanceEvent {
  type: "step"
  beat: number
  position: StepIndex
  step: StepIndex
  voiceDots: number[]
}

// A voice reaching a dot of its pattern, whether the dot sounds or not, so a
// display can follow each voice through its pattern. Sends nothing.
export interface VoiceDotEvent {
  type: "dot"
  beat: number
  voice: VoiceIndex
  dot: number
}

export type EngineEvent =
  | NoteOnEvent
  | NoteOffEvent
  | ProgramEvent
  | CCOutEvent
  | StepAdvanceEvent
  | VoiceDotEvent
