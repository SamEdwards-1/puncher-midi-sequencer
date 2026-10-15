import { loadBatchEngine } from "./batchEngine"
import { stepResultRecords } from "./batchResultRecords"
import { BatchWorkerEndpoint } from "./batchWorkerEndpoint"
import type { StepWorkJob } from "./StepWork"
import { runStepWork } from "./stepWorkRunner"

const endpoint = new BatchWorkerEndpoint(
  async ({ patch, operation, identity }) => {
    const { factory } = await loadBatchEngine()
    if (operation.step === undefined) throw new Error("Step job missing step")
    const job: StepWorkJob =
      operation.kind === "export"
        ? {
            id: identity.job,
            kind: "midi",
            patch,
            step: operation.step,
            options: operation.options,
          }
        : {
            id: identity.job,
            kind: operation.mode === "events" ? "events" : "preview",
            patch,
            step: operation.step,
            accentAmount: operation.accentAmount ?? 20,
          }
    const result = runStepWork(job, factory)
    return {
      records: stepResultRecords(result),
      ...(result.kind === "preview"
        ? { voiceDots: result.preview.voiceDots }
        : {}),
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
  throw new Error("Step batch could not be read")
}
