import {
  createDefaultPatch,
  importMidi,
  importPitchWeights,
  importPlan,
  prepareMidi,
  readMidiFile,
} from "@midiseq/core"
import { MidiImportSession } from "../services/MidiImportSession"
import { guessScales } from "../theory/scales"
import { importOptions, midiFixture } from "./fixtures"

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms))

/** Browser-only matched workload. Fixture construction is outside measured spans. */
export const measureImportWorker = async (repeats = 7) => {
  const fixture = midiFixture()
  const results = []
  for (let repeat = 0; repeat < repeats; repeat++) {
    for (const mode of ["main", "worker"] as const) {
      const bytes = fixture.slice()
      const patch = createDefaultPatch()
      const session = new MidiImportSession()
      const stages: Record<string, number> = {}
      const posts: number[] = []
      const gaps: number[] = []
      let previous = performance.now()
      const timer = setInterval(() => {
        const now = performance.now()
        gaps.push(now - previous)
        previous = now
      }, 4)
      const span = async <T>(name: string, work: () => T | Promise<T>) => {
        const start = performance.now()
        const result = work()
        posts.push(performance.now() - start)
        const value = await result
        stages[name] = performance.now() - start
        return value
      }
      try {
        await sleep(20)
        const start = performance.now()
        let count: number
        if (mode === "main") {
          const parsed = await span("parse", () => readMidiFile(bytes))
          if (!parsed.ok) throw new Error(parsed.error)
          const prepared = await span("prepare", () => prepareMidi(parsed.midi))
          count = prepared.count
          const options = importOptions(parsed.midi.lengthBeats)
          const analyze = (selected: typeof options) => {
            const plan = importPlan(patch, prepared, selected)
            guessScales(importPitchWeights(prepared, selected, plan.fates))
          }
          await span("initialPlan", () => analyze(options))
          await span("rangeReplan20", () => {
            for (let i = 0; i < 20; i++)
              analyze({ ...options, start: i * 4, end: 128 + i * 4 })
          })
          await span("optionReplan20", () => {
            for (let i = 0; i < 20; i++)
              analyze({
                ...options,
                notesPerStep: 1 + (i % 4),
                minVelocity: 64 + i * 3,
              })
          })
          await span("apply", () => importMidi(patch, prepared, options))
        } else {
          const preview = await span("openIncludingStartupAndTransfer", () =>
            session.open(bytes),
          )
          count = preview.count
          const options = importOptions(preview.midi.lengthBeats)
          await span("initialPlan", () => session.plan(patch.size, options))
          await span("rangeReplan20", async () => {
            for (let i = 0; i < 20; i++)
              await session.plan(patch.size, {
                ...options,
                start: i * 4,
                end: 128 + i * 4,
              })
          })
          await span("optionReplan20", async () => {
            for (let i = 0; i < 20; i++)
              await session.plan(patch.size, {
                ...options,
                notesPerStep: 1 + (i % 4),
                minVelocity: 64 + i * 3,
              })
          })
          await span("apply", () => session.apply(patch, options))
          if (bytes.byteLength !== 0)
            throw new Error("Input transfer did not detach")
        }
        const totalMs = performance.now() - start
        await sleep(20) // allow the probe to observe the last synchronous task
        results.push({
          repeat,
          mode,
          notes: count,
          fixtureBytes: fixture.byteLength,
          stages,
          totalMs,
          maxTimerGapMs: Math.max(...gaps),
          timerSamples: gaps.length,
          maxSynchronousDispatchMs: Math.max(...posts),
        })
      } finally {
        clearInterval(timer)
        session.dispose()
      }
    }
  }
  return {
    workload: "import-worker-v1",
    userAgent: navigator.userAgent,
    hardwareConcurrency: navigator.hardwareConcurrency,
    captured: new Date().toISOString(),
    results,
  }
}
