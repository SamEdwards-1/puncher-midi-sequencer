import { PACE_GRID, PaceId, paceBeatsIn } from "@midiseq/core"

/**
 * The runs of dots `reach` long from `start`, as [first, count] grid spans.
 * A run that passes the end of the pattern carries on from its first dot, as
 * the voice does, so it comes back as two.
 */
export const bands = (
  start: number,
  reach: number,
  patternLength: number,
): [number, number][] => {
  const first = start % patternLength
  const beforeEnd = Math.min(reach, patternLength - first)
  return beforeEnd === reach
    ? [[first, reach]]
    : [
        [first, beforeEnd],
        [0, reach - beforeEnd],
      ]
}

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b))

// the fractions that have a character of their own
const VULGAR: Record<string, string> = {
  "1/2": "½",
  "1/3": "⅓",
  "2/3": "⅔",
  "1/4": "¼",
  "3/4": "¾",
  "1/5": "⅕",
  "2/5": "⅖",
  "3/5": "⅗",
  "4/5": "⅘",
  "1/6": "⅙",
  "5/6": "⅚",
  "1/7": "⅐",
  "1/8": "⅛",
  "3/8": "⅜",
  "5/8": "⅝",
  "7/8": "⅞",
  "1/9": "⅑",
  "1/10": "⅒",
}
const SUPERSCRIPT = "⁰¹²³⁴⁵⁶⁷⁸⁹"
const SUBSCRIPT = "₀₁₂₃₄₅₆₇₈₉"
const digits = (value: number, set: string) =>
  [...String(value)].map((digit) => set[Number(digit)]).join("")

// the most characters the lane's 36 px margin holds at its size
const MARGIN_CHARACTERS = 6

export interface Cycles {
  /** exactly, as `2⅔×` or `1²⁵⁄₃₉×` */
  exact: string
  /** as the margin has room for it: exact, or else to a decimal, `1.64×` */
  shown: string
}

/**
 * How many times a voice's pattern comes round while the sequencer sits on
 * one step, as the lane's margin shows it: `1×`, `¼×`, `2⅔×`. Every pace is
 * a whole number of 48ths of a beat, so it comes out exact; a fraction too
 * long for the margin, such as a 16-bar step's 26¹⁰⁄₃₉, is shown rounded.
 */
export const cyclesPerStep = (
  sequencerPace: PaceId,
  voicePace: PaceId,
  patternLength: number,
  // how long a bar is, for paces counted in bars (a multiple of 1/8 beat,
  // so still whole 48ths)
  barBeats = 4,
): Cycles => {
  const step = Math.round(paceBeatsIn(sequencerPace, barBeats) * PACE_GRID)
  const dot =
    Math.round(paceBeatsIn(voicePace, barBeats) * PACE_GRID) * patternLength
  const divisor = gcd(step, dot)
  const numerator = step / divisor
  const denominator = dot / divisor
  const whole = Math.floor(numerator / denominator)
  const part = numerator % denominator
  if (part === 0) {
    return { exact: `${whole}×`, shown: `${whole}×` }
  }
  const fraction =
    VULGAR[`${part}/${denominator}`] ??
    `${digits(part, SUPERSCRIPT)}⁄${digits(denominator, SUBSCRIPT)}`
  const exact = `${whole === 0 ? "" : whole}${fraction}×`
  return {
    exact,
    shown:
      [...exact].length <= MARGIN_CHARACTERS
        ? exact
        : `${(numerator / denominator).toFixed(whole < 10 ? 2 : 1)}×`,
  }
}
