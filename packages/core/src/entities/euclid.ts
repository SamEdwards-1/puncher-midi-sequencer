import { MAX_PATTERN_LENGTH, VoiceJSON } from "./types"

/**
 * E(hits, length): `hits` onsets spread as evenly as they go over `length`
 * dots, by Bjorklund's algorithm, so E(3, 8) is the tresillo x..x..x. and
 * E(5, 8) the cinquillo x.xx.xx. — always starting on a hit. `rotate` moves
 * the start that many dots later, wrapping, which turns a 3–2 rhythm into
 * its 2–3. Hits are clamped to 0..length and rotate taken modulo length.
 */
export const euclidean = (
  hits: number,
  length: number,
  rotate = 0,
): boolean[] => {
  const size = Math.max(0, Math.floor(length))
  if (size === 0) return []
  const count = Math.min(size, Math.max(0, Math.floor(hits)))

  let groups: boolean[][] = Array.from({ length: count }, () => [true])
  let remainder: boolean[][] = Array.from({ length: size - count }, () => [
    false,
  ])
  // Pair a group with a remainder until at most one remainder is left; the
  // unpaired ones of the longer list become the new remainders.
  while (remainder.length > 1 && groups.length > 0) {
    const paired = Math.min(groups.length, remainder.length)
    const joined = groups
      .slice(0, paired)
      .map((group, index) => [...group, ...remainder[index]])
    remainder =
      groups.length > paired ? groups.slice(paired) : remainder.slice(paired)
    groups = joined
  }
  const base = [...groups, ...remainder].flat()

  const shift = ((Math.floor(rotate) % size) + size) % size
  return base.map((_, index) => base[(index + shift) % size])
}

/**
 * A voice with its dots turned on and off as E(hits, length, rotate), that
 * length (1 to MAX_PATTERN_LENGTH) as its pattern's, every dot keeping its
 * other options. What the Presets panel's Euclidean steppers do, and what a
 * modulated Hits, Length or Rotate plays (see rhythmModulation.ts).
 */
export const withEuclidean = <
  T extends Pick<VoiceJSON, "pattern" | "patternLength">,
>(
  voice: T,
  hits: number,
  length: number,
  rotate: number,
): T => {
  const size = Math.min(MAX_PATTERN_LENGTH, Math.max(1, Math.round(length)))
  const onsets = euclidean(hits, size, rotate)
  return {
    ...voice,
    pattern: voice.pattern.map((dot, index) =>
      index < size ? { ...dot, on: onsets[index] } : dot,
    ),
    patternLength: size,
  }
}

/** How far a voice's dots are E(hits, length) turned, and what those are. */
export interface EuclidReading {
  /** how many of the pattern's dots are on */
  hits: number
  /** how many dots the pattern runs to */
  length: number
  /** how far the dots are E(hits, length) turned, or 0 if they aren't */
  rotate: number
  /** whether the dots are E(hits, length, rotate) */
  euclidean: boolean
}

/**
 * Reads a voice's dots as Euclidean: how many are on, how long the pattern
 * is and, where they are E(hits, length) turned, how far. `last`, a turn
 * read before, wins where it still gives these dots (E(4, 8) comes out the
 * same turned 0 and 2, and a stepper on 2 should step on to 3); else the
 * smallest turn that does.
 */
export const readEuclid = (
  voice: Pick<VoiceJSON, "pattern" | "patternLength">,
  last?: number,
): EuclidReading => {
  const length = voice.patternLength
  const dots = voice.pattern.slice(0, length)
  const hits = dots.filter((dot) => dot.on).length
  const matches = (rotate: number) =>
    euclidean(hits, length, rotate).every((on, index) => on === dots[index].on)
  let rotate: number | undefined
  if (last !== undefined && last >= 0 && last < length && matches(last)) {
    rotate = last
  } else {
    for (let turn = 0; turn < length && rotate === undefined; turn++) {
      if (matches(turn)) rotate = turn
    }
  }
  return {
    hits,
    length,
    rotate: rotate ?? 0,
    euclidean: rotate !== undefined,
  }
}
