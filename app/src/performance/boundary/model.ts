/** Compare the complete consumer value outside timing; no lossy hash comparison. */
export const canonical = (value: unknown): string =>
  JSON.stringify(value, (_key, item) => {
    if (typeof item === "number" && !Number.isFinite(item))
      return { $number: String(item) }
    if (item !== null && typeof item === "object" && !Array.isArray(item))
      return Object.fromEntries(
        Object.keys(item)
          .sort()
          .map((key) => [key, item[key]]),
      )
    return item
  })
export const median = (values: number[]): number => {
  if (values.length === 0) throw new Error("Empty sample")
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2
}
/** Exploratory order statistics, never confidence bounds. No pooled workers. */
export const distribution = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b)
  const percentile = (p: number) => sorted[Math.ceil(p * sorted.length) - 1]
  return {
    count: values.length,
    p50: median(values),
    p95: values.length >= 20 ? percentile(0.95) : null,
    p99: values.length >= 100 ? percentile(0.99) : null,
    max: sorted[sorted.length - 1],
  }
}
export const summarizeWorkers = (values: number[][]) =>
  median(values.map(median))
export const jsonBytes = (value: unknown) =>
  new TextEncoder().encode(JSON.stringify(value)).byteLength
export type Backend = "typescript" | "wasm"
export type Task =
  | "resident"
  | "unchanged"
  | "scalar"
  | "drag"
  | "preview"
  | "midi"
  | "audioEvents"
export const TASKS: Task[] = [
  "resident",
  "unchanged",
  "scalar",
  "drag",
  "preview",
  "midi",
  "audioEvents",
]
export const PLAN = {
  schema: 1,
  seed: 17,
  workers: 5,
  warmups: 3,
  samples: 8,
  windows: 128,
  edits: 8,
  budget: 4096,
  liveTicks: 8,
  liveTickMs: 250,
  contentionMs: 120,
} as const
