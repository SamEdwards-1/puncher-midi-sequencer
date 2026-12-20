import type { MetricDefinition, WheelTab } from "../shared/metrics"
import { HarmonyDetail } from "./HarmonyDetail"
import {
  brightnessScore,
  chromaticismScore,
  gravityScore,
  harmonyCandidates,
  signed,
} from "./scoring"

const common = {
  hint: "harmony-edit",
  unavailable: "harmony-unavailable",
  candidates: harmonyCandidates,
  Detail: HarmonyDetail,
} as const
export const brightness: MetricDefinition = {
  ...common,
  id: "brightness",
  label: "harmony-brightness",
  unit: "harmony-fifths",
  explanation: "harmony-color",
  limits: [-6, 5],
  formatValue: signed,
  score: ({ notes, patch }) => brightnessScore(notes, patch.scale),
}
export const gravity: MetricDefinition = {
  ...common,
  id: "gravity",
  label: "harmony-gravity",
  unit: "harmony-points",
  explanation: "harmony-possible",
  limits: [0, 3],
  formatValue: (n) => `${n}/3`,
  score: ({ notes, patch }) => gravityScore(notes, patch.scale),
}
export const chromaticism: MetricDefinition = {
  ...common,
  id: "chromaticism",
  label: "harmony-chromaticism",
  unit: "harmony-percent",
  explanation: "harmony-borrowed",
  limits: [0, 100],
  formatValue: (n) => `${n}%`,
  score: ({ notes, patch }) => chromaticismScore(notes, patch.scale),
}
export const harmony: WheelTab = {
  id: "harmony",
  label: "wheel-harmony",
  metrics: [brightness, gravity, chromaticism],
}
