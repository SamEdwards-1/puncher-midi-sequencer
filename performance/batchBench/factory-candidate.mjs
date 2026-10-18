import { ResidentBatchEngines } from "__batch_resident"
// The resident pool has no profiling hook (#381): wrap the runtime's
// batchBuffer for the command mix, and read the ABI sample the runtime's
// onMeasurement delivered for that exchange. workerDecodeMs is 0 here: the
// pool decodes after batchBuffer returns, outside this wrapper.
export const createFactory = (runtime, profile, lastMeasurement) => {
  const batchBuffer = runtime.batchBuffer.bind(runtime)
  runtime.batchBuffer = (commands, identity) => {
    const result = batchBuffer(commands, identity)
    profile({
      ...lastMeasurement(),
      phase: "nativeBatch",
      workerDecodeMs: 0,
      commands: commands.map((command) => command.kind),
    })
    return result
  }
  return new ResidentBatchEngines(runtime, 2)
}
