import type {
  EngineActions,
  EngineEvent,
  EngineSnapshot,
  PatchJSON,
  StepIndex,
  VoiceIndex,
} from "@midiseq/core"

export const PLAYBACK_PROTOCOL = 1
export type PlaybackCommand =
  | { kind: "init"; patch: PatchJSON; seed: number }
  | { kind: "patch"; patch: PatchJSON }
  | { kind: "actions"; actions: Partial<EngineActions> }
  | { kind: "selectedVoice"; voice: VoiceIndex }
  | { kind: "accent"; amount: number }
  | { kind: "queue"; step: number }
  | { kind: "start"; from: StepIndex | null; beat?: number }
  | { kind: "pause" }
  | { kind: "resume" }
  | { kind: "stop"; beat: number }

// All times are in the page's performance.now() domain. The worker needs no
// wall-clock offset: it decides the beat horizon from this explicit mapping.
export interface PlaybackWindow {
  now: number
  anchorTime: number
  anchorBeat: number
  tempo: number
  lookaheadMs: number
  budget: number
}
export interface PlaybackBatch {
  events: EngineEvent[]
  rounds: { beat: number; step: StepIndex | null; from: EngineSnapshot }[]
  done: boolean
  beat: number
  toBeat: number
  ms: number
}
export interface PlaybackMessage {
  version: typeof PLAYBACK_PROTOCOL
  sequence: number
  revision: number
  run: number
  command: PlaybackCommand | { kind: "render"; window: PlaybackWindow }
}
export type PlaybackReply =
  | { kind: "ready"; backend: "typescript" | "wasm"; ms: number }
  | {
      kind: "batch"
      sequence: number
      revision: number
      run: number
      batch: PlaybackBatch
    }
  | { kind: "error"; message: string }

export interface PlaybackEngineClient {
  command(command: PlaybackCommand): void
  render(window: PlaybackWindow, received: (batch: PlaybackBatch) => void): void
  // True when startup was cancelled before the resident client existed.
  cancel(): boolean
  dispose(): void
}
