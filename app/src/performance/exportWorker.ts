import { exportMidi, sequenceCCs } from "@midiseq/core"
import { FileService, type FileStream } from "../services/FileService"
import { MidiExporter } from "../services/MidiExporter"
import { playbackFixture, SEED } from "./fixtures"

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms))
const heap = () =>
  (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory
    ?.usedJSHeapSize ?? null

/** Same full export as baseline v1; memory is page heap, not worker/native peak. */
export const measureExportWorker = async (repeats = 7) => {
  const results = []
  const patch = playbackFixture("long", 256)
  const options = {
    voices: [0, 1, 2, 3] as const,
    ccs: sequenceCCs(patch),
    layout: "perVoice" as const,
    passes: 16,
    seed: SEED,
  }
  for (let repeat = 0; repeat < repeats; repeat++) {
    let expected: Uint8Array | null = null
    for (const mode of ["main", "worker"] as const) {
      const exporter = new MidiExporter()
      let bytes: Uint8Array = new Uint8Array()
      const stream: FileStream = {
        write: async (value) => {
          bytes = value
        },
        close: async () => "benchmark.mid",
        abort: async () => {},
      }
      // Exclude native picker time and disk I/O, retain menu snapshot/post overhead.
      const files = new FileService({})
      files.streamCopyLater = async () => stream
      const gaps: number[] = []
      let previous = performance.now()
      const timer = setInterval(() => {
        const now = performance.now()
        gaps.push(now - previous)
        previous = now
      }, 4)
      const beforeHeap = heap()
      try {
        await sleep(20)
        const start = performance.now()
        let synchronousDispatchMs: number
        if (mode === "main") {
          bytes = exportMidi(patch, options)
          synchronousDispatchMs = performance.now() - start
        } else {
          const saved = exporter.save(files, "benchmark.mid", {
            patch,
            options,
          })
          synchronousDispatchMs = performance.now() - start
          await saved
        }
        const durationMs = performance.now() - start
        const afterHeap = heap()
        await sleep(20)
        const parity =
          mode === "main" ||
          (expected !== null &&
            expected.length === bytes.length &&
            bytes.every((value, index) => expected?.[index] === value))
        if (mode === "main") expected = bytes
        if (!parity) throw new Error("Export worker byte parity failed")
        results.push({
          repeat,
          mode,
          durationMs,
          synchronousDispatchMs,
          maxTimerGapMs: Math.max(...gaps),
          bytes: bytes.length,
          parity,
          pageHeapBefore: beforeHeap,
          pageHeapAfter: afterHeap,
        })
      } finally {
        clearInterval(timer)
        exporter.dispose()
      }
    }
  }
  return {
    workload: "baseline-v1 midi.fullExport16",
    environment: navigator.userAgent,
    results,
    memoryLimitation:
      "Page heap before/after only; worker/native peak and allocations not measured",
  }
}
