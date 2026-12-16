import { inScale, PatchJSON, ScaleJSON, setScale } from "@midiseq/core"

export type ScaleScope = "sequence" | "steps" | "voices"

// Reserve every shared MIDI key. Among the remaining keys, matching in
// ascending order minimizes total absolute travel. Keep the original slots
// so a voice using the nth-note rule still addresses the same note.
export function fitChord(notes: number[], scale: ScaleJSON): number[] | null {
  const moving = notes
    .map((pitch, index) => ({ pitch, index }))
    .filter((n) => !inScale(scale, n.pitch))
    .sort((a, b) => a.pitch - b.pitch)
  if (!moving.length) return notes
  const best: ({ cost: number; keys: number[] } | undefined)[] = [
    { cost: 0, keys: [] },
  ]
  for (let key = 0; key <= 127; key++) {
    if (!inScale(scale, key) || notes.includes(key)) continue
    // Walk backward so this key can only be assigned once. Keep the
    // earlier (lower) solution on ties.
    for (let count = moving.length; count > 0; count--) {
      const earlier = best[count - 1]
      if (!earlier) continue
      const cost = earlier.cost + Math.abs(key - moving[count - 1].pitch)
      if (cost < (best[count]?.cost ?? Infinity))
        best[count] = { cost, keys: [...earlier.keys, key] }
    }
  }
  const result = best[moving.length]
  if (!result) return null
  const next = [...notes]
  moving.forEach(({ index }, i) => {
    next[index] = result.keys[i]
  })
  return next
}

const same = (
  a: ScaleJSON | null | undefined,
  b: ScaleJSON | null | undefined,
) =>
  a === b ||
  (!!a &&
    !!b &&
    a.tonic === b.tonic &&
    a.name === b.name &&
    a.steps.join() === b.steps.join())

export function scaleCandidate(
  patch: PatchJSON,
  scale: ScaleJSON | null,
  scope: ScaleScope,
  selection: readonly number[],
  voices: readonly number[],
  follow: boolean,
): PatchJSON | null {
  if (scope === "sequence") {
    if (same(patch.scale, scale)) return patch
    return setScale(
      patch,
      scale
        ? { ...scale, steps: [...scale.steps], fit: patch.scale?.fit ?? "up" }
        : null,
    )
  }
  if (scope === "steps") {
    if (!scale) return patch
    const steps = [...patch.steps]
    let changed = false
    for (const index of selection) {
      const step = steps[index]
      if (index >= patch.size || step?.state !== "normal") continue
      const notes = fitChord(step.notes, scale)
      if (!notes) return null
      if (notes === step.notes) continue
      changed = true
      steps[index] = { ...step, notes }
    }
    return changed ? { ...patch, steps } : patch
  }
  // An explicit chromatic override stays chromatic after a sequence scale change.
  const pinned = follow
    ? undefined
    : (scale ?? {
        tonic: 0,
        name: "chromatic",
        steps: Array.from({ length: 12 }, (_, i) => i),
        fit: "up" as const,
      })
  const next = patch.voices.map((voice, i) => {
    if (!voices.includes(i) || same(voice.scale, pinned)) return voice
    const updated = { ...voice }
    if (pinned) updated.scale = { ...pinned, steps: [...pinned.steps] }
    else delete updated.scale
    return updated
  })
  return next.some((voice, i) => voice !== patch.voices[i])
    ? { ...patch, voices: next }
    : patch
}
