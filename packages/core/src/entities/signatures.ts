/**
 * Time signatures and the bar lines they draw (#457).
 *
 * A patch's `signatures` list each bar where the signature changes; before
 * the first, and with none at all, the song is in 4/4. The list is left out
 * of a patch while it says nothing but 4/4, as customPresets is while there
 * are none, so a patch from before signatures is the same patch now.
 *
 * Beats are quarter notes everywhere, as the engine counts them: a bar is
 * `numerator × 4 / denominator` of them (barBeats). Every bar length is a
 * multiple of 1/8 beat (the denominator is at most 32), so bar lines add up
 * exactly in floating point, with no grid rounding.
 *
 * The Rust engine has a port of the meter (engine-wasm/src/meter.rs) held to
 * this one by the engine fixtures; change them together.
 */
import { PaceId, paceBars, paceBeats } from "./paces"
import { SignatureJSON } from "./types"

export const SIGNATURE_DENOMINATORS = [1, 2, 4, 8, 16, 32] as const
// Ableton Live's range; a host that sends more is still followed
export const MAX_NUMERATOR = 99
// a bound the Rust engine reserves for, so changing signatures never
// allocates while playing (model.rs MAX_SIGNATURES)
export const MAX_SIGNATURES = 64
export const MAX_SIGNATURE_BAR = 9999

export const COMMON_TIME = { numerator: 4, denominator: 4 } as const

export type Signature = Pick<SignatureJSON, "numerator" | "denominator">

export const signaturesOf = (patch: {
  signatures?: readonly SignatureJSON[]
}): readonly SignatureJSON[] => patch.signatures ?? []

/** A bar's length in beats (quarter notes). */
export const barBeats = (signature: Signature): number =>
  (signature.numerator * 4) / signature.denominator

export const sameSignature = (a: Signature, b: Signature): boolean =>
  a.numerator === b.numerator && a.denominator === b.denominator

/**
 * A list as a patch keeps it: one signature per bar (the first given wins,
 * as the schema keeps it), in bar order, without a change to the signature
 * already playing, and left out when that leaves nothing but 4/4.
 */
export const normalizeSignatures = (
  signatures: readonly SignatureJSON[],
): SignatureJSON[] | undefined => {
  const byBar = signatures
    .filter(
      (each, index) =>
        signatures.findIndex((other) => other.bar === each.bar) === index,
    )
    .sort((a, b) => a.bar - b.bar)
  const kept: SignatureJSON[] = []
  let playing: Signature = COMMON_TIME
  for (const each of byBar) {
    if (!sameSignature(each, playing)) {
      kept.push({
        bar: each.bar,
        numerator: each.numerator,
        denominator: each.denominator,
      })
      playing = each
    }
  }
  return kept.length === 0 ? undefined : kept
}

/**
 * One stretch of bars in one signature: from bar `bar`, starting `beat`
 * beats into the song, until the next span.
 */
export interface MeterSpan extends Signature {
  bar: number
  beat: number
  // barBeats of the signature
  length: number
}

/** Where every bar line falls, from bar 1 at beat 0. */
export type Meter = readonly MeterSpan[]

const span = (bar: number, beat: number, signature: Signature): MeterSpan => ({
  bar,
  beat,
  numerator: signature.numerator,
  denominator: signature.denominator,
  length: barBeats(signature),
})

/** The bar lines of a patch's signatures (as normalizeSignatures keeps them). */
export const meterOf = (signatures: readonly SignatureJSON[]): Meter => {
  const spans: MeterSpan[] = [span(1, 0, COMMON_TIME)]
  for (const each of [...signatures].sort((a, b) => a.bar - b.bar)) {
    const last = spans[spans.length - 1]
    if (each.bar < 1 || sameSignature(each, last)) {
      continue
    }
    if (each.bar === last.bar) {
      spans[spans.length - 1] = span(last.bar, last.beat, each)
    } else {
      spans.push(
        span(each.bar, last.beat + (each.bar - last.bar) * last.length, each),
      )
    }
  }
  return spans
}

export const COMMON_METER: Meter = meterOf([])

// absorbs float error in a beat reached by adding paces (onPaceGrid puts
// them within a rounding of the grid), so a step landing on a bar line
// counts as in that bar
const BAR_EPSILON = 1e-9

// the last span starting at or before `beat`; the first for one before 0
const spanAtBeat = (meter: Meter, beat: number): MeterSpan => {
  let found = meter[0]
  for (const each of meter) {
    if (each.beat > beat + BAR_EPSILON) {
      break
    }
    found = each
  }
  return found
}

