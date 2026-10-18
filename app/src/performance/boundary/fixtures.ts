import type { PatchJSON } from "@midiseq/core"
import { playbackFixture, SEED } from "../fixtures"

export const FIXTURES = ["sparse", "dense", "long", "overlap"] as const
export type Fixture = (typeof FIXTURES)[number]
export type Edit = "unchanged" | "scalar" | "drag"
export const benchmarkFixture = (name: Fixture): PatchJSON => {
  const patch = playbackFixture(
    name === "long" ? "long" : name === "overlap" ? "overlap" : "fast",
    name === "dense" || name === "long" ? 256 : 8,
  )
  patch.name = `boundary-v1-${name}-seed-${SEED}`
  let seed = SEED
  for (const step of patch.steps)
    for (const envelope of step.envelopes)
      for (const point of envelope.points) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
        point.value = seed % 128
      }
  return patch
}
export const editPatch = (
  patch: PatchJSON,
  kind: Edit,
  edit: number,
): PatchJSON => {
  if (kind === "unchanged") return patch
  if (kind === "scalar")
    return { ...patch, tempo: 300 + (edit % 3) * 40, transposeAmt: edit % 12 }
  return {
    ...patch,
    steps: patch.steps.map((step, index) =>
      index !== 0
        ? step
        : {
            ...step,
            envelopes: step.envelopes.map((envelope, lane) =>
              lane !== 0
                ? envelope
                : {
                    ...envelope,
                    points: envelope.points.map((point, index) =>
                      index !== edit % envelope.points.length
                        ? point
                        : { ...point, value: (point.value + edit + 1) % 128 },
                    ),
                  },
            ),
          },
    ),
  }
}
