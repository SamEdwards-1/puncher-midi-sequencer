import { StepJSON } from "@midiseq/core"

/**
 * Whether a step shows as a rest: one set to Rest, or an empty step between
 * two with notes, where a rest is what it plays. `count` is how many steps
 * the grid has.
 */
export const showsAsRest = (
  steps: readonly StepJSON[],
  index: number,
  count: number,
) => steps[index].state === "rest" || isAutoRest(steps, index, count)

/**
 * A step with nothing in it: no notes, no envelopes with a point, no jump,
 * and its state as a new step has it.
 */
export const isEmpty = (step: StepJSON) =>
  step.state === "normal" &&
  step.notes.length === 0 &&
  step.envelopes.every((envelope) => envelope.points.length === 0) &&
  step.jump.dest === null &&
  step.jump.normal === null &&
  step.jump.rule.kind === "always" &&
  step.jump.probability === 100

/** An empty step between two with notes, though it holds no Rest. */
export const isAutoRest = (
  steps: readonly StepJSON[],
  index: number,
  count: number,
) =>
  steps[index].state === "normal" &&
  steps[index].notes.length === 0 &&
  index > 0 &&
  index < count - 1 &&
  steps[index - 1].notes.length > 0 &&
  steps[index + 1].notes.length > 0
