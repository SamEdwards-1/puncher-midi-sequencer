import type { StepJSON } from "@midiseq/core"
import { chordFamily, FAMILY_COLOR } from "./chordFamily"
import { isEmpty } from "./restSteps"

// Five rows of three independent bits. Mirror each row instead of rotating
// quadrants. Break both straight and diagonal four-way junctions at the
// center, equally for lit pixels and negative space.
export function avatarRows(seed: number) {
  const rows = Array.from({ length: 5 }, (_, y) => {
    const half = (seed >>> (3 * y)) & 7
    return half | ((half & 1) << 4) | ((half & 2) << 2)
  })
  const center = rows[2] & 4 ? 1 : 0
  const same = (y: number, x: number) => ((rows[y] >> x) & 1) === center
  if (same(1, 2) && same(2, 1) && same(3, 2)) rows[1] ^= 4
  if (same(1, 1) && same(3, 1)) rows[1] ^= 0b01010
  return rows
}

/**
 * A step's tile: its shape from everything in the step, so two steps that
 * differ look different, and its colour from the kind of chord its notes make.
 */
export function stepAvatar(step: StepJSON, activeNumber?: number) {
  if (isEmpty(step)) return undefined
  const { rule, probability, dest, normal } = step.jump
  // A paste may allocate new envelope IDs. Only the musical values matter.
  const content = JSON.stringify([
    step.notes,
    step.state,
    rule.kind,
    "n" in rule ? rule.n : null,
    probability,
    dest,
    normal,
    step.envelopes
      .filter((e) => e.points.length)
      .map((e) => [
        e.channel,
        e.cc,
        e.shape ?? "ramps",
        e.points.map((p) => [p.time, p.value]),
      ]),
  ])
  let hash = 2166136261
  for (let i = 0; i < content.length; i++) {
    hash = Math.imul(hash ^ content.charCodeAt(i), 16777619)
  }
  // XOR permutes the 15 pattern bits; the colour is the chord's, not the hash's.
  // Every frame goes through the same mirroring and center checks as idle.
  const frames =
    activeNumber === undefined
      ? undefined
      : Array.from({ length: 4 }, (_, phase) =>
          avatarPath(hash ^ Math.imul(activeNumber * 4 + phase, 0x9e3779b1)),
        )
  const family = chordFamily(step)
  return {
    path: avatarPath(hash),
    family,
    color: FAMILY_COLOR[family],
    frames,
  }
}

function avatarPath(seed: number) {
  const rows = avatarRows(seed)
  let path = ""
  for (const [y, row] of rows.entries()) {
    for (let x = 0; x < 5; x++) {
      if (row & (1 << x)) path += `M${x} ${y}h1v1h-1Z`
    }
  }
  return path
}
