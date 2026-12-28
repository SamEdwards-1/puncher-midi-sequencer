import type { Locks, Notes } from "../shared/metrics"

export const spreadOf = (notes: Notes) =>
  notes.length ? Math.max(...notes) - Math.min(...notes) : null
export const topOf = (notes: Notes) =>
  notes.length ? Math.max(...notes) : null

type Edge = { to: number; reverse: number; capacity: number; cost: number }

// Transport notes along the 128 MIDI positions at one cost per semitone.
// Pitch-class sinks enforce octave multiplicities; mandatory endpoint sinks
// enforce the requested extrema. Minimum transport cost equals the shared
// sorted-pitch distance even when voices cross. The graph has at most 142 nodes,
// with at most 128 augmentations, rather than a Cartesian octave enumeration.
function place(
  original: number[],
  groups: Map<number, number[]>,
  low: number,
  high: number,
  required: number[],
  limit: number,
) {
  const quota = new Int16Array(12)
  for (const [pc, group] of groups) {
    const first = low + ((pc - (low % 12) + 12) % 12)
    if (Math.floor((high - first) / 12) + 1 < group.length) return null
    quota[pc] = group.length
  }
  for (const n of required) if (--quota[n % 12] < 0) return null
  const available: number[] = []
  for (let n = low; n <= high; n++) if (groups.has(n % 12)) available.push(n)
  // Omit unused MIDI positions, retaining their full semitone edge lengths.
  const positions = [...new Set([...original, ...available])].sort(
    (a, b) => a - b,
  )
  const at = new Int16Array(128)
  positions.forEach((n, i) => {
    at[n] = i
  })
  const classes = positions.length,
    source = classes + 12,
    sink = source + 1,
    nodes = sink + 1,
    count = original.length
  const graph: Edge[][] = Array.from({ length: nodes }, () => [])
  const edge = (from: number, to: number, capacity: number, cost: number) => {
    const forward = { to, reverse: graph[to].length, capacity, cost }
    graph[from].push(forward)
    graph[to].push({
      to: from,
      reverse: graph[from].length - 1,
      capacity: 0,
      cost: -cost,
    })
    return forward
  }
  for (const n of original) edge(source, at[n], 1, 0)
  for (let n = 1; n < positions.length; n++) {
    const gap = positions[n] - positions[n - 1]
    edge(n - 1, n, count, gap)
    edge(n, n - 1, count, gap)
  }
  const targets: { pitch: number; edge: Edge }[] = []
  for (const n of available) {
    targets.push({
      pitch: n,
      edge: edge(at[n], required.includes(n) ? sink : classes + (n % 12), 1, 0),
    })
  }
  for (let pc = 0; pc < 12; pc++)
    if (quota[pc]) edge(classes + pc, sink, quota[pc], 0)
  const potential = new Float64Array(nodes)
  const distance = new Float64Array(nodes)
  const previousNode = new Int16Array(nodes)
  const previousEdge = new Int16Array(nodes)
  let total = 0
  for (let flow = 0; flow < count; flow++) {
    distance.fill(Infinity)
    distance[source] = 0
    const heap: [number, number][] = [[0, source]]
    const push = (item: [number, number]) => {
      let i = heap.length
      heap.push(item)
      while (i > 0) {
        const parent = (i - 1) >> 1
        if (heap[parent][0] <= item[0]) break
        heap[i] = heap[parent]
        i = parent
      }
      heap[i] = item
    }
    while (heap.length) {
      const [cost, node] = heap[0]
      const last = heap.pop()
      if (heap.length && last) {
        let i = 0
        while (i * 2 + 1 < heap.length) {
          let child = i * 2 + 1
          if (child + 1 < heap.length && heap[child + 1][0] < heap[child][0])
            child++
          if (last[0] <= heap[child][0]) break
          heap[i] = heap[child]
          i = child
        }
        heap[i] = last
      }
      if (cost !== distance[node]) continue
      // Only the sink path is needed. Clipping all potential updates at its
      // settled distance keeps every residual reduced cost nonnegative.
      if (node === sink) break
      for (let i = 0; i < graph[node].length; i++) {
        const e = graph[node][i]
        if (!e.capacity) continue
        const next = cost + e.cost + potential[node] - potential[e.to]
        if (next >= distance[e.to]) continue
        distance[e.to] = next
        previousNode[e.to] = node
        previousEdge[e.to] = i
        push([next, e.to])
      }
    }
    if (!Number.isFinite(distance[sink])) return null
    for (let i = 0; i < nodes; i++)
      potential[i] += Math.min(distance[i], distance[sink])
    total += potential[sink] - potential[source]
    // Partial minimum-cost flows cannot become cheaper as more notes arrive.
    if (total >= limit) return null
    for (let node = sink; node !== source; node = previousNode[node]) {
      const e = graph[previousNode[node]][previousEdge[node]]
      e.capacity--
      graph[node][e.reverse].capacity++
    }
  }
  return targets
    .filter((target) => target.edge.capacity === 0)
    .map((target) => target.pitch)
}

