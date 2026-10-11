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
