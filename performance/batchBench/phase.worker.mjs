import wasmURL from "__batch_wasm?url"
import { createEngine, WasmRuntime } from "@midiseq/core"
import { createFactory } from "__batch_factory"
import { canonical } from "__batch_model"
import { runStepWork } from "__batch_runner"
import { audioTimeline } from "__batch_timeline"

const hash = async (value) =>
  Array.from(
    new Uint8Array(
      await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(canonical(value)),
      ),
    ),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("")
self.onmessage = async ({ data: { patch } }) => {
  try {
    const rows = []
    const empty = () => ({
      nativeCalls: 0,
      inputBytes: 0,
      outputBytes: 0,
      encodeMs: 0,
      allocMs: 0,
      copyInMs: 0,
      invokeMs: 0,
      copyOutMs: 0,
      decodeMs: 0,
      freeMs: 0,
      workerDecodeMs: 0,
      resetSnapshotMs: 0,
      resetSnapshotsBuilt: 0,
      commands: {},
    })
    let samples = empty()
    const profile = (sample) => {
      if (sample.phase === "resetSnapshot") {
        samples.resetSnapshotsBuilt++
        samples.resetSnapshotMs += sample.ms
        return
      }
      samples.nativeCalls++
      for (const key of [
        "inputBytes",
        "outputBytes",
        "encodeMs",
        "allocMs",
        "copyInMs",
        "invokeMs",
        "copyOutMs",
        "decodeMs",
        "freeMs",
        "workerDecodeMs",
      ])
        samples[key] += sample[key] ?? 0
      for (const kind of sample.commands)
        samples.commands[kind] = (samples.commands[kind] ?? 0) + 1
    }
    for (const task of ["preview", "midi", "audioEvents"]) {
      let runtime = null,
        owner = { factory: createEngine, dispose() {} },
        lastMeasurement = null
      if (import.meta.env.VITE_BATCH_ENGINE === "wasm") {
        runtime = new WasmRuntime(
          (
            await WebAssembly.instantiate(
              await (await fetch(wasmURL)).arrayBuffer(),
            )
          ).instance,
          {
            onMeasurement: (sample) => {
              lastMeasurement = sample
            },
          },
        )
        owner = createFactory(runtime, profile, () => lastMeasurement)
      }
      try {
        for (let i = 0; i < 12; i++) {
          samples = empty()
          const start = performance.now()
          let value, second
          if (task === "audioEvents") {
            const options = {
              passes: 1,
              seed: 17,
              accentAmount: 20,
              modulationCCs: true,
            }
            value = [...audioTimeline(patch, options, owner.factory)]
            second = [...audioTimeline(patch, options, owner.factory)]
          } else
            value = runStepWork(
              task === "midi"
                ? {
                    id: i + 1,
                    kind: "midi",
                    patch,
                    step: 0,
                    options: {
                      voices: [0, 1, 2, 3],
                      ccs: [{ cc: 74, channel: 1 }],
                      layout: "combined",
                      passes: 1,
                      seed: 17,
                      accentAmount: 20,
                    },
                  }
                : {
                    id: i + 1,
                    kind: "preview",
                    patch,
                    step: 0,
                    accentAmount: 20,
                  },
              owner.factory,
            )
          const totalMs = performance.now() - start
          if (second && canonical(value) !== canonical(second))
            throw Error("Two-pass audio timeline drift")
          if (task === "preview") {
            const { revision: _revision, ...preview } = value.preview
            value = preview
          } else if (task === "midi") value = value.bytes
          rows.push({
            task,
            index: i,
            lifetime: i === 0 ? "cold" : i <= 3 ? "warmup" : "warm",
            totalMs,
            phases: { ...samples, commands: { ...samples.commands } },
            linearMemoryBytes: runtime?.memoryBytes ?? null,
            hash: await hash(value),
          })
        }
      } finally {
        owner.dispose()
      }
    }
    self.postMessage({ rows })
  } catch (error) {
    self.postMessage({ error: String(error?.stack ?? error) })
  }
}
