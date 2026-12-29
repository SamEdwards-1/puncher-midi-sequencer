import { measure } from "../morph"
import type { DetailProps, MetricDefinition, WheelTab } from "../shared/metrics"
import {
  continuityCandidates,
  octaveCandidates,
  tensionCandidates,
} from "./candidates"
import { retained } from "./continuity"
import { MotionDetail } from "./MotionDetail"

function Detail({
  steps,
  index,
  comparingJump,
  successor,
  metric,
}: DetailProps) {
  return (
    <MotionDetail
      steps={steps}
      selected={index}
      destination={comparingJump ? successor : undefined}
      continuity={metric.id === "continuity"}
    />
  )
}
export const movement: MetricDefinition = {
  id: "movement",
  label: "morph-movement",
  unit: "sequencer-filter-semitones",
  explanation: "voice-movement-description",
  unavailable: "motion-unavailable",
  score: ({ previous, notes, steps }) =>
    steps.length < 2 ? null : measure(previous, notes, "movement"),
  candidates: (context, locks) =>
    context.steps.length < 2 ? [] : octaveCandidates(context, locks),
  Detail,
}
export const tension: MetricDefinition = {
  id: "tension",
  label: "morph-tension",
  unit: "voice-tension-unit",
  explanation: "voice-tension-description",
  score: ({ previous, notes }) => measure(previous, notes, "tension"),
  candidates: tensionCandidates,
  Detail,
}
export const continuity: MetricDefinition = {
  id: "continuity",
  label: "voice-continuity",
  unit: "voice-percent",
  explanation: "voice-continuity-description",
  unavailable: "motion-unavailable",
  limits: [0, 100],
  formatValue: (value) => `${value}%`,
  score: ({ previous, notes, steps }) =>
    steps.length < 2 ? null : (retained(previous, notes)?.percent ?? null),
  candidates: continuityCandidates,
  Detail,
}
export const voiceLeading: WheelTab = {
  id: "motion",
  label: "sequencer-radar-motion",
  metrics: [movement, tension, continuity],
}
