/** Observation only: reads headers and record prefixes, never command/event payloads. */
export const TRANSPORT_SCHEMA = 2
export const SERVICE_TRANSPORT_SCHEMA = 2
const commandTags = new Set([1, 2, 3, 4, 5, 6, 7, 8, 10, 18, 22, 23])
const replyTags = new Set([
  32, 33, 34, 35, 36, 37, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50,
])
const patchTags = new Set([2, 18, 22, 23])
const kinds = new Set([
  "init",
  "patch",
  "actions",
  "selectedVoice",
  "accent",
  "queue",
  "start",
  "pause",
  "resume",
  "stop",
  "render",
])
const identity = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0
export interface PacketObservation {
  format: "object" | "msqb"
  sequence?: number
  revision?: number
  run?: number
  bytes: number | null
  records: number
  patches: number
  renders: number
  snapshotFrames: number
  snapshotRounds: number
  tags: Record<string, number>
}
export type Observation = PacketObservation | { error: string }
// Descriptor reads avoid evaluating payload/accessor graphs before native structured clone.
const own = (object: unknown, key: string): unknown => {
  if (!object || typeof object !== "object")
    throw new Error("Expected transport object")
  const property = Object.getOwnPropertyDescriptor(object, key)
  if (property && !("value" in property))
    throw new Error("Accessor transport metadata")
  return property?.value
}
/** Inspect only MSQR framing/prefixes. Never reconstruct a base, decode a
 * snapshot/event, or read changed-run contents. Production owns domain checks. */
