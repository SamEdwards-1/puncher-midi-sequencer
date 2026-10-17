import type { BinaryCommand } from "@midiseq/core"
import type { PlaybackCommand } from "./playbackProtocol"
export const MAX_PLAYBACK_COMMANDS = 64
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
