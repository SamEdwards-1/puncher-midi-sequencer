import {
  Engine,
  type NoteCollision,
  noteCollisions,
  type StepNote,
} from "@midiseq/core"
import type { CollisionProfileJob } from "./collisionProfile.worker"
import { playbackFixture, SEED } from "./fixtures"

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms))

/** Bounded dense A/B: timing of the removed React collision call versus prepared replies. */
export const measureCollisionWorkers = async (repeats = 3) => {
  const patch = playbackFixture("long", 0)
  patch.modulations = []
  patch.steps[0].notes = [60]
  patch.voices = patch.voices.map((voice) => ({
    ...voice,
    rule: "nth",
    transposeAmt: 0,
    channel: 1,
    length: 8,
    pattern: voice.pattern.map((dot) => ({ ...dot, on: true, ratchet: 4 })),
  }))
  const engine = new Engine(patch, { seed: SEED })
  engine.start(0)
  const from = engine.snapshot()
  const worker = new Worker(
    new URL("./collisionProfile.worker.ts", import.meta.url),
    { type: "module" },
  )
  const results = []
  let id = 0
  try {
    for (const kind of ["step", "round"] as const) {
      for (let repeat = 0; repeat < repeats; repeat++) {
        let expected: {
          notes: StepNote[]
          collisions: NoteCollision[]
        } | null = null
        for (const mode of ["legacy", "prepared"] as const) {
          const gaps: number[] = []
          let previous = performance.now()
          const timer = setInterval(() => {
            const now = performance.now()
            gaps.push(now - previous)
            previous = now
          }, 4)
          try {
            await sleep(20)
            const request: CollisionProfileJob = {
              id: ++id,
              revision: repeat,
              from,
              patch,
              accentAmount: 20,
              kind,
              mode,
            }
            const start = performance.now()
            let postMs = 0
            const reply = await new Promise<{
              notes: StepNote[]
              collisions: NoteCollision[] | null
              workerMs: number
            }>((resolve, reject) => {
              const timeout = setTimeout(
                () => reject(new Error("Collision worker exceeded 10s")),
                10000,
              )
              worker.onmessage = ({ data }) => {
                clearTimeout(timeout)
                resolve(data)
              }
              worker.onerror = (event) => {
                clearTimeout(timeout)
                event.preventDefault()
                reject(new Error(event.message))
              }
              worker.postMessage(request)
              postMs = performance.now() - start
            })
            const turnaroundMs = performance.now() - start
            const collisionStart = performance.now()
            const collisions =
              mode === "legacy" ? noteCollisions(reply.notes) : reply.collisions
            const pageCollisionMs = performance.now() - collisionStart
            if (collisions === null)
              throw new Error("Missing prepared collisions")
            await sleep(20)
            clearInterval(timer)
            const parity =
              mode === "legacy" ||
              JSON.stringify({ notes: reply.notes, collisions }) ===
                JSON.stringify(expected)
            if (!parity) throw new Error("Collision picture parity failed")
            if (mode === "legacy") expected = { notes: reply.notes, collisions }
            results.push({
              kind,
              mode,
              repeat,
              notes: reply.notes.length,
              collisions: collisions.length,
              workerMs: reply.workerMs,
              turnaroundMs,
              postMs,
              pageCollisionMs,
              maxTimerGapMs: Math.max(...gaps),
              parity,
            })
          } finally {
            clearInterval(timer)
          }
        }
      }
    }
    return {
      fixture: "baseline-v1 long/0, unison 4 voices, gate8, ratchet4, seed17",
      environment: navigator.userAgent,
      results,
      limitation:
        "Contended Vite development harness; deserialization included in page gaps, parity checking excluded; no memory/paint/device measurements",
    }
  } finally {
    worker.terminate()
  }
}
