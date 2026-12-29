import { useLayoutEffect, useReducer, useRef } from "react"

export type Slot = {
  key: number
  turn: number
  tilt: number
  radius: number | null
  opacity: number
  scale: number
  offset: number
}
type Exit = Slot & { index: number }
type Input = {
  identities: readonly (readonly number[])[]
  start: number
  radii: (number | null)[]
  projection: number | null
  metric: string
  direct: boolean
  reduced: boolean
}
type View = { slots: Slot[]; exits: Exit[]; projection: number | null }
type Track = { from: Slot; to: Slot; duration: number; index: number }
const ease = (p: number) => 1 - (1 - Math.min(1, Math.max(0, p))) ** 3
const mix = (a: number, b: number, p: number) => a + (b - a) * p
const radius = (a: number | null, b: number | null, p: number) =>
  a === null || b === null ? b : mix(a, b, p)
function target(
  key: number,
  index: number,
  count: number,
  value: number | null,
): Slot {
  const bearing = (360 * index) / count - 90
  return {
    key,
    turn: index / count,
    tilt: bearing > 90 ? bearing - 180 : bearing,
    radius: value,
    opacity: 1,
    scale: 1,
    offset: 0,
  }
}
function equal(a: Input, b: Input) {
  return (
    a.start === b.start &&
    a.metric === b.metric &&
    a.direct === b.direct &&
    a.reduced === b.reduced &&
    a.projection === b.projection &&
    a.identities.length === b.identities.length &&
    a.identities.every((v, i) => v === b.identities[i]) &&
    a.radii.length === b.radii.length &&
    a.radii.every((v, i) => v === b.radii[i])
  )
}
function reconcile(
  previous: Input,
  input: Input,
  oldKeys: number[],
  next: number,
) {
  const oldPositions = new Map<readonly number[], number[]>()
  const newCounts = new Map<readonly number[], number>()
  previous.identities.forEach((notes, i) =>
    oldPositions.set(notes, [...(oldPositions.get(notes) ?? []), i]),
  )
  input.identities.forEach((notes) =>
    newCounts.set(notes, (newCounts.get(notes) ?? 0) + 1),
  )
  const used = new Set<number>()
  const matches = input.identities.map((notes) => {
    const positions = oldPositions.get(notes)
    if (positions?.length === 1 && newCounts.get(notes) === 1) {
      used.add(positions[0])
      return positions[0]
    }
    return -1
  })
  const keys = matches.map((old, i) => {
    if (old >= 0) return oldKeys[old]
    if (i < oldKeys.length && !used.has(i)) {
      used.add(i)
      return oldKeys[i]
    }
    return next++
  })
  return { keys, next }
}

