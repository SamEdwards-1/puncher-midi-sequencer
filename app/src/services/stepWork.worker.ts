import { loadBatchEngine } from "./batchEngine"
import type { StepWorkJob } from "./StepWork"
import { runStepWork } from "./stepWorkRunner"

self.onmessage = async ({ data }: MessageEvent<StepWorkJob>) => {
  try {
    const { factory } = await loadBatchEngine()
    const result = runStepWork(data, factory)
    if (result.kind === "midi") {
      self.postMessage(result, { transfer: [result.bytes.buffer] })
    } else {
      self.postMessage(result)
    }
  } catch (error) {
    // An async handler's rejected promise is not a Worker error event.
    // Surface it through the existing StepWork unavailable/failure path.
    setTimeout(() => {
      throw error
    }, 0)
  }
}
