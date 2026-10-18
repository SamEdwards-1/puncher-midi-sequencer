import { playRound } from "@midiseq/core"
import {
  BatchWorkerEndpoint,
  installBatchWorker,
  postToPage,
} from "./BatchWorkerEndpoint"
import { loadBatchEngine } from "./batchEngine"
import { preparedRecords } from "./batchResultRecords"
import { prepareNotes } from "./previewResult"

installBatchWorker(
  new BatchWorkerEndpoint(async ({ patch, operation }) => {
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
  }, postToPage),
)
