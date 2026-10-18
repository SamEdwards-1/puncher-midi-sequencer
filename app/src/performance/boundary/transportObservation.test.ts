import { expect, it, vi } from "vitest"
import {
  inspectPlaybackTransport,
  transferOwnership,
  transportCounters,
  validateTransportObservation,
} from "./transportObservation"
import {
  liveSnapshotReply,
  snapshotFrameView,
} from "./transportObservation.fixtures"

it("rejects accessor transfer lists without evaluating their entries before native dispatch", () => {
  const data = new ArrayBuffer(64),
    read = vi.fn(() => data),
    transfer: Transferable[] = []
  Object.defineProperty(transfer, "0", { get: read, configurable: true })
  expect(transferOwnership(data, { transfer })).toBeNull()
  expect(read).not.toHaveBeenCalled()
})
const observed = () => ({
  ...transportCounters(),
  objectPackets: 1,
  commandRecords: 1,
  patchCommands: 1,
  objectReplies: 1,
  replyRecords: 1,
  commandTags: { patch: 1 } as Record<string, number>,
  replyTags: { batch: 1 },
})
it.each([
  "patch",
  "render",
  "reply",
  "unknown",
])("rejects inconsistent %s tag counters before accepting transport evidence", (kind) => {
  const value = observed()
  if (kind === "patch") value.patchCommands = 99
  if (kind === "render") value.renderCommands = 99
  if (kind === "reply") value.replyRecords = 99
  if (kind === "unknown") value.commandTags = { unknown: 1 }
  expect(() => validateTransportObservation(value)).toThrow(
    /Inconsistent playback transport/,
  )
})

it.each([
  0, 1, 2,
])("observes MSQR mode%s inside MSQB bytes48 without decoding opaque event/snapshot graphs", (mode) => {
  const result = inspectPlaybackTransport(liveSnapshotReply(mode), "reply")
  expect(result).toMatchObject({
    format: "msqb",
    records: 4,
    snapshotFrames: 1,
    snapshotRounds: 1,
    tags: { 32: 1, 40: 1, 41: 1, 48: 1 },
  })
})
it.each([
  "version",
  "count",
  "reserved",
  "mode",
  "tag",
  "id",
  "length",
  "base",
  "expanded",
])("rejects unsupported MSQR %s framing without decoding snapshot bytes", (corruption) => {
  const packet = liveSnapshotReply(
      corruption === "expanded" ? 1 : 0,
      1,
      corruption === "expanded" ? 3 : 1,
    ),
    view = snapshotFrameView(packet)
  if (corruption === "version") view.setUint16(4, 99, true)
  if (corruption === "count") view.setUint32(8, 129, true)
  if (corruption === "reserved") view.setUint16(6, 1, true)
  if (corruption === "mode") view.setUint8(33, 3)
  if (corruption === "tag") view.setUint16(60, 49, true)
  if (corruption === "id") view.setFloat64(36, Infinity, true)
  if (corruption === "length")
    new DataView(packet).setUint32(120, view.byteLength + 1, true)
  if (corruption === "base") view.setFloat64(16, NaN, true)
  if (corruption === "expanded")
    for (let i = 0; i < 3; i++) {
      const at = 24 + i * 44
      view.setUint32(at + 20, 16 * 1024 * 1024 - 8, true)
      view.setUint32(at + 32, 16 * 1024 * 1024, true)
    }
  expect(inspectPlaybackTransport(packet, "reply")).toHaveProperty("error")
})
it("rejects inconsistent snapshot-frame counters before freezing transport evidence", () => {
  const value = {
    ...observed(),
    replySnapshotFrames: 1,
    replySnapshotRounds: 0,
  }
  expect(() => validateTransportObservation(value)).toThrow(
    /snapshot|record counts/i,
  )
})
