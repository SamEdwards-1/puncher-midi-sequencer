import {
  euclidean,
  RhythmPreset,
  recognizePattern,
  rhythmPreset,
  VoiceJSON,
} from "@midiseq/core"

/** What the Presets panel reads off a voice's dots. */
export interface PatternReading {
  /** how many of the pattern's dots are on: the Euclidean hits */
  hits: number
  /** how many dots the pattern runs to */
  length: number
  /** how far the dots are E(hits, length) turned, or 0 if they aren't */
  rotate: number
  /** whether the dots are E(hits, length, rotate) */
  euclidean: boolean
  /** the named rhythm the dots are, if they are one */
  preset: RhythmPreset | undefined
}

/**
 * Reads a voice's dots as the Presets panel shows them: the hits and length
 * its Euclidean steppers start from, and the rhythm they are. Where the dots
 * are E(hits, length) turned, `rotate` is how far: `last`, the turn the
 * panel last drew, if that still gives these dots (a rhythm with a repeat in
 * it, such as E(4, 8), comes out the same turned 0 and 2, and stepping on
 * from 2 should reach 3), and else the smallest that does.
 */
export const readPattern = (
  voice: Pick<VoiceJSON, "pattern" | "patternLength">,
  last?: number,
): PatternReading => {
  const length = voice.patternLength
  const dots = voice.pattern.slice(0, length)
  const hits = dots.filter((dot) => dot.on).length
  const matches = (rotate: number) =>
    euclidean(hits, length, rotate).every((on, index) => on === dots[index].on)
  const turns = Array.from({ length }, (_, index) => index)
  const rotate =
    last !== undefined && last >= 0 && last < length && matches(last)
      ? last
      : turns.find(matches)
  const recognized = recognizePattern(voice)
  return {
    hits,
    length,
    rotate: rotate ?? 0,
    euclidean: rotate !== undefined,
    preset:
      recognized?.kind === "preset" ? rhythmPreset(recognized.id) : undefined,
  }
}
