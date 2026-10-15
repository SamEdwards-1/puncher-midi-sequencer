import { expect, it, vi } from "vitest"
import {
  transferOwnership,
  transportCounters,
  validateTransportObservation,
} from "./transportObservation"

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
