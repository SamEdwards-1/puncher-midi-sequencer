import { Engine, playRound, previewStep } from "@midiseq/core"
import { playJob, type RoundJob } from "../services/RoundPreviewer"
import { runStepWork } from "../services/stepWorkRunner"

export interface CollisionProfileJob extends RoundJob {
  kind: "step" | "round"
  mode: "legacy" | "prepared"
}

// Development-only A/B transport: legacy reproduces the pre-#265 notes-only
// worker; prepared calls the actual production runner including collisions.
self.onmessage = ({ data }: MessageEvent<CollisionProfileJob>) => {
  const start = performance.now()
  const picture =
    data.kind === "step"
      ? data.mode === "legacy"
        ? previewStep(data.patch, 0, { accentAmount: data.accentAmount })
        : (() => {
            const result = runStepWork({
              id: data.id,
              kind: "preview",
              patch: data.patch,
              step: 0,
              accentAmount: data.accentAmount,
            })
            if (result.kind !== "preview")
              throw new Error("Expected step preview")
            return result.preview
          })()
      : data.mode === "legacy"
        ? playRound(
            new Engine(data.patch, {
              accentAmount: data.accentAmount,
              from: data.from,
            }),
          )
        : playJob(data)
  self.postMessage({
    id: data.id,
    notes: picture.notes,
    collisions: "collisions" in picture ? picture.collisions : null,
    workerMs: performance.now() - start,
  })
}
