// The live playback wire between PlaybackWorkerClient and playback.worker:
// MSQB command packets carrying `playbackRecord`-mapped PlaybackCommands,
// answered by MSQB result packets whose events and MSQR snapshot frames
// playbackResult.ts packs and decodes. The limits here bound one batch
// (commands per flight, full patches per flight) and the watchdog; the
// packet-level caps are BINARY_LIMITS. Both ends import this file, so a
// change here ships to the worker and the page together.
import type { BinaryCommand } from "@midiseq/core"
import type { PlaybackCommand } from "./playbackProtocol"
/** Commands one flight may carry; the client coalesces past it. */
export const MAX_PLAYBACK_COMMANDS = 64
/** Full patches one flight may carry (init + one replacement). */
export const MAX_PLAYBACK_PATCHES = 2
/**
 * How long, in ms, either side of the playback worker waits for the other
 * before giving it up as hung: the client for a batch reply or a result's
 * decoding, the worker for the client module to load.
 */
export const PLAYBACK_WATCHDOG_MS = 5000
export const playbackRecord = (command: PlaybackCommand): BinaryCommand => {
  switch (command.kind) {
    case "init":
      return {
        kind: "create",
        patch: command.patch,
        options: { seed: command.seed },
      }
    case "patch":
      return command
    case "actions":
      return { kind: "controls", actions: command.actions }
    case "selectedVoice":
      return { kind: "controls", selectedVoice: command.voice }
    case "accent":
      return { kind: "controls", accentAmount: command.amount }
    case "queue":
      return { kind: "queue", step: command.step }
    case "start":
      return { kind: "start", beat: command.beat ?? 0, from: command.from }
    default:
      return command
  }
}
