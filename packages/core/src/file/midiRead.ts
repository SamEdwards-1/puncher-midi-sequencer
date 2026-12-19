/**
 * Reading a Standard MIDI File — type 0 or 1 — into what an import needs:
 * each track's notes and controller changes, timed in beats, with the tempo
 * and metre it starts at. Everything else a file can hold (system exclusive,
 * pitch bend, lyrics and the rest) is read past.
 */

export interface ImportedNote {
  channel: number
  note: number
  velocity: number
  // in beats from the file's start
  start: number
  end: number
}

export interface ImportedCC {
  channel: number
  cc: number
  value: number
  beat: number
}

export interface ImportedTrack {
  // its place in the file, from 0
  index: number
  name: string
  notes: ImportedNote[]
  ccs: ImportedCC[]
}

export interface ImportedMidi {
  // the tempo and metre it starts in, if it says
  bpm: number | null
  timeSignature: [number, number] | null
  tracks: ImportedTrack[]
  // to the end of the last note or event
  lengthBeats: number
}

export type MidiReadResult =
  | { ok: true; midi: ImportedMidi }
  | { ok: false; error: string }

class Reader {
  at = 0
  constructor(
    readonly bytes: Uint8Array,
    readonly end = bytes.length,
  ) {}

  get done() {
    return this.at >= this.end
  }

  byte(): number {
    if (this.at >= this.end) {
      throw new Error("The file ends partway through.")
    }
    return this.bytes[this.at++]
  }

  word(count: number): number {
    let value = 0
    for (let index = 0; index < count; index++) {
      value = value * 256 + this.byte()
    }
    return value
  }

  text(count: number): string {
    const start = this.at
    this.skip(count)
    return new TextDecoder().decode(this.bytes.subarray(start, this.at))
  }

  skip(count: number) {
    if (count < 0 || this.at + count > this.end) {
      throw new Error("The file ends partway through.")
    }
    this.at += count
  }

  // seven bits a byte, the high bit set on all but the last
  variable(): number {
    let value = 0
    for (let count = 0; count < 4; count++) {
      const byte = this.byte()
      value = value * 128 + (byte & 0x7f)
      if (byte < 0x80) {
        return value
      }
    }
    throw new Error("A length runs on too long.")
  }
}

// The data bytes each kind of channel message carries.
const dataLength = (status: number) =>
  (status & 0xf0) === 0xc0 || (status & 0xf0) === 0xd0 ? 1 : 2

interface PendingNote {
  start: number
  velocity: number
  next?: PendingNote
}

