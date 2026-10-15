import { playRound } from "@midiseq/core"
import { loadBatchEngine } from "./batchEngine"
import { preparedRecords } from "./batchResultRecords"
import { BatchWorkerEndpoint } from "./batchWorkerEndpoint"
import { prepareNotes } from "./previewResult"

const endpoint = new BatchWorkerEndpoint(
  async ({ patch, operation }) => {
    if (
      operation.kind !== "preview" ||
      operation.mode !== "round" ||
      !operation.from
    )
      throw new Error("Invalid round job")
    const { factory } = await loadBatchEngine()
    const engine = factory(patch, {
      accentAmount: operation.accentAmount,
      from: operation.from,
    })
    try {
      const round = playRound(engine)
      return { records: preparedRecords(prepareNotes(round.notes, round.dots)) }
    } finally {
      engine.dispose?.()
    }
  },
  (buffer) => self.postMessage(buffer, { transfer: [buffer] }),
)
self.onmessage = ({ data }: MessageEvent<ArrayBuffer>) => {
  return endpoint.receive(data).catch((error) => {
    setTimeout(() => {
      throw error
    }, 0)
  })
}
self.onmessageerror = () => {
  throw new Error("Round batch could not be read")
}
