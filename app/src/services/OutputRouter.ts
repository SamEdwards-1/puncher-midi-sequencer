import {
  allNotesOffBytes,
  controlChangeBytes,
  EngineEvent,
  NoteOffEvent,
  noteOffBytes,
  noteOnBytes,
  VOICE_COUNT,
} from "@midiseq/core"
import { AllOutDedupe } from "./AllOutDedupe"
import { MIDISink } from "./MIDISink"

export interface OutputAssignment {
  // every port that takes the whole sequence
  all: MIDISink[]
  voices: (MIDISink | null)[]
}

export const emptyAssignment = (): OutputAssignment => ({
  all: [],
  voices: Array.from({ length: VOICE_COUNT }, () => null),
})

const MIDI_CHANNELS = Array.from({ length: 16 }, (_, index) => index + 1)

type SoundingNote = NoteOffEvent & { start: number; until: number }

// Clearing a port would also cancel other voices and its clock. A note-on
// already queued for later needs a release after it starts as well.
const release = (sink: MIDISink, off: SoundingNote, now: number) => {
  const bytes = noteOffBytes(off.channel, off.note)
  sink.send(bytes, now)
  if (off.start > now) sink.send(bytes, off.start + 1)
}

const sinksOf = (assignment: OutputAssignment): MIDISink[] => [
  ...new Set(
    [...assignment.all, ...assignment.voices].filter(
      (sink): sink is MIDISink => sink !== null,
    ),
  ),
]

// Sends engine events to the chosen outputs: every note goes to its voice's
// port and, de-duplicated, to each port taking the whole sequence. A port
// that is both only gets the whole-sequence stream.
export class OutputRouter {
  private assignment = emptyAssignment()
  private clockOutputs: MIDISink[] | null = null
  private readonly clockHorizons = new Map<MIDISink, number>()

  setClockOutputs(outputs: MIDISink[] | null, now: number) {
    const next = outputs === null ? null : [...new Set(outputs)]
    for (const sink of this.clockOutputs ?? []) {
      if (!(next ?? this.assignment.all).includes(sink)) {
        try {
          if (sink.clear !== undefined) {
            sink.clear()
            this.clockHorizons.delete(sink)
          }
        } catch {
          /* optional Web MIDI operation */
        }
        this.stopClock(sink, now)
      }
    }
    this.clockOutputs = next
  }
  private readonly dedupe = new AllOutDedupe()
  private readonly sounding = new Map<string, SoundingNote>()

  minimumLeadMs(now: number): number {
    return Math.max(
      0,
      ...sinksOf(this.assignment).map((sink) => sink.minimumLeadMs?.(now) ?? 0),
    )
  }

  setAssignment(next: OutputAssignment, now: number) {
    const previous = this.assignment
    const nextSinks = sinksOf(next)
    for (const sink of sinksOf(previous)) {
      if (!nextSinks.includes(sink)) {
        this.silence(sink, now)
      }
    }
    const removed = previous.all.filter((sink) => !next.all.includes(sink))
    const shared = new Map<number, SoundingNote>()
    for (const [key, off] of this.sounding) {
      if (off.until <= now) {
        this.sounding.delete(key)
        continue
      }
      const sink = previous.voices[off.voice]
      if (
        sink !== null &&
        !previous.all.includes(sink) &&
        (sink !== next.voices[off.voice] || next.all.includes(sink))
      )
        release(sink, off, now)
      if (removed.length > 0) {
        const pitch = off.channel * 128 + off.note
        const held = shared.get(pitch)
        if (!held || held.start < off.start) shared.set(pitch, off)
      }
    }
    for (const output of removed) {
      for (const off of shared.values()) release(output, off, now)
    }
    // Any retained All port still needs the final release of shared notes.
    if (removed.length === previous.all.length) this.dedupe.reset()
    this.assignment = next
  }

