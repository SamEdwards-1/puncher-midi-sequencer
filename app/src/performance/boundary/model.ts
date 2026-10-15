/** Compare complete consumer values outside timing, including JS value distinctions. */
export const canonical = (value: unknown): string => {
  const tagged = (item: unknown): unknown => {
    if (item === null) return ["null"]
    if (typeof item === "number")
      return [
        "number",
        Object.is(item, -0)
          ? "-0"
          : Number.isFinite(item)
            ? item
            : String(item),
      ]
    if (typeof item === "undefined") return ["undefined"]
    if (typeof item === "string" || typeof item === "boolean")
      return [typeof item, item]
    if (ArrayBuffer.isView(item))
      return [
        "view",
        item.constructor.name,
        Array.from(
          new Uint8Array(item.buffer, item.byteOffset, item.byteLength),
        ),
      ]
    if (Array.isArray(item)) return ["array", item.map(tagged)]
    if (typeof item === "object") {
      const object = item as Record<string, unknown>
      return [
        "object",
        Object.keys(object)
          .sort()
          .map((key) => [key, tagged(object[key])]),
      ]
    }
    throw new Error("Unsupported parity value")
  }
  return JSON.stringify(tagged(value))
}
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
  schema: 2,
  diagnosticSchema: 1,
  serviceTransportSchema: 1,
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