const cache = new Map<string, readonly Notes[]>()
// Earliest/latest feasible octave placement bounds every sorted target rank.
// Unlike an endpoint-only bound this includes all inner voices and the exact
// pitch-class quotas. It ignores transport interactions, so it can only prune
// intervals that cannot improve the already-known exact minimum.
function intervalBound(
  original: number[],
  groups: Map<number, number[]>,
  low: number,
  high: number,
  required: number[],
) {
  const earliest = [...required],
    latest = [...required]
  for (const [pc, group] of groups) {
    const count = group.length - required.filter((n) => n % 12 === pc).length
    if (count < 0) return Infinity
    const first = low + ((pc - (low % 12) + 12) % 12)
    const last = high - (((high % 12) - pc + 12) % 12)
    if (
      (last - first) / 12 + 1 - required.filter((n) => n % 12 === pc).length <
      count
    )
      return Infinity
    let a = first,
      b = last
    for (let i = 0; i < count; i++) {
      while (required.includes(a)) a += 12
      while (required.includes(b)) b -= 12
      earliest.push(a)
      latest.push(b)
      a += 12
      b -= 12
    }
  }
  earliest.sort((a, b) => a - b)
  latest.sort((a, b) => a - b)
  return original.reduce(
    (sum, n, i) => sum + Math.max(earliest[i] - n, n - latest[i], 0),
    0,
  )
}
export function octaveCandidates(
  notes: Notes,
  locks: Locks,
  metric: "spread" | "top-line",
): readonly Notes[] {
  if (!notes.length) return []
  const original = [...notes].sort((a, b) => a - b)
  const key = `${metric}:${Number(locks.bass)}:${original.join(",")}`
  const cached = cache.get(key)
  if (cached) return cached
  const groups = new Map<number, number[]>()
  for (const n of original) {
    const group = groups.get(n % 12) ?? []
    group.push(n)
    groups.set(n % 12, group)
  }
  const best = new Map<number, { notes: number[]; distance: number }>([
    [
      metric === "spread"
        ? original[original.length - 1] - original[0]
        : original[original.length - 1],
      { notes: original, distance: 0 },
    ],
  ])
  const bass = original[0]
  const add = (low: number, high: number, ends: number[]) => {
    const target = metric === "spread" ? high - low : high
    const proposal = place(
      original,
      groups,
      low,
      high,
      ends,
      best.get(target)?.distance ?? Infinity,
    )
    if (!proposal) return
    const value =
      metric === "spread"
        ? proposal[proposal.length - 1] - proposal[0]
        : proposal[proposal.length - 1]
    const distance = proposal.reduce(
      (sum, n, i) => sum + Math.abs(n - original[i]),
      0,
    )
    if (!best.has(value) || distance < (best.get(value)?.distance ?? Infinity))
      best.set(value, { notes: proposal, distance })
  }
  const intervals: {
    low: number
    high: number
    ends: number[]
    bound: number
  }[] = []
  for (let high = locks.bass ? bass : 0; high <= 127; high++) {
    if (!groups.has(high % 12)) continue
    if (metric === "top-line") {
      intervals.push({
        low: locks.bass ? bass : 0,
        high,
        ends: locks.bass && high !== bass ? [bass, high] : [high],
        bound: intervalBound(
          original,
          groups,
          locks.bass ? bass : 0,
          high,
          locks.bass && high !== bass ? [bass, high] : [high],
        ),
      })
    } else {
      for (let low = locks.bass ? bass : 0; low <= high; low++) {
        if (locks.bass && low !== bass) break
        if (!groups.has(low % 12)) continue
        intervals.push({
          low,
          high,
          ends: low === high ? [low] : [low, high],
          bound: intervalBound(
            original,
            groups,
            low,
            high,
            low === high ? [low] : [low, high],
          ),
        })
      }
    }
  }
  // Visit the cheapest inner-rank envelopes first. More expensive intervals
  // cannot beat an existing choice, including dense imported voicings.
  intervals.sort((a, b) => a.bound - b.bound)
  for (const interval of intervals) {
    const value =
      metric === "spread" ? interval.high - interval.low : interval.high
    if ((best.get(value)?.distance ?? Infinity) <= interval.bound) continue
    add(interval.low, interval.high, interval.ends)
  }
  const result = [...best.values()].map((v) => v.notes)
  // Reuse repeated chords, with a bounded cache that cannot retain an editing
  // session's entire history.
  if (cache.size >= 64) cache.delete(cache.keys().next().value as string)
  cache.set(key, result)
  return result
}
