import { prepareMidi, readMidiFile } from "@midiseq/core"
import { describe, expect, it } from "vitest"
import {
  importOptions,
  midiFixture,
  POINT_COUNTS,
  playbackFixture,
} from "./fixtures"

describe("baseline fixture contract v1", () => {
  it("keeps deterministic fresh patches with all four envelope sizes", () => {
    for (const count of POINT_COUNTS) {
      const patch = playbackFixture("long", count)
      expect(
        patch.steps[0].envelopes.map((lane) => lane.points.length),
      ).toEqual([count, count, count, count])
      expect(patch).toEqual(playbackFixture("long", count))
      expect(patch.steps[0].envelopes[0].points).not.toBe(
        playbackFixture("long", count).steps[0].envelopes[0].points,
      )
    }
  })
  it("writes parseable multitrack overlapping MIDI with chosen source IDs", () => {
    const parsed = readMidiFile(midiFixture(64))
    if (!parsed.ok) throw new Error(parsed.error)
    const prepared = prepareMidi(parsed.midi)
    expect(prepared.count).toBe(512)
    expect(
      prepared.sources.map(({ track, channel }) => ({ track, channel })),
    ).toEqual(importOptions(128).sources)
    expect(
      parsed.midi.tracks.reduce((sum, track) => sum + track.ccs.length, 0),
    ).toBe(512)
    expect(prepared.longest).toBe(4)
  })
})