/** Presentation identity and geometry only. One frame callback serves every layer. */
export function useWheelMotion(input: Input): View {
  const [, redraw] = useReducer((n: number) => n + 1, 0)
  const state = useRef<{
    input: Input
    keys: number[]
    next: number
    view: View
    frame: number | null
    deadlines: Map<number, number>
  } | null>(null)
  if (!state.current) {
    const keys = input.identities.map((_, i) => i)
    state.current = {
      input: {
        ...input,
        identities: [...input.identities],
        radii: [...input.radii],
      },
      keys,
      next: keys.length,
      frame: null,
      deadlines: new Map(),
      view: {
        slots: input.radii.map((r, i) =>
          target(keys[input.start + i], i, input.radii.length, r),
        ),
        exits: [],
        projection: input.projection,
      },
    }
  }
  useLayoutEffect(() => {
    const s = state.current
    if (!s || equal(s.input, input)) return
    if (s.frame !== null) cancelAnimationFrame(s.frame)
    s.frame = null
    const previous = s.input
    // Reserve unique reference matches before falling back to edited positions.
    const { keys, next } = reconcile(previous, input, s.keys, s.next)
    s.next = next
    const targets = input.radii.map((r, i) =>
      target(keys[input.start + i], i, input.radii.length, r),
    )
    const current = s.view
    const activeKeys = new Set(targets.map((t) => t.key))
    const disjoint =
      previous.start !== input.start &&
      !current.slots.some((t) => activeKeys.has(t.key))
    const direction = input.start >= previous.start ? 1 : -1
    const metricChanged = previous.metric !== input.metric
    const old = new Map<number, Exit>([
      ...current.exits.map((t) => [t.key, t] as const),
      ...current.slots.map(
        (t, i) => [t.key, { ...t, index: previous.start + i }] as const,
      ),
    ])
    const tracks: Track[] = targets.map((to, i) => {
      const visible = old.get(to.key)
      let from: Slot = visible ?? {
        ...to,
        opacity: 0,
        scale: disjoint ? 1 : 0.78,
        offset: disjoint ? direction * 22 : 0,
      }
      if (metricChanged) from = { ...from, radius: to.radius }
      // Keep turns close across noon, but interpolate upright label tilt separately.
      to.turn += Math.round(from.turn - to.turn)
      return {
        from,
        to,
        duration:
          !disjoint && (from.turn !== to.turn || from.tilt !== to.tilt)
            ? 220
            : 160,
        index: input.start + i,
      }
    })
    const began = performance.now()
    const deadlines = new Map<number, number>()
    const departing: Track[] = [...old.values()]
      .filter((t) => !activeKeys.has(t.key))
      .slice(-Math.max(1, previous.radii.length))
      .flatMap((from) => {
        const deadline = s.deadlines.get(from.key) ?? began + 160
        if (deadline <= began) return []
        deadlines.set(from.key, deadline)
        return [
          {
            from,
            to: {
              ...from,
              opacity: 0,
              scale: disjoint ? from.scale : 0.78,
              offset: disjoint ? -direction * 22 : from.offset,
            },
            duration: deadline - began,
            index: from.index,
          },
        ]
      })
    s.deadlines = deadlines
    const projectionFrom =
      metricChanged || disjoint ? input.projection : current.projection
    s.keys = keys
    s.input = {
      ...input,
      identities: [...input.identities],
      radii: [...input.radii],
    }
    if (input.direct || input.reduced) {
      s.view = { slots: targets, exits: [], projection: input.projection }
      s.deadlines.clear()
      return
    }
    if (
      !departing.length &&
      projectionFrom === input.projection &&
      tracks.every(
        ({ from, to }) =>
          from.turn === to.turn &&
          from.tilt === to.tilt &&
          from.radius === to.radius &&
          from.opacity === 1 &&
          from.scale === 1 &&
          from.offset === 0,
      )
    ) {
      s.view = { slots: targets, exits: [], projection: input.projection }
      return
    }
    const sample = (track: Track, elapsed: number): Slot => {
      const p = ease(elapsed / track.duration)
      const { from, to } = track
      return {
        key: to.key,
        turn: mix(from.turn, to.turn, p),
        tilt: mix(from.tilt, to.tilt, p),
        radius: radius(from.radius, to.radius, ease(elapsed / 160)),
        opacity: mix(from.opacity, to.opacity, p),
        scale: mix(from.scale, to.scale, p),
        offset: mix(from.offset, to.offset, p),
      }
    }
    const paint = (elapsed: number) => {
      const slots = tracks.map((t) => sample(t, elapsed))
      // New labels at their final bearings must not cover a chord still
      // passing through. A full 16-step rim has one tile per 1/16 turn.
      if (!disjoint && elapsed < 220) {
        for (const entering of slots) {
          if (old.has(entering.key)) continue
          for (const survivor of slots) {
            if (!old.has(survivor.key)) continue
            const delta = entering.turn - survivor.turn
            const space = Math.abs(delta - Math.round(delta)) * 16
            entering.opacity = Math.min(
              entering.opacity,
              Math.max(0, (space - 0.65) / 0.35),
            )
          }
        }
      }
      s.view = {
        slots,
        exits: departing
          .filter((t) => elapsed < t.duration)
          .map((t) => ({ ...sample(t, elapsed), index: t.index })),
        projection: radius(
          projectionFrom,
          input.projection,
          ease(elapsed / 160),
        ),
      }
    }
    const duration = Math.max(160, ...tracks.map((t) => t.duration))
    const frame = (now: number) => {
      s.frame = null
      paint(now - began)
      redraw()
      if (now - began < duration) s.frame = requestAnimationFrame(frame)
    }
    paint(0)
    redraw()
    s.frame = requestAnimationFrame(frame)
  })
  useLayoutEffect(
    () => () => {
      if (state.current?.frame != null)
        cancelAnimationFrame(state.current.frame)
    },
    [],
  )
  const s = state.current
  if (!equal(s.input, input)) {
    const { keys } = reconcile(s.input, input, s.keys, s.next)
    return {
      slots: input.radii.map((r, i) =>
        target(keys[input.start + i], i, input.radii.length, r),
      ),
      exits: [],
      projection: input.projection,
    }
  }
  return s.view
}
