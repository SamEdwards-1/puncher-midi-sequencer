import { measure, voicings } from "../morph"
import type { DetailProps, MetricDefinition, WheelTab } from "../shared/metrics"
import { MotionDetail } from "./MotionDetail"

function Detail({ steps, index, comparingJump, successor }: DetailProps) {
  return (
    <MotionDetail
      steps={steps}
      selected={index}
      destination={comparingJump ? successor : undefined}
    />
  )
}
export const movement: MetricDefinition = {
  id: "movement",
  label: "morph-movement",
  unit: "sequencer-filter-semitones",
  hint: "morph-voice",
  explanation: "motion-gaps",
  score: ({ previous, notes }) => measure(previous, notes, "movement"),
  candidates: ({ previous, notes, steps }) =>
    steps.length === 1 ? [] : voicings(previous, notes, "movement"),
  Detail,
}
export const tension: MetricDefinition = {
  id: "tension",
  label: "morph-tension",
  unit: "wheel-points",
  hint: "morph-harmony",
  explanation: "morph-score",
  score: ({ previous, notes }) => measure(previous, notes, "tension"),
  candidates: ({ previous, notes }) => voicings(previous, notes, "tension"),
  Detail,
}
export const voiceLeading: WheelTab = {
  id: "motion",
  label: "sequencer-radar-motion",
  metrics: [movement, tension],
}
