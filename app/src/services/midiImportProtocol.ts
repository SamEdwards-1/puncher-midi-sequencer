import type {
  ImportPlan,
  MidiImportOptions,
  PatchJSON,
  PreparedMidi,
} from "@midiseq/core"
import type { ScaleGuess } from "../theory/scales"

/** Cached once on the page; the full MIDI and preparation stay in the worker. */
export type MidiImportPreview = Pick<
  PreparedMidi,
  | "count"
  | "starts"
  | "ends"
  | "keys"
  | "sourceOf"
  | "longest"
  | "sources"
  | "ccs"
> & {
  midi: Pick<PreparedMidi["midi"], "bpm" | "timeSignature" | "lengthBeats">
}
export interface ImportCounts {
  filtered: number
  quiet: number
  offScale: number
  dealt: number
  cut: number
}
export type ImportPreviewPlan = Omit<ImportPlan, "chunks"> & {
  chunks: Pick<ImportPlan["chunks"][number], "start" | "end">[]
}
export interface ImportAnalysis {
  plan: ImportPreviewPlan
  counts: ImportCounts
  guesses: ScaleGuess[]
}
export type MidiImportRequest =
  | { id: number; kind: "open"; bytes: Uint8Array<ArrayBuffer> }
  | { id: number; kind: "plan"; size: number; options: MidiImportOptions }
  | { id: number; kind: "apply"; patch: PatchJSON; options: MidiImportOptions }
export type MidiImportReply =
  | { id: number; kind: "open"; preview: MidiImportPreview }
  | { id: number; kind: "plan"; analysis: ImportAnalysis }
  | { id: number; kind: "apply"; patch: PatchJSON }
  | { id: number; kind: "error"; message: string }