const readTrack = (reader: Reader, ppq: number, midi: ImportedMidi) => {
  const track: ImportedTrack = {
    index: midi.tracks.length,
    name: "",
    notes: [],
    ccs: [],
  }
  // Overlapping strikes of one key release oldest first. Unlinking the
  // first strike stays constant time even for a track full of overlaps.
  const open: ({ first: PendingNote; last: PendingNote } | undefined)[] = []
  let tick = 0
  let running = 0

  const release = (channel: number, note: number) => {
    const slot = (channel - 1) * 128 + note
    const queue = open[slot]
    if (!queue) return
    const { start, velocity, next } = queue.first
    if (next) queue.first = next
    else open[slot] = undefined
    const end = tick / ppq
    track.notes.push({ channel, note, velocity, start, end })
    midi.lengthBeats = Math.max(midi.lengthBeats, end)
  }

  while (!reader.done) {
    tick += reader.variable()
    let status = reader.byte()
    if (status < 0x80) {
      reader.at--
      // running status: the last channel message's status carries on
      if (running === 0) {
        throw new Error("A track starts without a status.")
      }
      status = running
    }

    if (status === 0xff) {
      const type = reader.byte()
      const length = reader.variable()
      if (type === 0x03 && track.name === "") {
        track.name = reader.text(length).trim()
      } else if (type === 0x51 && length === 3 && midi.bpm === null) {
        const micros = reader.word(3)
        if (micros === 0) throw new Error("The MIDI tempo cannot be zero.")
        midi.bpm = 60_000_000 / micros
      } else if (type === 0x58 && length >= 2 && midi.timeSignature === null) {
        const numerator = reader.byte()
        const power = reader.byte()
        if (numerator === 0)
          throw new Error("The MIDI bar cannot have zero beats.")
        midi.timeSignature = [numerator, 2 ** power]
        reader.skip(length - 2)
      } else if (type === 0x2f) {
        reader.skip(length)
        break
      } else {
        reader.skip(length)
      }
      continue
    }
    if (status === 0xf0 || status === 0xf7) {
      reader.skip(reader.variable())
      continue
    }
    if (status > 0xf0) {
      // system common and realtime bytes have no place in a file; step past
      continue
    }

    running = status
    const channel = (status & 0x0f) + 1
    const kind = status & 0xf0
    const first = reader.byte()
    const second = dataLength(status) === 2 ? reader.byte() : 0
    if (first >= 128 || second >= 128) {
      throw new Error("Invalid MIDI channel message data.")
    }

    if (kind === 0x90 && second > 0) {
      const slot = (channel - 1) * 128 + first
      const queue = open[slot]
      const strike = { velocity: second, start: tick / ppq }
      if (queue === undefined) {
        open[slot] = { first: strike, last: strike }
      } else {
        queue.last.next = strike
        queue.last = strike
      }
    } else if (kind === 0x80 || (kind === 0x90 && second === 0)) {
      release(channel, first)
    } else if (kind === 0xb0) {
      const beat = tick / ppq
      track.ccs.push({ channel, cc: first, value: second, beat })
      midi.lengthBeats = Math.max(midi.lengthBeats, beat)
    }
  }

  // a note never released ends with its track
  open.forEach((_, slot) => {
    const channel = Math.floor(slot / 128) + 1
    const note = slot % 128
    while (open[slot]) release(channel, note)
  })
  // CCs are already in tick order. Notes were appended in release order.
  track.notes.sort((a, b) => a.start - b.start || a.note - b.note)
  midi.tracks.push(track)
}

/**
 * The file's tracks with their notes and CCs in beats. Only the first tempo
 * and time signature are kept: an import takes the file's timing in beats,
 * so a tempo change moves nothing, and only the starting tempo is offered.
 */
export const readMidiFile = (bytes: Uint8Array): MidiReadResult => {
  try {
    const reader = new Reader(bytes)
    if (reader.text(4) !== "MThd") {
      return { ok: false, error: "That isn't a MIDI file." }
    }
    const headerLength = reader.word(4)
    if (headerLength < 6) {
      throw new Error("The MIDI header is too short.")
    }
    const format = reader.word(2)
    const count = reader.word(2)
    const division = reader.word(2)
    reader.skip(headerLength - 6)
    if (format > 1) {
      return {
        ok: false,
        error: "Only type 0 and type 1 MIDI files can be imported.",
      }
    }
    if (division & 0x8000) {
      return {
        ok: false,
        error: "This file is timed in SMPTE frames rather than beats.",
      }
    }
    if (count === 0) {
      throw new Error("The MIDI file has no tracks.")
    }
    if (division === 0) {
      throw new Error("The MIDI timing must have ticks per beat.")
    }
    const ppq = division

    const midi: ImportedMidi = {
      tracks: [],
      bpm: null,
      timeSignature: null,
      lengthBeats: 0,
    }
    while (midi.tracks.length < count) {
      const id = reader.text(4)
      const length = reader.word(4)
      const start = reader.at
      // Validate every declared chunk before reading it, including unknown ones.
      reader.skip(length)
      if (id === "MTrk") {
        // a reader of its own, so a track can't read into the next
        const track = new Reader(bytes, reader.at)
        track.at = start
        readTrack(track, ppq, midi)
      }
    }

    return { ok: true, midi }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "It couldn't be read.",
    }
  }
}
