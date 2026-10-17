/**
 * The legacy JSON path to the Rust engine: lossless sentinels for values JSON
 * can't carry, and `debugJSON`, the diagnostic baseline the benches compare
 * the binary protocol against. BINARY_ABI.md: the JSON path is not part of
 * the normal interface; no hot or cold WasmEngine path calls it (#381).
 */
import {
  type AbiMeasurement,
  emptyMeasurement,
  type WasmRuntime,
} from "./WasmRuntime"

/** Lossless runtime sentinels; undefined fields retain JSON's omission semantics. */
export const encodeEngineJSON = (value: unknown): string =>
  JSON.stringify(value, function (key, value) {
    // Envelope identity uses JS object keys in snapshots. Keep String(id)
    // exactly, including negative and large schema-valid integers.
    if (key === "id" && Array.isArray(this.points)) return String(value)
    return typeof value === "number" && Number.isNaN(value)
      ? "#NaN"
      : value === Infinity
        ? "#Infinity"
        : value === -Infinity
          ? "#-Infinity"
          : value
  })
export const decodeEngineJSON = (text: string): unknown => {
  // Finite event batches need no recursive JS reviver per event/property.
  // Snapshots containing runtime sentinels use the lossless slow path.
  if (!text.includes('"#')) return JSON.parse(text)
  return JSON.parse(text, (_key, value) =>
    value === "#NaN"
      ? NaN
      : value === "#Infinity"
        ? Infinity
        : value === "#-Infinity"
          ? -Infinity
          : value,
  )
}

/** Explicit diagnostic baseline only. Reports a sample to the runtime's
 * `onMeasurement`, when it has one, like a batch exchange does. */
export const debugJSON = (runtime: WasmRuntime, request: unknown): unknown => {
  const sample: AbiMeasurement | null = runtime.onMeasurement
    ? emptyMeasurement()
    : null
  let start = sample ? performance.now() : 0
  const input = new TextEncoder().encode(encodeEngineJSON(request))
  if (sample) sample.encodeMs = performance.now() - start
  const output = runtime.exchangeJSONDebug(input.slice().buffer, sample)
  start = sample ? performance.now() : 0
  const result = decodeEngineJSON(new TextDecoder().decode(output))
  if (sample) {
    sample.decodeMs = performance.now() - start
    runtime.onMeasurement?.(sample)
  }
  return result
}
