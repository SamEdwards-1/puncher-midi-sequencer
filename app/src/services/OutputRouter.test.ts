import { describe, expect, it } from "vitest"
import { FakeSink } from "../test/fakes"
import { emptyAssignment, OutputRouter } from "./OutputRouter"

const noteOn = (voice: 0 | 1 | 2 | 3, note = 60, channel = 1) => ({
  type: "noteOn" as const,
  beat: 0,
  voice,
  note,
  velocity: 100,
  channel,
})

const noteOff = (voice: 0 | 1 | 2 | 3, note = 60, channel = 1) => ({
  type: "noteOff" as const,
  beat: 0,
  voice,
  note,
  channel,
})

describe("OutputRouter", () => {
  it("removing an All port sends one release for a shared key", () => {
    const old = new FakeSink()
    const router = new OutputRouter()
    router.setAssignment({ ...emptyAssignment(), all: [old] }, 0)
    router.route(noteOn(0), 5)
    router.route(noteOn(1), 5)
    router.setAssignment(emptyAssignment(), 8)
    expect(old.ofType(0x80)).toEqual([{ data: [0x80, 60, 0], time: 8 }])
  })

  it("a voice port promoted to All does not strand its voice-only note", () => {
    const sink = new FakeSink()
    const router = new OutputRouter()
    router.setAssignment({ all: [], voices: [sink, null, null, null] }, 0)
    router.route(noteOn(0), 5)
    router.setAssignment({ ...emptyAssignment(), all: [sink] }, 8)
    router.route(noteOff(0), 10)
    expect(sink.ofType(0x80)).toHaveLength(1)
  })

  it("adding an All port does not swallow the final note-off on a retained port", () => {
    const kept = new FakeSink()
    const router = new OutputRouter()
    router.setAssignment({ ...emptyAssignment(), all: [kept] }, 0)
    router.route(noteOn(0), 5)
    router.route(noteOn(1), 5)
    router.setAssignment(
      { ...emptyAssignment(), all: [kept, new FakeSink()] },
      6,
    )
    router.route(noteOff(0), 7)
    router.route(noteOff(1), 9)
    expect(kept.ofType(0x80)).toEqual([{ data: [0x80, 60, 0], time: 9 }])
  })

  it("releases a queued note after its start when its output is removed", () => {
    const old = new FakeSink()
    const router = new OutputRouter()
    router.setAssignment({ ...emptyAssignment(), all: [old] }, 0)
    router.route(noteOn(0), 100)
    router.setAssignment(emptyAssignment(), 5)
    expect(
      old.ofType(0x80).some(({ time }) => time !== undefined && time > 100),
    ).toBe(true)
  })

  it("repeats Stop after queued transport when an output cannot cancel messages", () => {
    const sent: { data: number[]; time: number | undefined }[] = []
    const sink = {
      send: (data: number[], time?: number) => {
        sent.push({ data, time })
      },
    }
    const router = new OutputRouter()
    router.setClockOutputs([sink], 0)
    router.clock([0xfa], 100)
    router.clock([0xf8], 120)
    router.clock([0xfc], 10)
    expect(sent).toContainEqual({ data: [0xfc], time: 121 })
  })
  it("routes sync independently from notes and de-duplicates clock outputs", () => {
    const notes = new FakeSink()
    const sync = new FakeSink()
    const router = new OutputRouter()
    router.setAssignment({ all: [notes], voices: [null, null, null, null] }, 0)
    router.setClockOutputs([sync, sync], 0)
    router.clock([0xf8], 10)
    router.route(noteOn(0), 10)
    expect(sync.sent).toEqual([{ data: [0xf8], time: 10 }])
    expect(notes.sent.every(({ data }) => data[0] !== 0xf8)).toBe(true)
    router.setClockOutputs([], 20)
    expect(sync.sent.at(-1)).toEqual({ data: [0xfc], time: 20 })
  })
  it("keeps an unchanged All port sounding when only its voice assignment is removed", () => {
    const sink = new FakeSink()
    const router = new OutputRouter()
    router.setAssignment({ all: [sink], voices: [sink, null, null, null] }, 0)
    router.route(noteOn(0), 5)
    router.setAssignment({ all: [sink], voices: [null, null, null, null] }, 10)
    expect(sink.ofType(0x80)).toEqual([])
  })
  it("releases a voice note immediately when its note-off is still scheduled ahead", () => {
    const voice = new FakeSink()
    const router = new OutputRouter()
    router.setAssignment({ all: [], voices: [voice, null, null, null] }, 0)
    router.route(noteOn(0), 5)
    router.route(noteOff(0), 100)
    router.panic(10, 101)
    expect(voice.ofType(0x80)).toContainEqual({ data: [0x80, 60, 0], time: 10 })
  })
  it("releases a rerouted voice even when another voice keeps the old port", () => {
    const previous = new FakeSink()
    const next = new FakeSink()
    const router = new OutputRouter()
    router.setAssignment(
      { all: [], voices: [previous, previous, null, null] },
      0,
    )
    router.route(noteOn(0), 5)
    router.route(noteOn(1, 64), 5)
    router.setAssignment({ all: [], voices: [next, previous, null, null] }, 10)
    expect(previous.ofType(0x80)).toEqual([{ data: [0x80, 60, 0], time: 10 }])
  })
  it("releases a removed voice port before its scheduled note-off", () => {
    const previous = new FakeSink()
    const router = new OutputRouter()
    router.setAssignment({ all: [], voices: [previous, null, null, null] }, 0)
    router.route(noteOn(0), 5)
    router.route(noteOff(0), 100)
    router.setAssignment(emptyAssignment(), 10)
    expect(previous.ofType(0x80)).toContainEqual({
      data: [0x80, 60, 0],
      time: 10,
    })
  })
  it("releases a voice-only port explicitly when its route changes", () => {
    const previous = new FakeSink()
    const next = new FakeSink()
    const router = new OutputRouter()
    router.setAssignment({ all: [], voices: [previous, null, null, null] }, 0)
    router.route(noteOn(0), 5)
    router.setAssignment({ all: [], voices: [next, null, null, null] }, 10)
    expect(previous.ofType(0x80)).toContainEqual({
      data: [0x80, 60, 0],
      time: 10,
    })
    expect(next.ofType(0x90)).toHaveLength(0)
  })
  it("sends a voice's notes to its own port and the All port", () => {
    const all = new FakeSink()
    const voice0 = new FakeSink()
    const router = new OutputRouter()
    router.setAssignment(
      { ...emptyAssignment(), all: [all], voices: [voice0, null, null, null] },
      0,
    )

    router.route(noteOn(0), 5)
    router.route(noteOff(0), 9)

    expect(voice0.sent).toEqual([
      { data: [0x90, 60, 100], time: 5 },
      { data: [0x80, 60, 0], time: 9 },
    ])
    expect(all.sent).toEqual(voice0.sent)
  })

  it("de-duplicates the All port but not the voice ports", () => {
    const all = new FakeSink()
    const voice0 = new FakeSink()
    const voice1 = new FakeSink()
    const router = new OutputRouter()
    router.setAssignment(
      { all: [all], voices: [voice0, voice1, null, null] },
      0,
    )

    router.route(noteOn(0), 5)
    router.route(noteOn(1), 5)

    expect(all.ofType(0x90)).toHaveLength(1)
    expect(voice0.ofType(0x90)).toHaveLength(1)
    expect(voice1.ofType(0x90)).toHaveLength(1)
  })

  it("sends only the All stream to a port chosen for both", () => {
    const shared = new FakeSink()
    const router = new OutputRouter()
    router.setAssignment(
      { all: [shared], voices: [shared, null, null, null] },
      0,
    )

    router.route(noteOn(0), 5)
    expect(shared.ofType(0x90)).toHaveLength(1)
  })

  it("routes CCs by their output", () => {
    const all = new FakeSink()
    const voice2 = new FakeSink()
    const router = new OutputRouter()
    router.setAssignment({ all: [all], voices: [null, null, voice2, null] }, 0)

    const cc = {
      type: "cc" as const,
      beat: 0,
      cc: 74,
      value: 10,
      channel: 3,
      source: "step" as const,
    }
    router.route({ ...cc, output: "all" }, 1)
    router.route({ ...cc, output: 2 }, 2)

    expect(all.sent).toEqual([{ data: [0xb2, 74, 10], time: 1 }])
    expect(voice2.sent).toEqual([{ data: [0xb2, 74, 10], time: 2 }])
  })

  it("silences a port that is unassigned", () => {
    const old = new FakeSink()
    const router = new OutputRouter()
    router.setAssignment({ ...emptyAssignment(), all: [old] }, 0)
    router.route(noteOn(0), 5)

    router.setAssignment(emptyAssignment(), 7)
    // the held note is released and every channel gets All Notes Off
    expect(old.ofType(0x80)).toEqual([{ data: [0x80, 60, 0], time: 7 }])
    expect(old.ofType(0xb0)).toHaveLength(16)
  })

  it("panics immediately and again after the last scheduled message", () => {
    const all = new FakeSink()
    const voice0 = new FakeSink()
    const router = new OutputRouter()
    router.setAssignment({ all: [all], voices: [voice0, null, null, null] }, 0)
    router.route(noteOn(0), 5)

    router.panic(10, 120, [noteOff(0)])

    expect(all.clearCount).toBe(1)
    expect(voice0.clearCount).toBe(1)
    for (const sink of [all, voice0]) {
      const times = sink.ofType(0xb0).map((message) => message.time)
      expect(times.filter((time) => time === 10)).toHaveLength(16)
      expect(times.filter((time) => time === 120)).toHaveLength(16)
      expect(sink.ofType(0x80).map((message) => message.time)).toContain(120)
    }
  })
})
