import {
  importMidi,
  importPitchWeights,
  importPlan,
  NOTE_FILTERED,
  NOTE_OFF_SCALE,
  NOTE_QUIET,
  type PreparedMidi,
  prepareMidi,
  readMidiFile,
} from "@midiseq/core"
import { guessScales } from "../theory/scales"
import type {
  ImportCounts,
  MidiImportReply,
  MidiImportRequest,
} from "./midiImportProtocol"

/** Worker-owned session state; also exercised through an injected test transport. */
export const createMidiImportRunner = () => {
  let prepared: PreparedMidi | null = null
  return (
    request: MidiImportRequest,
  ): { reply: MidiImportReply; transfer: Transferable[] } => {
    try {
      if (request.kind === "open") {
        prepared = null
        const result = readMidiFile(request.bytes)
        if (!result.ok) throw new Error(result.error)
        prepared = prepareMidi(result.midi)
        // Copies only once: transferring the preparation's own columns would
        // detach data needed for subsequent planning and final transformation.
        const preview = {
          count: prepared.count,
          starts: prepared.starts.slice(),
          ends: prepared.ends.slice(),
          keys: prepared.keys.slice(),
          sourceOf: prepared.sourceOf.slice(),
          longest: prepared.longest,
          sources: prepared.sources,
          ccs: prepared.ccs,
          midi: {
            bpm: prepared.midi.bpm,
            timeSignature: prepared.midi.timeSignature,
            lengthBeats: prepared.midi.lengthBeats,
          },
        }
        return {
          reply: { id: request.id, kind: "open", preview },
          transfer: [
            preview.starts.buffer,
            preview.ends.buffer,
            preview.keys.buffer,
            preview.sourceOf.buffer,
          ],
        }
      }
      if (prepared === null) throw new Error("No MIDI file is open")
      if (request.kind === "apply") {
        return {
          reply: {
            id: request.id,
            kind: "apply",
            patch: importMidi(request.patch, prepared, request.options),
          },
          transfer: [],
        }
      }
      const plan = importPlan({ size: request.size }, prepared, request.options)
      const counts: ImportCounts = {
        filtered: 0,
        quiet: 0,
        offScale: 0,
        dealt: 0,
        cut: 0,
      }
      for (const fate of plan.fates) {
        if (fate === NOTE_FILTERED) counts.filtered++
        else if (fate === NOTE_QUIET) counts.quiet++
        else if (fate === NOTE_OFF_SCALE) counts.offScale++
        else if (fate >= 0) {
          counts.dealt++
          if (fate >= plan.placed) counts.cut++
        }
      }
      const guesses = guessScales(importPitchWeights(prepared, request.options))
      return {
        reply: {
          id: request.id,
          kind: "plan",
          analysis: {
            plan: {
              ...plan,
              chunks: plan.chunks.map(({ start, end }) => ({ start, end })),
            },
            counts,
            guesses,
          },
        },
        transfer: [plan.fates.buffer],
      }
    } catch (error) {
      return {
        reply: {
          id: request.id,
          kind: "error",
          message: error instanceof Error ? error.message : String(error),
        },
        transfer: [],
      }
    }
  }
}