function snapshotRounds(
  view: DataView,
  payload: number,
  length: number,
): number {
  if (length < 28 || view.getUint32(payload, true) !== length - 4)
    throw Error("MSQR byte framing")
  const start = payload + 4,
    end = payload + length,
    count = view.getUint32(start + 8, true),
    base = view.getFloat64(start + 16, true)
  if (
    view.getUint32(start, true) !== 0x5251534d ||
    view.getUint16(start + 4, true) !== 1 ||
    view.getUint16(start + 6, true) ||
    view.getUint32(start + 12, true) ||
    count < 1 ||
    count > 128 ||
    !identity(base)
  )
    throw Error("Unsupported MSQR header")
  let at = start + 24,
    total = 0,
    previousLength: number | null = null
  for (let i = 0; i < count; i++) {
    if (at > end - 36) throw Error("MSQR round prefix")
    const beat = view.getFloat64(at, true),
      step = view.getUint8(at + 8),
      mode = view.getUint8(at + 9),
      id = view.getFloat64(at + 12, true),
      prefix = view.getUint32(at + 20, true),
      suffix = view.getUint32(at + 24, true),
      middle = view.getUint32(at + 28, true),
      full = view.getUint32(at + 32, true)
    if (
      !Number.isFinite(beat) ||
      (step !== 255 && step > 63) ||
      mode > 2 ||
      view.getUint16(at + 10, true) ||
      !identity(id) ||
      id !== base + i + 1 ||
      full < 8 ||
      full % 8 ||
      full > 32 * 1024 * 1024 - 64
    )
      throw Error("Unsupported MSQR round header")
    total += full
    if (total > 32 * 1024 * 1024) throw Error("MSQR cumulative snapshot budget")
    at += 36
    if (middle > end - at || (mode !== 0 && base + i === 0))
      throw Error("MSQR round length/base")
    if (mode === 2) {
      if (
        prefix ||
        suffix ||
        middle < 4 ||
        (previousLength !== null && full !== previousLength)
      )
        throw Error("MSQR run framing")
    } else {
      if (
        prefix + suffix + middle !== full ||
        (mode === 0 && (prefix || suffix)) ||
        (previousLength !== null && prefix + suffix > previousLength)
      )
        throw Error("MSQR prefix framing")
      if (mode === 0) {
        if (
          middle < 8 ||
          view.getUint16(at, true) !== 42 ||
          view.getUint16(at + 2, true)
        )
          throw Error("Unsupported MSQR full snapshot tag")
        const recordEnd = 8 + view.getUint32(at + 4, true)
        if (Math.ceil(recordEnd / 8) * 8 !== full)
          throw Error("MSQR snapshot record length")
      }
    }
    at += middle
    previousLength = full
  }
  if (at !== end) throw Error("Trailing MSQR framing")
  return count
}
export function inspectPlaybackTransport(
  data: unknown,
  direction: "send" | "reply",
): Observation {
  try {
    if (!(data instanceof ArrayBuffer)) {
      const kind =
        direction === "send"
          ? own(own(data, "command"), "kind")
          : own(data, "kind")
      if (
        typeof kind !== "string" ||
        !(direction === "send"
          ? kinds.has(kind)
          : ["ready", "batch", "ack", "resync", "error"].includes(kind))
      )
        throw new Error("Unknown object transport kind")
      const control =
        direction === "reply" && (kind === "ready" || kind === "error")
      const sequence = control ? undefined : own(data, "sequence"),
        revision = control ? undefined : own(data, "revision"),
        run = control ? undefined : own(data, "run")
      if (
        !control &&
        (!identity(sequence) || !identity(revision) || !identity(run))
      )
        throw new Error("Invalid object transport identity")
      return {
        format: "object",
        sequence: sequence as number | undefined,
        revision: revision as number | undefined,
        run: run as number | undefined,
        bytes: null,
        records: control ? 0 : 1,
        patches: kind === "patch" ? 1 : 0,
        renders: kind === "render" ? 1 : 0,
        snapshotFrames: 0,
        snapshotRounds: 0,
        tags: { [kind]: 1 },
      }
    }
    const bytes = data.byteLength
    if (bytes < 64 || bytes > 32 * 1024 * 1024)
      throw new Error("Binary transport length")
    const view = new DataView(data),
      group = view.getUint16(6, true),
      count = view.getUint32(12, true)
    if (
      view.getUint32(0, true) !== 0x4251534d ||
      view.getUint16(4, true) !== 1 ||
      view.getUint32(8, true) !== bytes ||
      view.getUint32(56, true) ||
      view.getUint32(60, true) ||
      (direction === "send" ? group !== 1 : group !== 2 && group !== 3) ||
      count > (direction === "send" ? 512 : 131072) ||
      view.getFloat64(40, true) !== -1 ||
      view.getFloat64(48, true) !== 0
    )
      throw new Error("Unsupported binary transport header")
    const sequence = view.getFloat64(16, true),
      revision = view.getFloat64(24, true),
      run = view.getFloat64(32, true)
    if (!identity(sequence) || !identity(revision) || !identity(run))
      throw new Error("Invalid binary transport identity")
    let at = 64,
      patches = 0,
      renders = 0,
      frames = 0,
      rounds = 0
    const tags: Record<string, number> = {}
    for (let i = 0; i < count; i++) {
      if (at > bytes - 8) throw new Error("Truncated binary record prefix")
      const tag = view.getUint16(at, true),
        length = view.getUint32(at + 4, true)
      if (
        view.getUint16(at + 2, true) ||
        !(direction === "send"
          ? commandTags.has(tag)
          : group === 3
            ? tag === 63
            : replyTags.has(tag))
      )
        throw new Error("Unsupported binary record tag/flags")
      tags[tag] = (tags[tag] ?? 0) + 1
      if (direction === "send" && patchTags.has(tag)) patches++
      if (direction === "send" && tag === 10) renders++
      const payload = at + 8
      at += 8 + length
      if (at > bytes) throw new Error("Binary record length")
      if (direction === "reply" && group === 2 && tag === 48) {
        frames++
        rounds += snapshotRounds(view, payload, length)
      }
      const aligned = Math.ceil(at / 8) * 8
      if (aligned > bytes) throw new Error("Binary record padding length")
      while (at < aligned)
        if (view.getUint8(at++))
          throw new Error("Nonzero binary record padding")
    }
    if (at !== bytes) throw new Error("Trailing binary transport bytes")
    return {
      format: "msqb",
      sequence,
      revision,
      run,
      bytes,
      records: count,
      patches,
      renders,
      snapshotFrames: frames,
      snapshotRounds: rounds,
      tags,
    }
  } catch (error) {
    return { error: String(error) }
  }
}
export function transferOwnership(
  data: unknown,
  options?: StructuredSerializeOptions | Transferable[],
): boolean | null {
  try {
    if (!(data instanceof ArrayBuffer)) return false
    const transfers = Array.isArray(options)
      ? options
      : options
        ? own(options, "transfer")
        : []
    if (transfers === undefined) return false
    if (!Array.isArray(transfers) || transfers.length > 64) return null
    let matched = false
    for (let i = 0; i < transfers.length; i++) {
      const entry = Object.getOwnPropertyDescriptor(transfers, String(i))
      if (!entry || !("value" in entry)) return null
      if (entry.value === data) matched = true
    }
    return matched
  } catch {
    return null
  }
}
export const isPlaybackWorker = (url: string | URL) => {
  try {
    return /(?:^|\/)playback\.worker(?:[-.]|$)/.test(
      new URL(String(url), location.href).pathname,
    )
  } catch {
    return false
  }
}
export const transportCounters = () => ({
  schema: TRANSPORT_SCHEMA,
  objectPackets: 0,
  binaryPackets: 0,
  commandRecords: 0,
  patchCommands: 0,
  renderCommands: 0,
  binaryBytes: 0,
  transferredBinaryPackets: 0,
  detachedBinaryPackets: 0,
  clonedBinaryPackets: 0,
  objectReplies: 0,
  binaryReplies: 0,
  replyRecords: 0,
  replyBinaryBytes: 0,
  replySnapshotFrames: 0,
  replySnapshotRounds: 0,
  unsupportedMessages: 0,
  ownershipFailures: 0,
  pendingBinaryPacketHighWater: 0,
  runMismatchReplies: 0,
  identityMismatchReplies: 0,
  commandTags: {} as Record<string, number>,
  replyTags: {} as Record<string, number>,
})
export const addTags = (
  target: Record<string, number>,
  source: Record<string, number>,
) => {
  for (const [tag, count] of Object.entries(source))
    target[tag] = (target[tag] ?? 0) + count
}

