import { noteNumberToName } from "@midiseq/core"
import type { MetricDefinition, WheelTab } from "../shared/metrics"
import { octaveCandidates, spreadOf, topOf } from "./candidates"
import { VoicingDetail } from "./VoicingDetail"

export const spread: MetricDefinition = {
  id: "spread",
  label: "voicing-spread",
  unit: "sequencer-filter-semitones",
  hint: "voicing-spread-hint",
  explanation: "voicing-spread-description",
  unavailable: "voicing-gap",
  limits: [0, 127],
  score: ({ notes }) => spreadOf(notes),
  candidates: ({ notes }, locks) => octaveCandidates(notes, locks, "spread"),
  Detail: VoicingDetail,
}
export const topLine: MetricDefinition = {
  ...spread,
  id: "top-line",
  label: "voicing-top-line",
  unit: "voicing-pitch",
  hint: "voicing-top-hint",
  explanation: "voicing-top-description",
  formatValue: noteNumberToName,
  score: ({ notes }) => topOf(notes),
  candidates: ({ notes }, locks) => octaveCandidates(notes, locks, "top-line"),
}
export const voicing: WheelTab = {
  id: "voicing",
  label: "wheel-voicing",
  metrics: [spread, topLine],
}
