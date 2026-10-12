import { createDefaultPatch, type EnvelopePointJSON } from "@midiseq/core"
import { MIDIInput } from "../services/MIDIInput"
import { MIDIRecorder } from "../services/MIDIRecorder"
import { SequencerStore } from "../stores/SequencerStore"
import {
  type EnvelopeProfileOperation,
  transformEnvelope,
} from "./envelopeProfile.worker"

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms))
const heap = () =>
  (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory
    ?.usedJSHeapSize ?? null
const measured = async <T>(run: () => T | Promise<T>) => {
  const gaps: number[] = []
  let previous = performance.now()
  const timer = setInterval(() => {
    const now = performance.now()
    gaps.push(now - previous)
    previous = now
  }, 4)
  await sleep(20)
  const before = heap()
  const start = performance.now()
  const value = await run()
  const ms = performance.now() - start
  const after = heap()
  await sleep(20)
  clearInterval(timer)
  return {
    value,
    ms,
    maxTimerGapMs: Math.max(...gaps),
    heapBeforeBytes: before,
    heapAfterBytes: after,
  }
}

/** Separate dev entry: does not add any worker or code to the published app. */
export const measureEnvelopes = async (
  repeats = 3,
  alternating = false,
  shape: "steps" | "ramps" = "steps",
) => {
  const results: unknown[] = []
  for (let repeat = 0; repeat < repeats; repeat++) {
    const start = performance.now()
    const worker = new Worker(
      new URL("./envelopeProfile.worker.ts", import.meta.url),
      { type: "module" },
    )
    await new Promise<void>((resolve, reject) => {
      worker.onmessage = () => resolve()
      worker.onerror = (e) => reject(new Error(e.message))
    })
    const readyMs = performance.now() - start
    try {
      for (const count of [2048, 8192, 16384, 32768]) {
        const input: EnvelopePointJSON[] = Array.from(
          { length: count },
          (_, index) => ({
            time: index / (count - 1),
            value: alternating ? (index % 2) * 127 : (index * 37) % 128,
          }),
        )
        for (const operation of [
          "simplify",
          "paint",
          "times",
        ] as EnvelopeProfileOperation[]) {
          const modes = repeat % 2 ? ["worker", "main"] : ["main", "worker"]
          const outputs: EnvelopePointJSON[][] = []
          for (const mode of modes) {
            let postMs = 0
            let computeMs: number | null = null
            const result = await measured(async () => {
              if (mode === "main")
                return transformEnvelope({ operation, points: input })
              return new Promise<EnvelopePointJSON[]>((resolve, reject) => {
                const timeout = setTimeout(
                  () => reject(new Error("Envelope profile exceeded 30s")),
                  30000,
                )
                worker.onmessage = ({ data }) => {
                  clearTimeout(timeout)
                  computeMs = data.computeMs
                  resolve(data.points)
                }
                worker.onerror = (e) => {
                  clearTimeout(timeout)
                  reject(new Error(e.message))
                }
                const start = performance.now()
                worker.postMessage({ operation, points: input })
                postMs = performance.now() - start
              })
            })
            outputs.push(result.value)
            results.push({
              repeat,
              count,
              operation,
              mode,
              readyMs,
              postMs,
              computeMs,
              ...result,
              value: undefined,
              outputCount: result.value.length,
            })
          }
          if (JSON.stringify(outputs[0]) !== JSON.stringify(outputs[1]))
            throw new Error("Envelope transport parity failed")
        }
        const store = new SequencerStore()
        store.patch = createDefaultPatch()
        store.patch = {
          ...store.patch,
          steps: store.patch.steps.map((step, index) =>
            index === 0
              ? {
                  ...step,
                  envelopes: [74, 71].map((cc, id) => ({
                    id,
                    cc,
                    channel: 1,
                    shape,
                    points: [],
                  })),
                }
              : step,
          ),
        }
        const midi = new MIDIInput()
        const recorder = new MIDIRecorder(store, midi)
        recorder.setRecording(true)
        const capture = await measured(() => {
          for (let i = 0; i < count; i++) {
            midi.handleMessage([
              0xb0,
              74,
              alternating ? (i % 2) * 127 : (i * 37) % 128,
            ])
            midi.handleMessage([
              0xb0,
              71,
              alternating ? (i % 2) * 127 : (i * 53) % 128,
            ])
          }
        })
        // The capture await permits a bounded live publication before stop.
        const finalize = await measured(() => recorder.setRecording(false))
        results.push({
          repeat,
          count: count * 2,
          operation: "recording",
          capture,
          finalize,
          outputCount: store.patch.steps[0].envelopes.reduce(
            (n, e) => n + e.points.length,
            0,
          ),
        })
        recorder.dispose()
      }
    } finally {
      worker.terminate()
    }
  }
  return {
    schema: 1,
    alternating,
    shape,
    captured: new Date().toISOString(),
    userAgent: navigator.userAgent,
    hidden: document.hidden,
    hardwareConcurrency: navigator.hardwareConcurrency,
    results,
    limitations:
      "Vite development, shared uncontrolled device; 4ms timer gaps are responsiveness probes, not input-to-paint; heap endpoints exclude worker and are not peaks. No allocation/process-memory trace.",
  }
}

/** Simulated arrival times, not a real-time MIDI/input-to-paint benchmark. */
export const measureLongLiveRamp = async () => {
  const results = []
  for (let repeat = 0; repeat < 3; repeat++) {
    const store = new SequencerStore()
    store.patch = {
      ...createDefaultPatch(),
      pace: "16bar",
    }
    store.patch.steps[0].envelopes = [74, 71].map((cc, id) => ({
      id,
      cc,
      channel: 1,
      shape: "ramps",
      points: [],
    }))
    const midi = new MIDIInput()
    let time = 0
    const recorder = new MIDIRecorder(store, midi, undefined, () => ({
      step: 0,
      time,
      lengthBeats: 64,
    }))
    recorder.setRecording(true)
    // Two 32-second loops, 100 messages/second per lane. Repeated visits to
    // the same step overwrite its 1/48-beat slots rather than append forever.
    const capture = await measured(() => {
      for (let i = 0; i < 6400; i++) {
        time = (i % 3200) / 3200
        for (const cc of [74, 71])
          midi.handleMessage([
            0xb0,
            cc,
            Math.round(63.5 + 63.5 * Math.sin(i / (cc === 74 ? 100 : 137))),
          ])
      }
    })
    const finalize = await measured(() => recorder.setRecording(false))
    results.push({
      repeat,
      capture,
      finalize,
      outputCount: store.patch.steps[0].envelopes.reduce(
        (sum, envelope) => sum + envelope.points.length,
        0,
      ),
    })
    recorder.dispose()
    midi.dispose()
  }
  return {
    schema: 1,
    captured: new Date().toISOString(),
    userAgent: navigator.userAgent,
    samplesPerLane: 6400,
    simulatedHzPerLane: 100,
    simulatedDurationSeconds: 64,
    stepLengthBeats: 64,
    tempo: 120,
    loops: 2,
    results,
    limitations:
      "Simulated progress and burst capture; not paced hardware MIDI.",
  }
}
