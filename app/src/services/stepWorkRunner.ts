import {
  createEngine,
  type EngineFactory,
  exportStepMidi,
  previewStep,
  stepEvents,
} from "@midiseq/core"
import { prepareNotes } from "./previewResult"
import type { StepWorkJob, StepWorkResult } from "./StepWork"

export const runStepWork = (
  job: StepWorkJob,
  factory: EngineFactory = createEngine,
): StepWorkResult => {
  switch (job.kind) {
    case "preview": {
      const preview = previewStep(
        job.patch,
        job.step,
        {
          accentAmount: job.accentAmount,
        },
        factory,
      )
      return {
        id: job.id,
        kind: "preview",
        preview: {
          ...preview,
          ...prepareNotes(preview.notes, preview.dots),
          revision: job.id,
        },
      }
    }
    case "events":
      return {
        id: job.id,
        kind: "events",
        events: stepEvents(
          job.patch,
          job.step,
          {
            accentAmount: job.accentAmount,
          },
          factory,
        ),
      }
    case "midi":
      return {
        id: job.id,
        kind: "midi",
        bytes: exportStepMidi(job.patch, job.step, job.options, factory),
      }
  }
}
