import { describe, expect, it } from "vitest"
import { readMidiFile } from "./midiRead"

const word = (value: number, length: number) =>
  Array.from(
    { length },
    (_, index) => (value >>> ((length - 1 - index) * 8)) & 0xff,
  )
const chunk = (id: string, body: number[], length = body.length) => [
  ...new TextEncoder().encode(id),
  ...word(length, 4),
  ...body,
]
const header = (division = 96, count = 1, length = 6) =>
  chunk("MThd", [0, 1, ...word(count, 2), ...word(division, 2)], length)
const ended = [0, 0xff, 0x2f, 0]
const file = (...parts: number[][]) => new Uint8Array(parts.flat())

// Byte fixtures keep malformed framing independent of the MIDI writer.
describe("MIDI file framing", () => {
  it("rejects a zero-length bar before the preview divides by its length", () => {
    const track = [0, 0xff, 0x58, 4, 0, 2, 24, 8, ...ended]
    expect(readMidiFile(file(header(), chunk("MTrk", track))).ok).toBe(false)
  })

  it("rejects a zero tempo instead of offering infinite BPM", () => {
    const track = [0, 0xff, 0x51, 3, 0, 0, 0, ...ended]
    expect(readMidiFile(file(header(), chunk("MTrk", track))).ok).toBe(false)
  })

  it.each([
    [0x90, 128, 100],
    [0x90, 60, 255],
    [0xb0, 74, 128],
  ])("rejects status bytes in channel data (%i %i %i)", (...message) => {
    const track = [0, ...message, ...ended]
    expect(readMidiFile(file(header(), chunk("MTrk", track))).ok).toBe(false)
  })

  it("rejects zero PPQ instead of returning nonfinite note beats", () => {
    const track = [0, 0x90, 60, 100, 96, 0x80, 60, 0, ...ended]
    expect(readMidiFile(file(header(0), chunk("MTrk", track))).ok).toBe(false)
  })

  it("rejects a header shorter than its six required bytes", () => {
    expect(readMidiFile(file(header(96, 1, 5), chunk("MTrk", ended))).ok).toBe(
      false,
    )
  })

  it("rejects a header declaring no tracks", () => {
    expect(readMidiFile(file(header(96, 0))).ok).toBe(false)
  })

  it("rejects a missing declared track at a complete chunk boundary", () => {
    expect(readMidiFile(file(header(96, 2), chunk("MTrk", ended))).ok).toBe(
      false,
    )
  })

  it("rejects a track chunk extending past the file even when it contains end-of-track", () => {
    expect(readMidiFile(file(header(), chunk("MTrk", ended, 20))).ok).toBe(
      false,
    )
  })

  it("rejects a truncated unknown chunk before the declared track", () => {
    expect(readMidiFile(file(header(), chunk("JUNK", [0], 20))).ok).toBe(false)
  })

  it("keeps complete unknown chunks and extended headers compatible", () => {
    const extended = chunk("MThd", [0, 1, 0, 1, 0, 96, 99, 100])
    const track = [0, 0x90, 60, 100, 96, 0x80, 60, 0, ...ended]
    const result = readMidiFile(
      file(extended, chunk("JUNK", [1, 2, 3]), chunk("MTrk", track)),
    )
    expect(result).toMatchObject({
      ok: true,
      midi: {
        tracks: [{ notes: [{ note: 60, start: 0, end: 1 }] }],
        lengthBeats: 1,
      },
    })
  })
})