const spanAtBar = (meter: Meter, bar: number): MeterSpan => {
  let found = meter[0]
  for (const each of meter) {
    if (each.bar > bar) {
      break
    }
    found = each
  }
  return found
}

/** The bar `beat` falls in: its number (from 1), first beat and length. */
export const barAt = (
  meter: Meter,
  beat: number,
): { bar: number; start: number; length: number; signature: Signature } => {
  const s = spanAtBeat(meter, beat)
  const bars = Math.floor((beat - s.beat) / s.length + BAR_EPSILON)
  return {
    bar: s.bar + bars,
    start: s.beat + bars * s.length,
    length: s.length,
    signature: s,
  }
}

/** Where bar `bar` (from 1) starts, in beats. */
export const barStart = (meter: Meter, bar: number): number => {
  const s = spanAtBar(meter, bar)
  return s.beat + (bar - s.bar) * s.length
}

/** The signature bar `bar` (from 1) is in. */
export const signatureAtBar = (meter: Meter, bar: number): Signature =>
  spanAtBar(meter, bar)

/**
 * How long `bars` bars last from `beat` (#457): to the same point that many
 * bars on, each bar as long as its signature makes it. A point past the end
 * of a shorter bar there is its bar line. In 4/4 this is 4 beats a bar.
 */
export const barsFrom = (meter: Meter, beat: number, bars: number): number => {
  const here = barAt(meter, beat)
  const offset = Math.max(0, beat - here.start)
  const target = barAt(meter, barStart(meter, here.bar + bars))
  return target.start + Math.min(offset, target.length) - beat
}

/**
 * How long a pace lasts from `beat` (#457): a note value its beats, a pace
 * counted in bars that many of the meter's bars (barsFrom).
 */
export const paceLength = (meter: Meter, id: PaceId, beat: number): number => {
  const bars = paceBars(id)
  return bars === null ? paceBeats(id) : barsFrom(meter, beat, bars)
}

// one meter per signatures list, so a patch's is drawn once, not per step
const meters = new WeakMap<readonly SignatureJSON[], Meter>()

/** The bar lines of a patch's signatures, drawn once per list. */
export const patchMeter = (patch: {
  signatures?: readonly SignatureJSON[]
}): Meter => {
  const signatures = patch.signatures
  if (signatures === undefined) {
    return COMMON_METER
  }
  let meter = meters.get(signatures)
  if (meter === undefined) {
    meter = meterOf(signatures)
    meters.set(signatures, meter)
  }
  return meter
}

/**
 * How long a pace lasts in a patch from `beat`; from the song's start where
 * there is no place in it, as for a step on its own (a preview, a lane).
 */
export const patchPaceLength = (
  patch: { signatures?: readonly SignatureJSON[] },
  id: PaceId,
  beat = 0,
): number => paceLength(patchMeter(patch), id, beat)

/**
 * Where `beat` is as a clock reads it (#457): its bar, the beat in the bar
 * counted in the signature's own beats (eighths in 6/8, so 1 to 6), and the
 * sixteenth in that beat (1 to 2 for an eighth, 1 to 4 for a quarter), all
 * from 1, as Live and REAPER count. Before the song starts it holds at
 * 1.1.1. #458's clockPosition is this in 4/4.
 */
export const clockAt = (
  meter: Meter,
  beat: number,
): { bar: number; beat: number; sixteenth: number } => {
  // in sixteenths from the bar's start, a hair under a boundary read as on it
  const here = barAt(meter, Math.max(0, beat))
  const sixteenths = Math.floor(
    (Math.max(0, beat) - here.start) * 4 + BAR_EPSILON * 10,
  )
  // a beat of the signature in sixteenths: 4 for a quarter, 2 for an eighth;
  // a half or whole note's beat is 8 or 16, a 32nd's rounds up to 1
  const perBeat = Math.max(1, 16 / here.signature.denominator)
  return {
    bar: here.bar,
    beat: Math.floor(sixteenths / perBeat) + 1,
    sixteenth: Math.floor(sixteenths % perBeat) + 1,
  }
}

/**
 * A host's time signature as the plug-in follows it (#457, HostTransport.h
 * HostMeterFollower): a bar starts on beat `anchor`, and it is bar `bar` of
 * the host's song.
 */
export interface HostMeterInfo extends Signature {
  anchor: number
  bar: number
}

/** The bar lines of a host's signature: every bar either side of its anchor. */
export const hostMeter = (info: HostMeterInfo): Meter => [
  span(info.bar, info.anchor, info),
]
