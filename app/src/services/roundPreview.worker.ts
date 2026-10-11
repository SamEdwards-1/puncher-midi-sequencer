import {
  DEFAULT_ACCENT_AMOUNT,
  type PatchJSON,
  playRound,
  type WasmEngine,
} from "@midiseq/core"
import { loadBatchEngine } from "./batchEngine"
import { prepareNotes } from "./previewResult"
import { type WorkerJob, type WorkerReply } from "./RoundPreviewer"

let patch: PatchJSON | null = null
let accentAmount = DEFAULT_ACCENT_AMOUNT
let engine: WasmEngine | null = null

/**
 * Plays rounds of the sequencer ahead for their notes, one per message, off
 * the page's thread, and says how long each took. The patch comes with a
 * round only when it has changed, and holds for the rounds after.
 */
self.onmessage = async ({ data }: MessageEvent<WorkerJob>) => {
  try {
    const batch = await loadBatchEngine()
    patch = data.patch ?? patch
    accentAmount = data.accentAmount ?? accentAmount
    if (patch === null) {
      throw new Error("A round came before any patch")
    }
    const start = performance.now()
    let notes: ReturnType<typeof playRound>["notes"]
    if (batch.kind === "wasm") {
      if (engine === null) {
        engine = batch.runtime.createEngine(patch, {
          accentAmount,
          from: data.from,
        })
      } else {
        if (data.patch !== undefined) engine.setPatch(patch)
        engine.accentAmount = accentAmount
        engine.restore(data.from)
      }
      notes = playRound(engine).notes
    } else {
      notes = playRound(
        batch.factory(patch, { accentAmount, from: data.from }),
      ).notes
    }
    const reply: WorkerReply = {
      id: data.id,
      revision: data.revision,
      ...prepareNotes(notes),
      ms: performance.now() - start,
    }
    self.postMessage(reply)
  } catch (error) {
    // Route download/compile errors to the existing backed-off worker restart.
    setTimeout(() => {
      throw error
    }, 0)
  }
}

// A round that cannot be read fails the worker, as one that throws does.
self.onmessageerror = () => {
  throw new Error("A round could not be read")
}
