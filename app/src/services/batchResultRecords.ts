import type { BinaryResult } from "@midiseq/core"
import type { PreparedNotes } from "./previewResult"
import type { StepWorkResult } from "./StepWork"

export function* preparedRecords(
  preview: PreparedNotes,
): Generator<BinaryResult> {
  for (const note of preview.notes) yield { kind: "previewNote", note }
  for (const dot of preview.dots) yield { kind: "previewDot", dot }
  for (const collision of preview.collisions)
    yield { kind: "collision", collision }
}
export function* stepResultRecords(
  result: StepWorkResult,
): Generator<BinaryResult> {
  if (result.kind === "preview") yield* preparedRecords(result.preview)
  else if (result.kind === "events")
    for (const event of result.events) yield { kind: "event", event }
  else
    for (let at = 0; at < result.bytes.byteLength; at += 1024 * 1024)
      yield {
        kind: "bytes",
        bytes: result.bytes.subarray(at, at + 1024 * 1024),
      }
}
