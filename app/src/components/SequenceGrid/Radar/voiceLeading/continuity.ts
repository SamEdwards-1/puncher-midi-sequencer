/** Exact MIDI matches: octave displacement loses continuity. */
export function retained(from: readonly number[], to: readonly number[]) {
  const valid = (notes: readonly number[]) =>
    notes.length > 0 &&
    notes.every((n) => Number.isInteger(n) && n >= 0 && n <= 127)
  if (!valid(from) || !valid(to)) return null
  const held = [...new Set(from)]
    .filter((n) => to.includes(n))
    .sort((a, b) => a - b)
  const count = Math.max(from.length, to.length)
  return {
    held,
    count,
    percent: Math.round((100 * held.length) / count),
    departures: from.filter((n) => !to.includes(n)),
    arrivals: to.filter((n) => !from.includes(n)),
  }
}
