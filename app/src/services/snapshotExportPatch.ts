import { BINARY_LIMITS, type PatchJSON } from "@midiseq/core"

/** Own mutable file-export API input synchronously; sharing is only with our prior snapshot. */
export const snapshotExportPatch = (
  patch: PatchJSON,
  previous: PatchJSON | null,
): PatchJSON => {
  let items = 0
  const take = (next: unknown, before: unknown, depth: number): unknown => {
    if (++items > BINARY_LIMITS.items || depth > BINARY_LIMITS.depth)
      throw new Error("Export snapshot exceeds binary value limits")
    if (
      next === null ||
      next === undefined ||
      typeof next === "boolean" ||
      typeof next === "number"
    )
      return next
    if (typeof next === "string") {
      if (next.length * 2 > BINARY_LIMITS.stringBytes)
        throw new Error("Export snapshot string limit")
      return next
    }
    if (next instanceof Uint8Array) {
      if (next.byteLength > BINARY_LIMITS.bytes)
        throw new Error("Export snapshot byte limit")
      return before instanceof Uint8Array &&
        before.length === next.length &&
        next.every((byte, i) => byte === before[i])
        ? before
        : next.slice()
    }
    if (Array.isArray(next)) {
      if (next.length > BINARY_LIMITS.items)
        throw new Error("Export snapshot array limit")
      const old = Array.isArray(before) ? before : undefined
      let owned = old?.length === next.length ? null : new Array(next.length)
      for (let i = 0; i < next.length; i++) {
        const child = take(next[i], old?.[i], depth + 1)
        if (owned || !Object.is(child, old?.[i])) {
          owned ??= old ? old.slice() : []
          owned[i] = child
        }
      }
      return owned ?? old
    }
    if (
      typeof next !== "object" ||
      (Object.getPrototypeOf(next) !== Object.prototype &&
        Object.getPrototypeOf(next) !== null)
    )
      throw new Error("Unsupported Export snapshot value")
    const keys = Object.keys(next)
    if (keys.length > BINARY_LIMITS.items)
      throw new Error("Export snapshot object limit")
    const old =
      before !== null &&
      typeof before === "object" &&
      !Array.isArray(before) &&
      !(before instanceof Uint8Array)
        ? (before as Record<string, unknown>)
        : undefined
    const oldKeys = old ? Object.keys(old) : []
    let owned: Record<string, unknown> | null =
      old && oldKeys.length === keys.length ? null : {}
    for (const key of keys) {
      if (
        ["__proto__", "constructor", "prototype"].includes(key) ||
        key.length * 2 > BINARY_LIMITS.stringBytes
      )
        throw new Error("Invalid Export snapshot key")
      const child = take(
        (next as Record<string, unknown>)[key],
        old?.[key],
        depth + 1,
      )
      if (
        owned ||
        !old ||
        !Object.hasOwn(old, key) ||
        !Object.is(child, old[key])
      ) {
        owned ??= { ...old }
        owned[key] = child
      }
    }
    if (owned)
      for (const key of oldKeys)
        if (!Object.hasOwn(next, key)) delete owned[key]
    return owned ?? old
  }
  return take(patch, previous, 0) as PatchJSON
}
