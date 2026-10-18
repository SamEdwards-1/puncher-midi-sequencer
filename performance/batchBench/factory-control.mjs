export function createFactory(runtime, profile, lastMeasurement) {
  const batch = runtime.batch.bind(runtime)
  runtime.batch = (commands, identity) => {
    const result = batch(commands, identity)
    profile({
      ...lastMeasurement(),
      phase: "nativeBatch",
      workerDecodeMs: 0,
      commands: commands.map((c) => c.kind),
    })
    return result
  }
  return { factory: runtime.createEngine, dispose() {} }
}
