import {
  createDefaultPatch,
  type MidiImportOptions,
  type PatchJSON,
} from "@midiseq/core"
import { writeMidiFile } from "../../../packages/core/src/file/midiFile"

export const SEED = 17
export const POINT_COUNTS = [0, 32, 256, 2048] as const
export type PlaybackKind = "fast" | "long" | "overlap"

/** Fresh immutable-edit inputs on every invocation. Times are in beats. */
export const playbackFixture = (
  kind: PlaybackKind,
  points: number,
): PatchJSON => {
  const patch = createDefaultPatch()
  patch.name = `baseline-v1-${kind}-${points}`
  patch.tempo = 400
  patch.transposeAmt = 0
  patch.pace = kind === "long" ? "16bar" : "32ndT"
  patch.loop = { mode: "custom", end: kind === "long" ? 0 : 63 }
  patch.voices = patch.voices.map((voice, index) => ({
    ...voice,
    enabled: true,
    pace: "32ndT",
    channel: kind === "overlap" ? 1 : index + 1,
    length: kind === "overlap" ? 8 : 0.5,
    rule: index === 0 ? "random" : "nth",
  }))
  const beats = kind === "long" ? 64 : 1 / 12
  patch.steps = patch.steps.map((step, index) => ({
    ...step,
    notes: kind === "overlap" ? [60] : [48 + (index % 12), 60, 64, 67],
    envelopes: [0, 1, 2, 3].map((lane) => ({
      id: index * 4 + lane,
      cc: 3 + lane,
      channel: 1,
      points: Array.from({ length: points }, (_, point) => ({
        time: (point * beats) / Math.max(1, points - 1),
        value: (point * 37 + lane * 11) % 128,
      })),
    })),
  }))
  patch.modulations = [0, 1, 2, 3].map((voice) => ({
    target: {
      kind: "voice",
      voice: voice as 0 | 1 | 2 | 3,
      setting: "transposeAmt",
    },
    cc: 3 + voice,
    from: 0,
    to: 12,
  }))
  return patch
}

/** 8 tracks × 8192 notes + 8192 CCs each; ~1 MiB, overlapping four-beat notes.
 * Generate outside timed parse/prepare stages. No imported copyrighted asset.
 */
export const midiFixture = (notesPerTrack = 8192) =>
  writeMidiFile({
    ppq: 480,
    bpm: 120,
    tracks: Array.from({ length: 8 }, (_, track) => ({
      name: `baseline-${track}`,
      events: Array.from({ length: notesPerTrack }, (_, index) => {
        const channel = track
        const note = 36 + (index % 60)
        return [
          { tick: index * 60, data: [0x90 | channel, note, 80 + (index % 48)] },
          { tick: index * 60 + 1920, data: [0x80 | channel, note, 0] },
          { tick: index * 60, data: [0xb0 | channel, 74, (index * 37) % 128] },
        ]
      }).flat(),
    })),
  })

export const importOptions = (end: number): MidiImportOptions => ({
  sources: Array.from({ length: 8 }, (_, track) => ({
    track: track + 1,
    channel: track + 1,
  })),
  ccs: Array.from({ length: 8 }, (_, track) => ({
    cc: 74,
    channel: track + 1,
  })),
  start: 0,
  end,
  notesPerStep: 4,
  fromStep: 0,
  size: 64,
  loop: false,
  bpm: 120,
})
