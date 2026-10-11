import {
  createDefaultPatch,
  exportMidi,
  importPlan,
  prepareMidi,
  readMidiFile,
  sequenceCCs,
} from "@midiseq/core"
import { MIDIInput } from "../services/MIDIInput"
import { MIDIRecorder } from "../services/MIDIRecorder"
import { SequencerStore } from "../stores/SequencerStore"
import { Samples } from "../services/Samples"
import { importOptions, midiFixture, playbackFixture, SEED } from "./fixtures"

export interface Measurement {
  name: string
  ms: number
  result: number
}

// A synchronous span is main-thread blocking in the browser. Heap endpoints
// are deliberately NOT called peak memory: a task can allocate and free inside.
export const throughput = (repeats = 7) => {
  const measurements: Measurement[] = []
  const span = <T>(
    name: string,
    work: () => T,
    size: (result: T) => number,
  ): T => {
    const start = performance.now()
    const result = work()
    measurements.push({
      name,
      ms: performance.now() - start,
      result: size(result),
    })
    return result
  }
  const bytes = midiFixture()
  for (let repeat = 0; repeat < repeats; repeat++) {
    const parsed = span(
      "midi.parse",
      () => readMidiFile(bytes),
      (value) =>
        value.ok
          ? value.midi.tracks.reduce(
              (sum, track) => sum + track.notes.length,
              0,
            )
          : 0,
    )
    if (!parsed.ok) throw new Error(parsed.error)
    const prepared = span(
      "midi.prepare",
      () => prepareMidi(parsed.midi),
      (value) => value.count,
    )
    const options = importOptions(parsed.midi.lengthBeats)
    const patch = createDefaultPatch()
    span(
      "midi.initialPlan",
      () => importPlan(patch, prepared, options),
      (value) => value.filled,
    )
    span(
      "midi.rangeReplan20",
      () =>
        Array.from({ length: 20 }, (_, index) =>
          importPlan(patch, prepared, {
            ...options,
            start: index * 4,
            end: 128 + index * 4,
          }),
        ),
      (value) => value.reduce((sum, plan) => sum + plan.filled, 0),
    )
    span(
      "midi.optionReplan20",
      () =>
        Array.from({ length: 20 }, (_, index) =>
          importPlan(patch, prepared, {
            ...options,
            notesPerStep: 1 + (index % 4),
            minVelocity: 64 + index * 3,
          }),
        ),
      (value) => value.reduce((sum, plan) => sum + plan.filled, 0),
    )
    const sequence = playbackFixture("long", 256)
    // 64-beat step, four fastest voices, all CCs; complete 16-pass export.
    span(
      "midi.fullExport16",
      () =>
        exportMidi(sequence, {
          voices: [0, 1, 2, 3],
          ccs: sequenceCCs(sequence),
          layout: "perVoice",
          passes: 16,
          seed: SEED,
        }),
      (value) => value.length,
    )
    const store = new SequencerStore()
    store.patch = createDefaultPatch()
    const input = new MIDIInput()
    const recorder = new MIDIRecorder(store, input)
    try {
      recorder.setRecording(true)
      span(
        "recording.capture65536",
        () => {
          for (let index = 0; index < 32768; index++) {
            input.handleMessage([0xb0, 74, (index * 37) % 128])
            input.handleMessage([0xb0, 71, (index * 53) % 128])
          }
        },
        () => 65536,
      )
      span(
        "recording.finalize65536",
        () => recorder.setRecording(false),
        () =>
          store.patch.steps[0].envelopes.reduce(
            (sum, envelope) => sum + envelope.points.length,
            0,
          ),
      )
    } finally {
      recorder.dispose()
    }
  }
  const summary = [...new Set(measurements.map((value) => value.name))].map(
    (name) => {
      const samples = new Samples(repeats)
      for (const value of measurements.filter((value) => value.name === name))
        samples.add(value.ms)
      return { name, count: samples.count, ...samples.spread() }
    },
  )
  return {
    bytes: bytes.length,
    notes: 65536,
    ccs: 65536,
    repeats,
    measurements,
    summary,
  }
}
