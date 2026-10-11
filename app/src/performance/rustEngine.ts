import { createDemoPatch, Engine } from "@midiseq/core"
import { playbackFixture } from "./fixtures"
import type { RustJob, RustTask } from "./rustEngine.worker"

/** Bounded comparison including worker startup, posting, WASM init and marshaling.
 * It returns actual consumer payloads, then compares them outside timed regions.
 * No synth/codec benchmark is implied by the audio event-generation measurement.
 */
export const measureRustEngine = async (repeats = 3) => {
  const results: object[] = []
  const fixtures = [createDemoPatch(), playbackFixture("long", 256)]
  for (const patch of fixtures) {
    const engine = new Engine(patch, { seed: 17 })
    engine.start()
    engine.render(0)
    const from = engine.snapshot()
    for (const task of [
      "preview",
      "round",
      "midi",
      "audioEvents",
      "snapshot",
    ] as RustTask[]) {
      const expected: unknown[] = []
      for (const mode of ["typescript", "wasm"] as const) {
        const startWorker = performance.now()
        const worker = new Worker(
          new URL("./rustEngine.worker.ts", import.meta.url),
          { type: "module" },
        )
        try {
          for (let repeat = 0; repeat < repeats; repeat++) {
            const request: RustJob = {
              mode,
              task,
              patch:
                repeat > 0 && (task === "round" || task === "snapshot")
                  ? undefined
                  : patch,
              from,
            }
            let dispatchMs = 0
            const gaps: number[] = []
            let last = performance.now()
            const timer = setInterval(() => {
              const now = performance.now()
              gaps.push(now - last)
              last = now
            }, 4)
            const start = performance.now()
            const reply = await new Promise<{
              value: unknown
              computeMs: number
              initMs: number
              workerMs: number
              memoryBytes: number | null
            }>((resolve, reject) => {
              const timeout = setTimeout(
                () => reject(new Error("Rust benchmark worker timed out")),
                60_000,
              )
              worker.onerror = (error) => {
                clearTimeout(timeout)
                reject(new Error(error.message))
              }
              worker.onmessage = ({ data }) => {
                clearTimeout(timeout)
                if (data.error) reject(new Error(data.error))
                else resolve(data)
              }
              worker.postMessage(request)
              dispatchMs = performance.now() - start
            }).finally(() => clearInterval(timer))
            const elapsedMs = performance.now() - start
            const coldTotalMs =
              repeat === 0 ? performance.now() - startWorker : null
            const normalize = (value: unknown) =>
              JSON.stringify(value, (_key, value) => {
                if (typeof value === "number" && !Number.isFinite(value))
                  return String(value)
                if (
                  value !== null &&
                  typeof value === "object" &&
                  !Array.isArray(value)
                ) {
                  return Object.fromEntries(
                    Object.keys(value)
                      .sort()
                      .map((key) => [key, value[key]]),
                  )
                }
                return value
              })
            if (mode === "typescript") expected.push(reply.value)
            else if (normalize(reply.value) !== normalize(expected[repeat]))
              throw new Error(`Rust benchmark parity failed: ${task}`)
            results.push({
              fixture: patch.name,
              task,
              mode,
              repeat,
              elapsedMs,
              coldTotalMs,
              dispatchMs,
              maxPageTimerGapMs: Math.max(0, ...gaps),
              computeMs: reply.computeMs,
              initMs: reply.initMs,
              workerMs: reply.workerMs,
              memoryBytes: reply.memoryBytes,
              parity: true,
            })
          }
        } finally {
          worker.terminate()
        }
      }
    }
  }
  return { userAgent: navigator.userAgent, repeats, results }
}
