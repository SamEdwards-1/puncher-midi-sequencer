import { MidiExporter } from "__batch_midi"
import { canonical } from "__batch_model"
import { fixture } from "__batch_probe"
import { BatchPatchSender } from "__batch_sender"
import { snapshotExportPatch } from "__batch_snapshot"
import { StepWork } from "__batch_step"

const options = {
  voices: [0, 1, 2, 3],
  ccs: [{ cc: 74, channel: 1 }],
  layout: "combined",
  passes: 1,
  seed: 17,
  accentAmount: 20,
}
const hash = async (b) =>
  Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", b)), (x) =>
    x.toString(16).padStart(2, "0"),
  ).join("")
const wait = (p) =>
  Promise.race([
    p,
    new Promise((_, reject) =>
      setTimeout(() => reject(Error("Cold job deadline")), 15000),
    ),
  ])
const operation = {
  kind: "preview",
  mode: "step",
  step: 0,
  accentAmount: 20,
  budget: 256,
}
export function attachColdProbe() {
  window.__coldCPU = () => {
    const patch = fixture(256)
    for (let i = 0; i < 60; i++)
      new BatchPatchSender().prepare(1, 1, patch, operation)
    return true
  }
  window.__cold343 = async (points) => {
    const patch = fixture(points),
      jobs = [],
      phases = []
    for (let i = 0; i < 3; i++) {
      const work = new StepWork()
      try {
        const start = performance.now()
        let result
        const promise = new Promise((resolve, reject) => {
          const off = work.subscribe(() => {
            const value = work.readPreview(patch, 0, 20)
            if (value.status === "unavailable") {
              off()
              reject(Error("Preview failed"))
            } else if (value.revision !== null) {
              off()
              result = value
              resolve()
            }
          })
          work.requestPreview(patch, 0, 20)
        })
        const syncMs = performance.now() - start
        await wait(promise)
        const totalMs = performance.now() - start
        const { revision, ...content } = result
        jobs.push({
          task: "preview",
          index: i,
          syncMs,
          totalMs,
          hash: await hash(new TextEncoder().encode(canonical(content))),
        })
      } finally {
        work.dispose()
      }
      const exporter = new MidiExporter()
      let file
      try {
        const start = performance.now()
        const promise = exporter.save(
          {
            streamCopyLater: () =>
              Promise.resolve({
                write: async (bytes) => {
                  file = new Uint8Array(bytes)
                },
                close: async () => "memory.mid",
                abort: async () => {
                  throw Error("Abort")
                },
              }),
          },
          "memory.mid",
          { patch, options },
        )
        const syncMs = performance.now() - start
        await wait(promise)
        const totalMs = performance.now() - start
        if (!file || file.length < 14) throw Error("MIDI missing")
        jobs.push({
          task: "midi",
          index: i,
          syncMs,
          totalMs,
          bytes: file.length,
          hash: await hash(file),
        })
      } finally {
        exporter.dispose()
      }
    }
    const url = URL.createObjectURL(
        new Blob(["onmessage=()=>postMessage(1)"], { type: "text/javascript" }),
      ),
      worker = new Worker(url)
    try {
      for (let i = 0; i < 7; i++) {
        globalThis.__coldTrace = []
        const begin = performance.now(),
          packet = new BatchPatchSender().prepare(1, 1, patch, operation),
          encodeMs = performance.now() - begin,
          trace = globalThis.__coldTrace.slice()
        const before = performance.now(),
          owned = snapshotExportPatch(patch, null),
          snapshotColdMs = performance.now() - before
        const warm = performance.now(),
          unchanged = snapshotExportPatch(patch, owned),
          snapshotWarmMs = performance.now() - warm
        if (unchanged !== owned || owned === patch) throw Error("Ownership")
        const ack = new Promise((resolve, reject) => {
            worker.onmessage = resolve
            worker.onerror = reject
          }),
          post = performance.now()
        worker.postMessage({ patch, operation })
        const objectPostMs = performance.now() - post
        await wait(ack)
        phases.push({
          index: i,
          lifetime: i < 2 ? "warmup" : "measured",
          encodeMs,
          snapshotColdMs,
          snapshotWarmMs,
          objectPostMs,
          trace,
          bytes: packet.buffer.byteLength,
          hash: await hash(packet.buffer),
        })
      }
    } finally {
      worker.terminate()
      URL.revokeObjectURL(url)
    }
    return { points, jobs, phases, visibility: document.visibilityState }
  }
}