/** New schema2 captures fail closed; legacy schema1 evidence is handled by callers. */
export function validateTransportObservation(
  value: unknown,
  { requirePatch = true }: { requirePatch?: boolean } = {},
): void {
  if (!value || typeof value !== "object")
    throw new Error("Missing playback transport observation")
  const own = value as Record<string, unknown>
  if (own.schema !== TRANSPORT_SCHEMA)
    throw new Error("Unsupported playback transport schema")
  for (const [key, expected] of Object.entries(transportCounters())) {
    if (key === "schema" || typeof expected !== "number") continue
    const count = own[key]
    if (typeof count !== "number" || !Number.isSafeInteger(count) || count < 0)
      throw new Error(`Missing playback transport counter ${key}`)
  }
  const n = (key: string) => own[key] as number
  if (n("unsupportedMessages") || n("ownershipFailures"))
    throw new Error("Unsupported playback transport observation")
  if (
    (!n("objectPackets") && !n("binaryPackets")) ||
    (requirePatch && !n("patchCommands"))
  )
    throw new Error("Unobserved playback transport edits")
  if (
    n("transferredBinaryPackets") + n("clonedBinaryPackets") !==
      n("binaryPackets") ||
    n("detachedBinaryPackets") !== n("transferredBinaryPackets") ||
    n("binaryBytes") < n("binaryPackets") * 64 ||
    (n("binaryPackets") === 0 && n("binaryBytes") !== 0) ||
    n("replyBinaryBytes") < n("binaryReplies") * 64 ||
    (n("binaryReplies") === 0 && n("replyBinaryBytes") !== 0)
  )
    throw new Error("Inconsistent playback transport ownership/bytes")
  const tags = (value: unknown, allowed: Set<string>) => {
    if (!value || typeof value !== "object" || Array.isArray(value))
      throw new Error("Inconsistent playback transport record counts")
    const entries = Object.entries(value)
    if (
      entries.some(
        ([key, count]) =>
          !allowed.has(key) ||
          typeof count !== "number" ||
          !Number.isSafeInteger(count) ||
          count < 0,
      )
    )
      throw new Error("Inconsistent playback transport record counts")
    return value as Record<string, number>
  }
  const command = tags(
    own.commandTags,
    new Set([...kinds, ...[...commandTags].map(String)]),
  )
  const replyKinds = ["ready", "batch", "ack", "resync", "error"]
  const reply = tags(
    own.replyTags,
    new Set([...replyKinds, ...[...replyTags, 63].map(String)]),
  )
  const sum = (values: Record<string, number>, keys = Object.keys(values)) =>
    keys.reduce((total, key) => total + (values[key] ?? 0), 0)
  if (
    sum(command) !== n("commandRecords") ||
    sum(command, [...kinds]) !== n("objectPackets") ||
    sum(command, ["patch", ...[...patchTags].map(String)]) !==
      n("patchCommands") ||
    sum(command, ["render", "10"]) !== n("renderCommands") ||
    sum(reply) - sum(reply, ["ready", "error"]) !== n("replyRecords") ||
    sum(reply, replyKinds) !== n("objectReplies") ||
    n("replySnapshotFrames") !== (reply[48] ?? 0) ||
    n("replySnapshotFrames") > n("binaryReplies") ||
    n("replySnapshotRounds") < n("replySnapshotFrames") ||
    n("replySnapshotRounds") > 128 * n("replySnapshotFrames")
  )
    throw new Error("Inconsistent playback transport record counts")
}

/** Versioned service audit: all-worker lengths and shape surrogates remain separate. */
export function validateServiceObservation(
  value: unknown,
  requirePatch = false,
): void {
  if (
    !value ||
    typeof value !== "object" ||
    (value as Record<string, unknown>).schema !== SERVICE_TRANSPORT_SCHEMA
  )
    throw new Error("Missing or unsupported service transport observation")
  const audit = value as Record<string, unknown>
  for (const key of [
    "sentMessages",
    "receivedMessages",
    "sentObjectJSONShapeBytes",
    "receivedObjectJSONShapeBytes",
    "sentArrayBufferBytes",
    "receivedArrayBufferBytes",
    "pendingRenderHighWater",
    "pendingAtEnd",
  ]) {
    const value = audit[key]
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)
      throw new Error(`Missing service transport counter ${key}`)
  }
  validateTransportObservation(audit.transport, { requirePatch })
  const transport = audit.transport as ReturnType<typeof transportCounters>
  if (
    (audit.sentMessages as number) <
      transport.objectPackets + transport.binaryPackets ||
    (audit.receivedMessages as number) <
      transport.objectReplies + transport.binaryReplies ||
    (audit.sentArrayBufferBytes as number) < transport.binaryBytes ||
    (audit.receivedArrayBufferBytes as number) < transport.replyBinaryBytes ||
    (audit.pendingAtEnd as number) > (audit.pendingRenderHighWater as number)
  )
    throw new Error("Inconsistent service transport totals")
}
