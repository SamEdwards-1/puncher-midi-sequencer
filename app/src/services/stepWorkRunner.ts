import { exportStepMidi, previewStep, stepEvents } from "@midiseq/core"
import { prepareNotes } from "./previewResult"
import type { StepWorkJob, StepWorkResult } from "./StepWork"

export const runStepWork = (job: StepWorkJob): StepWorkResult => {
  switch (job.kind) {
    case "preview": {
      const preview = previewStep(job.patch, job.step, {
        accentAmount: job.accentAmount,
      })
      return {
        id: job.id,
        kind: "preview",
        preview: {
          ...preview,
          ...prepareNotes(preview.notes),
          revision: job.id,
        },
      }
    }
    case "events":
      return {
        id: job.id,
        kind: "events",
        events: stepEvents(job.patch, job.step, {
          accentAmount: job.accentAmount,
        }),
      }
    case "midi":
      return {
        id: job.id,
        kind: "midi",
        bytes: exportStepMidi(job.patch, job.step, job.options),
      }
  }
}