  route(event: EngineEvent, timestamp: number) {
    if (event.type === "noteOn" || event.type === "noteOff") {
      const key = `${event.voice}:${event.channel}:${event.note}`
      if (event.type === "noteOn")
        this.sounding.set(key, {
          ...event,
          type: "noteOff",
          start: timestamp,
          until: Infinity,
        })
      else {
        const held = this.sounding.get(key)
        if (held !== undefined) held.until = timestamp
      }
    }
    const { all, voices } = this.assignment
    switch (event.type) {
      case "noteOn": {
        const voiceSink = voices[event.voice]
        if (voiceSink !== null && !all.includes(voiceSink)) {
          voiceSink.send(
            noteOnBytes(event.channel, event.note, event.velocity),
            timestamp,
          )
        }
        if (all.length > 0) {
          const messages = this.dedupe.noteOn(
            event.voice,
            event.channel,
            event.note,
            event.velocity,
            timestamp,
          )
          for (const message of messages) {
            for (const sink of all) {
              sink.send(message, timestamp)
            }
          }
        }
        break
      }
      case "noteOff": {
        const voiceSink = voices[event.voice]
        if (voiceSink !== null && !all.includes(voiceSink)) {
          voiceSink.send(noteOffBytes(event.channel, event.note), timestamp)
        }
        if (all.length > 0) {
          const messages = this.dedupe.noteOff(
            event.voice,
            event.channel,
            event.note,
          )
          for (const message of messages) {
            for (const sink of all) {
              sink.send(message, timestamp)
            }
          }
        }
        break
      }
      case "cc": {
        const bytes = controlChangeBytes(event.channel, event.cc, event.value)
        const sinks =
          event.output === "all"
            ? all
            : [voices[event.output]].filter(
                (sink): sink is MIDISink => sink !== null,
              )
        for (const sink of sinks) {
          sink.send(bytes, timestamp)
        }
        break
      }
      // a modulated instrument, for the synth on the voice's port, or on
      // all of them
      case "program": {
        const bytes = [0xc0 | ((event.channel - 1) & 0x0f), event.program]
        for (const sink of new Set([...all, voices[event.voice]])) {
          if (sink?.takesPrograms) {
            sink.send(bytes, timestamp)
          }
        }
        break
      }
      case "step":
        break
    }
  }

  // Null retains the legacy shared-output routing for service callers.
  clock(bytes: number[], timestamp: number) {
    for (const sink of this.clockOutputs ?? this.assignment.all) {
      if (bytes[0] === 0xfc) this.stopClock(sink, timestamp)
      else {
        sink.send(bytes, timestamp)
        this.clockHorizons.set(
          sink,
          Math.max(timestamp, this.clockHorizons.get(sink) ?? 0),
        )
      }
    }
  }

  private stopClock(sink: MIDISink, timestamp: number) {
    sink.send([0xfc], timestamp)
    // A queued future Start/Continue must not leave hardware running after
    // Stop, including in browsers where clear() is missing or throws.
    const horizon = this.clockHorizons.get(sink) ?? timestamp
    if (horizon > timestamp) sink.send([0xfc], horizon + 1)
    this.clockHorizons.delete(sink)
  }

  // Silences every assigned port. Messages already queued with a future
  // timestamp can't always be cancelled (not every browser implements
  // MIDIOutput.clear), so the silencing is sent again at `horizon`, after the
  // last message that was scheduled.
  panic(now: number, horizon: number, sounding: NoteOffEvent[] = []) {
    sounding = [
      ...sounding,
      ...[...this.sounding.values()].filter((off) => off.until > now),
    ]
    this.sounding.clear()
    const { all, voices } = this.assignment
    const sinks = sinksOf(this.assignment)
    for (const sink of new Set([...sinks, ...(this.clockOutputs ?? [])])) {
      try {
        if (sink.clear !== undefined) {
          sink.clear()
          this.clockHorizons.delete(sink)
        }
      } catch {
        // clear() is optional in some browsers
      }
    }
    const held = this.dedupe.heldNotes()
    this.dedupe.reset()

    for (const time of [now, horizon]) {
      for (const sink of all) {
        for (const { channel, note } of held) {
          sink.send(noteOffBytes(channel, note), time)
        }
      }
      for (const off of sounding) {
        const offBytes = noteOffBytes(off.channel, off.note)
        for (const sink of all) {
          sink.send(offBytes, time)
        }
        const voiceSink = voices[off.voice]
        if (voiceSink !== null && !all.includes(voiceSink)) {
          voiceSink.send(offBytes, time)
        }
      }
      for (const sink of sinks) {
        for (const channel of MIDI_CHANNELS) {
          sink.send(allNotesOffBytes(channel), time)
        }
      }
    }
  }

  private silence(sink: MIDISink, now: number) {
    for (const channel of MIDI_CHANNELS) {
      sink.send(allNotesOffBytes(channel), now)
    }
  }
}
