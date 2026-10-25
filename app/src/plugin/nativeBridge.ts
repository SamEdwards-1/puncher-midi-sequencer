/**
 * The editor's side of the native bridge: the messages the VST3 plugin's
 * webview editor exchanges with the native control side, and how the editor
 * finds the bridge. #426 implements the native end (plugin/, WebView2) and
 * may extend the messages; the fake (./fakeNativeBridge.ts) must be kept in
 * step with every change here, as it is what the browser loop runs against
 * (plugin/PLAN.md, "Three loops").
 *
 * Contract (plugin/PLAN.md, "Architecture"):
 * - Native state is authoritative. The editor sends revisioned edits; native
 *   acknowledges them and pushes its own state (`ready`, `patch`) and
 *   throttled transport snapshots. The editor is never in the timing path.
 * - Playback, MIDI out and audition happen natively. The editor never builds
 *   a browser player, synth, SoundFont or Web MIDI access.
 * - Instruments: a patch's `voice.program` is opaque data kept for
 *   round-trips with the browser app. The plugin emits no program or bank
 *   changes for it and instantiates no instrument (issue #425).
 */
import type {
  EngineActions,
  PatchJSON,
  StepIndex,
  VoiceIndex,
} from "@midiseq/core"

/** Bumped on any incompatible message change; native and editor must agree. */
export const BRIDGE_PROTOCOL = 1

/**
 * Where the native shell installs the bridge on the webview's window before
 * the editor's script runs. The name is the contract with #426's shell.
 */
export const BRIDGE_GLOBAL = "__PUNCHER_NATIVE_BRIDGE__"

export type EditorMessage =
  | { type: "hello"; protocol: number }
  /** the whole patch at an editor revision; native acks the revision */
  | { type: "patch"; revision: number; patch: PatchJSON }
  /** asks the host-synced transport; native answers with `transport` */
  | {
      type: "transport"
      command: "play" | "pause" | "stop"
      from: StepIndex | null
    }
  | { type: "queueStep"; step: number }
  /** auditions one step through the plugin's MIDI out, while stopped */
  | { type: "previewStep"; step: number }
  | { type: "stopPreview" }
  | { type: "actions"; actions: Partial<EngineActions> }
  | { type: "selectedVoice"; voice: VoiceIndex }
  /** listening controls, never written into the patch */
  | { type: "listening"; solo: VoiceIndex | null; muted: readonly VoiceIndex[] }
  | { type: "accentAmount"; amount: number }
  | { type: "sendModulationCCs"; send: boolean }
  | { type: "panic" }

export type NativeMessage =
  /** answers `hello`: the plugin's current state, null for a fresh instance */
  | { type: "ready"; protocol: number; patch: PatchJSON | null }
  | { type: "ack"; revision: number }
  /** the patch changed natively (state restored, preset loaded) */
  | { type: "patch"; patch: PatchJSON }
  | {
      type: "transport"
      playing: boolean
      paused: boolean
      step: StepIndex | null
      /** the beat the transport is on, in the host's timeline */
      beat: number
    }
  | { type: "error"; message: string }

export interface NativeBridge {
  readonly protocol: number
  send(message: EditorMessage): void
  /** returns what unsubscribes */
  subscribe(listener: (message: NativeMessage) => void): () => void
}

const isBridge = (value: unknown): value is NativeBridge =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as NativeBridge).send === "function" &&
  typeof (value as NativeBridge).subscribe === "function" &&
  typeof (value as NativeBridge).protocol === "number"

export type BridgeLookup =
  | { ok: true; bridge: NativeBridge }
  | { ok: false; reason: "missing" | "protocol"; found?: number }

/**
 * The bridge the native shell installed, or why there is none. A missing or
 * mismatched bridge is an error the editor shows: it never falls back to
 * browser playback.
 */
export const findNativeBridge = (target: object): BridgeLookup => {
  const value = (target as Record<string, unknown>)[BRIDGE_GLOBAL]
  if (!isBridge(value)) return { ok: false, reason: "missing" }
  if (value.protocol !== BRIDGE_PROTOCOL)
    return { ok: false, reason: "protocol", found: value.protocol }
  return { ok: true, bridge: value }
}
