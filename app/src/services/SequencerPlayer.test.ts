import {
  addEnvelope,
  createDefaultPatch,
  DEFAULT_ACCENT_AMOUNT,
  Engine,
  EngineEvent,
  ModulationTarget,
  noteCollisions,
  PatchJSON,
  setStep,
  stepEvents,
  updateEnvelope,
} from "@midiseq/core"
import { beforeEach, describe, expect, it, vi } from "vitest"
import {
  FakeClock,
  FakeSink,
  ManualRoundPreviewer,
  ManualTicker,
} from "../test/fakes"
import { OutputRouter } from "./OutputRouter"
import type { PlaybackBatch } from "./playbackProtocol"
import { PlaybackRunner } from "./playbackRunner"
import { playJob, RoundJob } from "./RoundPreviewer"
import { SequencerPlayer } from "./SequencerPlayer"
import { SoundFontSynth } from "./SoundFontSynth"

// 120 BPM: one beat every 500 ms, one quarter-note voice at half gate
const makePatch = (): PatchJSON => {
  const patch = createDefaultPatch()
  patch.pace = "4th"
  patch.steps[0].notes = [60]
  patch.steps[1].notes = [62]
  patch.voices[0] = {
    ...patch.voices[0],
    enabled: true,
    pace: "4th",
    gate: 0.5,
  }
  return patch
}

describe("SequencerPlayer", () => {
  it("does not burst old clock ticks when clock sending is enabled mid-play", () => {
    player.play()
    runFor(2000)
    all.sent.length = 0
    player.setSendClock(true)
    runFor(25)
    expect(all.sent.filter(({ data }) => data[0] === 0xf8).length).toBeLessThan(
      8,
    )
  })

  it("keeps external clock phase when the local ticker stalls", async () => {
    player.setExternalSync(true)
    player.startSynced(0, clock.time, 0)
    clock.time += 2000
    player.syncClock(4, clock.time, 120, 0)
    ticker.tick()
    const future = all
      .ofType(0x90)
      .filter(({ time }) => (time ?? 0) > clock.time)
    expect(future.at(-1)?.time).toBeCloseTo(3050, 1)
    expect(
      all.ofType(0x90).filter(({ time }) => time === clock.time),
    ).toHaveLength(0)
    const buffered = await bufferedPlayback()
    buffered.player.setExternalSync(true)
    buffered.player.startSynced(0, 1000, 0)
    buffered.clock.time = 1500
    buffered.flush()
    expect(buffered.synth.noteOn).not.toHaveBeenCalled()
    expect(buffered.player.transportBeat()).toBeCloseTo(0.65)
    buffered.player.dispose()
  })
  let clock: FakeClock
  let ticker: ManualTicker
  let all: FakeSink
  let voice0: FakeSink
  let player: SequencerPlayer

  const runFor = (ms: number) => {
    const end = clock.time + ms
    while (clock.time < end) {
      clock.time += 25
      ticker.tick()
    }
  }

  beforeEach(() => {
    clock = new FakeClock()
    clock.time = 1000
    ticker = new ManualTicker()
    all = new FakeSink()
    voice0 = new FakeSink()
    const router = new OutputRouter()
    player = new SequencerPlayer(makePatch(), router, {
      now: clock.now,
      ticker,
      seed: 1,
    })
    player.setOutputs({ all: [all], voices: [voice0, null, null, null] })
  })

  it("schedules notes on the beat grid after the start delay", () => {
    player.play()
    runFor(2000)

    // the clock ends at 3000 ms, so the 3050 ms note is already inside the
    // 100 ms lookahead
    const onTimes = all.ofType(0x90).map((message) => message.time)
    expect(onTimes).toEqual([1050, 1550, 2050, 2550, 3050])
    const offTimes = all.ofType(0x80).map((message) => message.time)
    expect(offTimes).toEqual([1300, 1800, 2300, 2800])
    expect(all.ofType(0x90).map((message) => message.data[1])).toEqual([
      60, 62, 60, 62, 60,
    ])
  })

  it("isolates Solo without rewriting Enable, including enabled automation and edits during Solo", () => {
    let patch = makePatch()
    patch.voices[1] = { ...patch.voices[0], channel: 2 }
    patch.modulations = [
      {
        target: { kind: "voice", voice: 0, setting: "enabled" },
        cc: 3,
        from: false,
        to: true,
      },
    ]
    patch = addEnvelope(patch, 0, {
      cc: 3,
      channel: 1,
      points: [{ time: 0, value: 127 }],
    })
    player.setPatch(patch)
    player.setSoloVoice(1)
    player.previewStep(0)
    runFor(500)
    expect(all.ofType(0x90).map(({ data }) => data[0] & 15)).toEqual([1])
    expect(patch.voices.map(({ enabled }) => enabled)).toEqual([
      true,
      true,
      false,
      false,
    ])
    // The soloed voice's own Enable automation still applies.
    player.setPatch({
      ...patch,
      modulations: [
        {
          ...patch.modulations[0],
          target: { kind: "voice", voice: 1, setting: "enabled" },
          from: false,
          to: false,
        },
      ],
    })
    all.sent.length = 0
    player.previewStep(0)
    runFor(500)
    expect(all.ofType(0x90)).toHaveLength(0)
    // An Enable edit while soloed survives releasing Solo.
    patch = {
      ...patch,
      voices: patch.voices.map((v, i) =>
        i === 1 ? { ...v, enabled: false } : v,
      ),
    }
    player.setPatch(patch)
    player.setSoloVoice(null)
    all.sent.length = 0
    player.previewStep(0)
    runFor(500)
    expect(all.ofType(0x90).map(({ data }) => data[0] & 15)).toEqual([0])
    // Switching Solo during transport applies the same isolation.
    player.stopPreview()
    player.setPatch({
      ...patch,
      voices: patch.voices.map((v, i) =>
        i === 1 ? { ...v, enabled: true } : v,
      ),
    })
    player.play()
    runFor(1000)
    player.setSoloVoice(1)
    runFor(1000)
    all.sent.length = 0
    runFor(2000)
    expect(all.ofType(0x90).length).toBeGreaterThan(0)
    expect(new Set(all.ofType(0x90).map(({ data }) => data[0] & 15))).toEqual(
      new Set([1]),
    )
    player.setSoloVoice(null)
    runFor(1000)
    all.sent.length = 0
    runFor(2000)
    expect(new Set(all.ofType(0x90).map(({ data }) => data[0] & 15))).toEqual(
      new Set([0, 1]),
    )
  })

  it("doesn't play a finished preview again when Solo or Mute is toggled", () => {
    player.setPatch(makePatch())
    player.previewStep(0)
    runFor(60_000)
    expect(player.sounding()).toBe(false)
    all.sent.length = 0

    player.setSoloVoice(1)
    runFor(500)
    player.setSoloVoice(null)
    runFor(500)
    player.setVoiceMuted(1, true)
    runFor(500)
    player.setVoiceMuted(1, false)
    runFor(500)
    expect(all.ofType(0x90)).toHaveLength(0)
  })

  it("plays a preview still sounding again when Solo is toggled, to hear the change", () => {
    player.setPatch(makePatch())
    player.previewStep(0)
    runFor(50)
    expect(player.sounding()).toBe(true)
    all.sent.length = 0
    player.setSoloVoice(0)
    runFor(500)
    expect(new Set(all.ofType(0x90).map(({ data }) => data[0] & 15))).toEqual(
      new Set([0]),
    )
  })

  it("temporarily mutes a voice without changing Enable and blocks its Enable automation", () => {
    let patch = makePatch()
    patch.modulations = [
      {
        target: { kind: "voice", voice: 0, setting: "enabled" },
        cc: 3,
        from: false,
        to: true,
      },
    ]
    patch = addEnvelope(patch, 0, {
      cc: 3,
      channel: 1,
      points: [{ time: 0, value: 127 }],
    })
    player.setPatch(patch)
    player.setVoiceMuted(0, true)
    player.previewStep(0)
    runFor(500)
    expect(all.ofType(0x90)).toHaveLength(0)
    expect(patch.voices[0].enabled).toBe(true)
    player.setVoiceMuted(0, false)
    all.sent.length = 0
    player.previewStep(0)
    runFor(500)
    expect(all.ofType(0x90).length).toBeGreaterThan(0)
  })

  it("waits for a buffered output before moving the sequence playhead", () => {
    const sink = Object.assign(new FakeSink(), { minimumLeadMs: () => 150 })
    const router = new OutputRouter()
    router.setAssignment(
      { all: [sink], voices: [null, null, null, null] },
      clock.time,
    )
    const delayed = new SequencerPlayer(makePatch(), router, {
      now: clock.now,
      ticker: new ManualTicker(),
      seed: 1,
    })

    delayed.play()
    // Even though the output needs more than the usual 100 ms lookahead,
    // its first note is sent now for the same time the playhead reaches it.
    expect(sink.ofType(0x90)[0].time).toBe(1150)
    expect(delayed.playhead(0)).toBeNull()
    clock.time = 1150
    expect(delayed.playhead(0)).toBe(0)
    delayed.dispose()
  })

  it("sends each note once, in time order, across overlapping windows", () => {
    player.play()
    runFor(5000)

    for (const sink of [all, voice0]) {
      const times = sink.sent.map((message) => message.time ?? 0)
      expect(times).toEqual([...times].sort((a, b) => a - b))
      // beats land at 1050 + 500k ms; the clock ends at 6000 ms and the
      // lookahead reaches 6100 ms, so k = 0..10
      expect(sink.ofType(0x90)).toHaveLength(11)
    }
  })

  it("never schedules further ahead than the lookahead", () => {
    player.play()
    for (let i = 0; i < 40; i++) {
      clock.time += 25
      ticker.tick()
      const latest = Math.max(...all.sent.map((message) => message.time ?? 0))
      expect(latest).toBeLessThanOrEqual(clock.time + 100)
    }
  })

  it("moves the playhead when each step comes due", () => {
    player.play()
    expect(player.step).toBeNull()
    runFor(75)
    expect(player.step).toBe(0)
    runFor(500)
    expect(player.step).toBe(1)
  })

  // The step the grid lights and the step editor follows is `step`; with
  // Flip it must walk the order the notes sound in, down the columns (#260).
  for (const flip of [false, true]) {
    it(`shows the step whose notes sound${flip ? ", with Flip latched" : ""}`, () => {
      const patch = makePatch()
      patch.size = 16
      patch.loop = { mode: "all", end: 15 }
      patch.steps.forEach((step, index) => {
        step.notes = [40 + index]
      })
      player.setPatch(patch)
      player.setActions({ flip })
      player.play()

      const shown: (number | null)[] = []
      const sounding: number[] = []
      for (let landed = 0; landed < 8; landed++) {
        // a quarter into each 500 ms step
        runFor(landed === 0 ? 175 : 500)
        shown.push(player.step)
        const due = all
          .ofType(0x90)
          .filter((message) => (message.time ?? 0) <= clock.time)
        sounding.push(due[due.length - 1].data[1] - 40)
      }
      expect(shown).toEqual(
        flip ? [0, 4, 8, 12, 1, 5, 9, 13] : [0, 1, 2, 3, 4, 5, 6, 7],
      )
      expect(sounding).toEqual(shown)
    })
  }

  // A loop of the 4 × 4 grid's first two rows: flipped, the playhead walks
  // its columns and never leaves it for the rows below.
  it("shows the loop's steps sounding down its columns, with Flip latched", () => {
    const patch = makePatch()
    patch.size = 16
    patch.loop = { mode: "custom", end: 7 }
    patch.steps.forEach((step, index) => {
      step.notes = [40 + index]
    })
    player.setPatch(patch)
    player.setActions({ flip: true })
    player.play()

    const shown: (number | null)[] = []
    const sounding: number[] = []
    for (let landed = 0; landed < 9; landed++) {
      runFor(landed === 0 ? 175 : 500)
      shown.push(player.step)
      const due = all
        .ofType(0x90)
        .filter((message) => (message.time ?? 0) <= clock.time)
      sounding.push(due[due.length - 1].data[1] - 40)
    }
    expect(shown).toEqual([0, 4, 1, 5, 2, 6, 3, 7, 0])
    expect(sounding).toEqual(shown)
  })

  it("shows where each voice is when its step comes due, not before", () => {
    player.play()
    expect(player.voiceDots).toBeNull()
    runFor(75)
    expect(player.voiceDots).toEqual([0, 0, 0, 0])
    // the second step is rendered ahead but has not sounded yet
    runFor(400)
    expect(player.voiceDots).toEqual([0, 0, 0, 0])
    // a quarter-note voice has played one dot, the 8th-note voices two
    runFor(100)
    expect(player.voiceDots).toEqual([1, 2, 2, 2])

    player.stop()
    expect(player.voiceDots).toBeNull()
  })

  it("follows each voice to the dot it is on as that dot comes due", () => {
    player.play()
    expect(player.playingDots).toBeNull()
    // the first dot sounds at 1050 ms
    runFor(75)
    expect(player.playingDots).toEqual([0, null, null, null])
    // a quarter-note voice reaches its second dot at 1550, rendered ahead
    runFor(400)
    expect(player.playingDots).toEqual([0, null, null, null])
    runFor(100)
    expect(player.playingDots).toEqual([1, null, null, null])

    player.stop()
    expect(player.playingDots).toBeNull()
  })

  it("accents by the amount it is given", () => {
    const patch = makePatch()
    patch.voices[0].pattern[0] = { ...patch.voices[0].pattern[0], accent: "+" }
    player.setPatch(patch)
    player.setAccentAmount(30)

    // a clicked step, and the sequence playing, both hear it
    player.previewStep(0)
    player.play()
    runFor(100)
    const velocities = all.ofType(0x90).map((message) => message.data[2])
    expect(velocities).toEqual([94, 94])
  })

  it("an audition sounds the chord asked for, not the step already there", () => {
    const patch = makePatch()
    const prepare = vi.fn(async () => stepEvents(patch, 1))
    const router = new OutputRouter()
    const sink = new FakeSink()
    const auditioned = new SequencerPlayer(patch, router, {
      now: clock.now,
      ticker: new ManualTicker(),
      prepareStepEvents: prepare,
    })
    auditioned.setOutputs({ all: [sink], voices: [null, null, null, null] })
    const candidate = structuredClone(patch)
    candidate.steps[1].notes = [72]
    auditioned.previewStep(1, candidate)
    expect(sink.ofType(0x90).map((message) => message.data[1])).toEqual([72])
    // no one-off patch reaches the worker, which keeps what it is sent
    expect(prepare).not.toHaveBeenCalled()
    auditioned.dispose()
  })

  it("an audition hears Mute, and a change to it doesn't replay the real step", () => {
    const patch = makePatch()
    const router = new OutputRouter()
    const sink = new FakeSink()
    const auditioned = new SequencerPlayer(patch, router, {
      now: clock.now,
      ticker: new ManualTicker(),
    })
    auditioned.setOutputs({ all: [sink], voices: [null, null, null, null] })
    const candidate = structuredClone(patch)
    candidate.steps[1].notes = [72]
    auditioned.previewStep(1, candidate)
    auditioned.setVoiceMuted(1, true)
    expect(sink.ofType(0x90).map((message) => message.data[1])).toEqual([72])
    expect(auditioned.preview).toBeNull()
    auditioned.setVoiceMuted(0, true)
    auditioned.previewStep(1, candidate)
    expect(sink.ofType(0x90)).toHaveLength(1)
    auditioned.dispose()
  })

  it("anchors a prepared audition after the worker reply and ignores superseded clicks", async () => {
    const patch = makePatch()
    const requests: ((events: EngineEvent[] | null) => void)[] = []
    const router = new OutputRouter()
    const sink = new FakeSink()
    const delayed = new SequencerPlayer(patch, router, {
      now: clock.now,
      ticker: new ManualTicker(),
      prepareStepEvents: () => new Promise((resolve) => requests.push(resolve)),
    })
    delayed.setOutputs({ all: [sink], voices: [null, null, null, null] })
    delayed.previewStep(0)
    delayed.previewStep(1)
    requests[0](stepEvents(patch, 0))
    await Promise.resolve()
    expect(sink.ofType(0x90)).toHaveLength(0)
    clock.time = 1200
    requests[1](stepEvents(patch, 1))
    await Promise.resolve()
    expect(delayed.preview?.time).toBe(1200)
    expect(sink.ofType(0x90)[0].data[1]).toBe(62)

    delayed.previewStep(0)
    delayed.panic()
    const afterPanic = sink.sent.length
    requests[2](stepEvents(patch, 0))
    await Promise.resolve()
    expect(sink.sent).toHaveLength(afterPanic)
    delayed.dispose()
  })

  it("follows a tempo change from the current beat", () => {
    player.play()
    runFor(1000)
    player.setPatch({ ...makePatch(), tempo: 60 })
    all.sent.length = 0
    runFor(3000)

    const onTimes = all.ofType(0x90).map((message) => message.time ?? 0)
    const gaps = onTimes.slice(1).map((time, index) => time - onTimes[index])
    expect(gaps.length).toBeGreaterThan(0)
    for (const gap of gaps) {
      expect(gap).toBeCloseTo(1000, 6)
    }
  })

  it("stops the ticker and silences every port on stop", () => {
    player.play()
    runFor(1100)
    player.stop()

    expect(ticker.isRunning).toBe(false)
    expect(player.isPlaying).toBe(false)
    expect(player.step).toBeNull()
    expect(all.clearCount).toBe(1)
    // All Notes Off on 16 channels, now and after the last scheduled message
    expect(all.ofType(0xb0)).toHaveLength(32)
    expect(voice0.ofType(0xb0)).toHaveLength(32)

    const sentAfterStop = all.sent.length
    runFor(1000)
    expect(all.sent).toHaveLength(sentAfterStop)
  })

  describe("pause", () => {
    it("holds the step and the playhead where they were, silenced", () => {
      player.play()
      // step 1 lands at 1050 ms and lasts 500 ms
      runFor(250)
      player.pause()

      expect(player.isPaused).toBe(true)
      expect(player.isPlaying).toBe(true)
      expect(ticker.isRunning).toBe(false)
      expect(all.ofType(0xb0)).toHaveLength(32)
      const sentAtPause = all.sent.length

      clock.time += 5000
      ticker.tick()
      expect(player.step).toBe(0)
      expect(player.playhead(0)).toBeCloseTo(0.4)
      // it still sounds, for the playhead to stay up
      expect(player.sounding()).toBe(true)
      // nothing to record onto while it stands still
      expect(player.stepProgress()).toBeNull()
      expect(all.sent).toHaveLength(sentAtPause)
    })

    it("plays on from the beat it was held at, with what was sent ahead", () => {
      player.play()
      // at 1500 ms the lookahead has sent step 2's note, due at 1550
      runFor(500)
      expect(all.ofType(0x90).map((message) => message.time)).toEqual([
        1050, 1550,
      ])
      player.pause()
      expect(player.playhead(0)).toBeCloseTo(0.9)

      clock.time = 3000
      const before = all.sent.length
      player.play()
      expect(player.isPaused).toBe(false)
      // it waits out the start delay where it was held
      expect(player.playhead(0)).toBeCloseTo(0.9)

      runFor(900)
      // the 50 ms start delay, then the 50 ms left of step 1
      const resumed = all.sent.slice(before).filter((m) => m.data[0] === 0x90)
      expect(resumed.map((message) => message.time)).toEqual([3100, 3600])
      expect(resumed.map((message) => message.data[1])).toEqual([62, 60])
      expect(player.playhead(player.step ?? -1)).toBeCloseTo(0.6)
    })

    it("stops from paused, and plays from the start after", () => {
      player.play()
      runFor(600)
      player.pause()
      player.stop()
      expect(player.isPaused).toBe(false)
      expect(player.isPlaying).toBe(false)
      expect(player.step).toBeNull()

      clock.time += 1000
      const before = all.sent.length
      player.play()
      runFor(75)
      expect(player.step).toBe(0)
      expect(all.sent.slice(before).find((m) => m.data[0] === 0x90)).toEqual(
        expect.objectContaining({ data: [0x90, 60, expect.any(Number)] }),
      )
    })

    it("does nothing while stopped, or paused already", () => {
      player.pause()
      expect(player.isPaused).toBe(false)
      player.play()
      runFor(100)
      player.pause()
      const sent = all.sent.length
      player.pause()
      expect(all.sent).toHaveLength(sent)
    })
  })

  it("panics without playing", () => {
    player.panic()
    expect(all.ofType(0xb0)).toHaveLength(32)
    expect(player.isPlaying).toBe(false)
  })

  describe("dispose", () => {
    it("silences what is playing, and plays nothing after", () => {
      player.play()
      runFor(600)
      player.dispose()

      expect(player.isPlaying).toBe(false)
      expect(all.ofType(0xb0)).toHaveLength(32)
      expect(ticker.isRunning).toBe(false)

      const sent = all.sent.length
      player.play()
      player.previewStep(0)
      player.dispose()
      runFor(1000)
      expect(player.isPlaying).toBe(false)
      expect(all.sent).toHaveLength(sent)
    })

    it("silences a clicked step still sounding", () => {
      player.previewStep(0)
      player.dispose()
      expect(all.ofType(0xb0)).toHaveLength(32)
      expect(ticker.isRunning).toBe(false)
    })

    it("sends nothing when nothing is sounding", () => {
      player.dispose()
      expect(all.sent).toEqual([])
    })
  })

  describe("a late tick", () => {
    it("sends what fell due a little late, rather than pausing", () => {
      player.play()
      runFor(925)
      // everything up to 2045 ms is out; the next tick comes 110 ms on
      clock.time = 1945
      ticker.tick()
      clock.time = 2055
      ticker.tick()

      expect(all.ofType(0x90).map((message) => message.time)).toEqual([
        1050, 1550, 2055,
      ])
      expect(player.stats.report()).toMatchObject({
        late: 1,
        maxLate: 5,
        stalls: 0,
      })
    })

    it("pauses the sequence after a stall, then picks up where it was", () => {
      player.play()
      runFor(1000)
      // everything up to 2100 ms is out when the page stalls for two seconds
      clock.time += 2000
      ticker.tick()
      // what was due 0.1 beat into the second step is due now
      expect(player.step).toBe(0)
      expect(player.playhead(0)).toBeCloseTo(0.1)
      runFor(1000)

      // no burst: the beat goes on 500 ms apart from where it paused, and
      // the note sounding across the stall ends as the sequence reaches its
      // end
      expect(all.ofType(0x90).map((message) => message.time)).toEqual([
        1050, 1550, 2050, 4450, 4950,
      ])
      expect(all.ofType(0x80).map((message) => message.time)).toEqual([
        1300, 1800, 4200, 4700,
      ])
      expect(player.stats.report()).toMatchObject({
        late: 0,
        stalls: 1,
        stalled: 1900,
      })
    })

    it("keeps the clock pulsing through a stall rather than bursting", () => {
      player.setSendClock(true)
      player.play()
      runFor(1000)
      clock.time += 2000
      ticker.tick()
      runFor(1000)

      const ticks = all.sent
        .filter((message) => message.data[0] === 0xf8)
        .map((message) => message.time ?? 0)
      const gaps = ticks.slice(1).map((time, index) => time - ticks[index])
      // a 24th of a beat apart, but for the one pause
      const uneven = gaps.filter((gap) => Math.abs(gap - 500 / 24) > 1e-6)
      expect(uneven).toHaveLength(1)
      expect(uneven[0]).toBeGreaterThan(1900)
    })

    // A buffered output holds the clock through a stall while its worker
    // reply is pending, then its lead drops to zero. The zero-lead delivery
    // stall branch moved the anchor without clearing the pivot, and
    // beatAt/timeAt read the pivot before the anchor: the reply was
    // scheduled under the stale pivot, in the past, and stalled again.
    it("stall_recovery_on_zero_lead_output_is_not_ignored_after_buffered_pivot", () => {
      let lead = 150
      const sink = Object.assign(new FakeSink(), { minimumLeadMs: () => lead })
      const router = new OutputRouter()
      router.setAssignment(
        { all: [sink], voices: [null, null, null, null] },
        clock.time,
      )
      let reply: (() => void) | undefined
      const flush = () => {
        const next = reply
        reply = undefined
        next?.()
      }
      const buffered = new SequencerPlayer(makePatch(), router, {
        now: clock.now,
        ticker,
        seed: 1,
        playbackWorker: (patch, seed) => {
          const runner = new PlaybackRunner()
          runner.command({ kind: "init", patch, seed })
          return {
            command: (command) => runner.command(command),
            render: (window, received) => {
              const batch = runner.window(window)
              reply = () => received(batch)
            },
            cancel: () => {
              reply = undefined
              return false
            },
            dispose: () => runner.dispose(),
          }
        },
      })
      const state = buffered as unknown as { scheduledUntil: number }
      buffered.play()
      flush()
      for (let tick = 0; tick < 20; tick++) {
        clock.time += 25
        ticker.tick()
        flush()
      }
      // the page stalls: the buffered output holds the clock two seconds
      // ahead, and the render it asks for is still on its way
      clock.time += 2000
      ticker.tick()
      lead = 0
      clock.time += 2000
      flush()
      // the reply's delivery stall moved the clock on to now
      expect(state.scheduledUntil).toBeGreaterThanOrEqual(clock.time)
      expect(buffered.stats.report()).toMatchObject({ stalls: 2 })
      for (let tick = 0; tick < 4; tick++) {
        clock.time += 25
        ticker.tick()
        flush()
      }
      expect(buffered.stats.report()).toMatchObject({ stalls: 2, late: 0 })
      buffered.dispose()
    })

    it("beatAt_future_does_not_change_beatAt_now", () => {
      const sink = Object.assign(new FakeSink(), { minimumLeadMs: () => 150 })
      const router = new OutputRouter()
      router.setAssignment(
        { all: [sink], voices: [null, null, null, null] },
        clock.time,
      )
      const buffered = new SequencerPlayer(makePatch(), router, {
        now: clock.now,
        ticker,
        seed: 1,
      })
      buffered.play()
      runFor(500)
      const patch = makePatch()
      patch.tempo = 60
      buffered.setPatch(patch)
      ticker.tick()
      const clockOf = buffered as unknown as {
        beatAt(time: number): number
        clockHistory: unknown[]
      }
      expect(clockOf.clockHistory.length).toBeGreaterThan(0)
      const before = clockOf.beatAt(clock.time)
      clockOf.beatAt(clock.time + 60000)
      expect(clockOf.beatAt(clock.time)).toBe(before)
      buffered.dispose()
    })
  })

  describe("a tick's render budget", () => {
    // As busy as it gets at the fastest tempo: every voice at the fastest
    // pace, every dot ratcheted four times, on steps a bar long.
    const busyPatch = (): PatchJSON => {
      const patch = makePatch()
      patch.tempo = 400
      patch.pace = "1bar"
      patch.steps[0].notes = [60, 64, 67]
      patch.steps[1].notes = [62, 65, 69]
      patch.voices = patch.voices.map((voice) => ({
        ...voice,
        enabled: true,
        pace: "32ndT",
        gate: 0.1,
        pattern: voice.pattern.map((dot) => ({ ...dot, ratchet: 4 as const })),
      }))
      return patch
    }

    // Plays `patch` from 1000 ms for `ms`, each tick's rendering counted:
    // the player's own, with no rounds played ahead alongside it.
    const playFor = (patch: PatchJSON, ms: number, renderBudget?: number) => {
      const sink = new FakeSink()
      const router = new OutputRouter()
      const played = new SequencerPlayer(patch, router, {
        now: clock.now,
        ticker,
        seed: 1,
        roundPreviewer: new ManualRoundPreviewer().create,
        renderBudget,
      })
      played.setOutputs({ all: [sink], voices: [null, null, null, null] })
      const render = vi.spyOn(Engine.prototype, "render")
      const spent: number[] = []
      const counted = () => {
        spent.push(
          render.mock.results.reduce(
            (sum, result) =>
              sum + (result.type === "return" ? result.value.spent : 0),
            0,
          ),
        )
        render.mockClear()
      }
      clock.time = 1000
      played.play()
      counted()
      const end = clock.time + ms
      while (clock.time < end) {
        clock.time += 25
        ticker.tick()
        counted()
      }
      render.mockRestore()
      played.stop()
      return { sink, spent, stats: played.stats.report() }
    }

    const noteOns = (sink: FakeSink) =>
      sink.ofType(0x90).map(({ data, time }) => ({ data, time: time ?? 0 }))

    // a tick at 400 BPM needs a couple of dozen of the engine's ticks
    it("keeps each tick to its budget", () => {
      const { spent, stats } = playFor(busyPatch(), 2000, 16)
      expect(Math.max(...spent)).toBe(16)
      expect(stats.behind).toBeGreaterThan(0)
    })

    it("sends just the same when a small budget keeps up, a tick later", () => {
      // at 120 BPM a tick needs a few, but the first lookahead more
      const whole = playFor(makePatch(), 3000)
      const small = playFor(makePatch(), 3000, 4)
      expect(small.stats.behind).toBeGreaterThan(0)
      expect(small.stats).toMatchObject({ late: 0, stalls: 0 })
      expect(small.sink.sent).toEqual(whole.sink.sent)
    })

    it("pauses for what it cannot keep up with, rather than rushing or dropping it", () => {
      const whole = playFor(busyPatch(), 3000)
      // Empty steps no longer spend budget sampling envelopes, so use a
      // budget below what the notes themselves need to force a stall.
      const starved = playFor(busyPatch(), 3000, 8)
      expect(whole.stats).toMatchObject({ behind: 0, stalls: 0, late: 0 })
      expect(starved.stats.stalls).toBeGreaterThan(0)
      expect(starved.stats.late).toBe(0)

      // the same notes in the same order, only fewer of them in the time
      const played = noteOns(starved.sink)
      const due = noteOns(whole.sink)
      expect(played.length).toBeGreaterThan(0)
      expect(played.length).toBeLessThan(due.length)
      expect(played.map(({ data }) => data)).toEqual(
        due.slice(0, played.length).map(({ data }) => data),
      )
      // and never closer together than they are due, on any channel
      for (const channel of [0, 1, 2, 3]) {
        const gaps = (notes: typeof played) => {
          const times = notes
            .filter(({ data }) => (data[0] & 0x0f) === channel)
            .map(({ time }) => time)
          return times.slice(1).map((time, index) => time - times[index])
        }
        const dueGaps = gaps(due)
        gaps(played).forEach((gap, index) => {
          expect(gap).toBeGreaterThanOrEqual(dueGaps[index] - 1e-6)
        })
      }
    })
  })

  describe("previewStep", () => {
    // one sequencer step is 1 beat (500 ms); the voice plays 8ths
    const previewPatch = () => {
      const patch = makePatch()
      patch.steps[0].notes = [60, 64]
      patch.voices[0] = {
        ...patch.voices[0],
        pace: "8th",
        rule: "up",
        velocity: 90,
        channel: 4,
      }
      return patch
    }

    it("plays the step through the voices instead of as a chord", () => {
      player.setPatch(previewPatch())
      player.previewStep(0)
      runFor(500)

      // the arpeggio steps through the notes rather than sounding together
      expect(all.ofType(0x90)).toEqual([
        { data: [0x93, 60, 90], time: 1000 },
        { data: [0x93, 64, 90], time: 1250 },
      ])
      expect(all.ofType(0x80).map((message) => message.time)).toEqual([
        1125, 1375,
      ])
    })

    it("starts the playhead and sound together after preparing a step", () => {
      const sink = new FakeSink()
      const router = new OutputRouter()
      router.setAssignment(
        { all: [sink], voices: [null, null, null, null] },
        1000,
      )
      // Simulate a step taking 200 ms to prepare between the two clock reads.
      let reads = 0
      const delayed = new SequencerPlayer(previewPatch(), router, {
        now: () => (++reads === 1 ? 1000 : 1200),
        ticker: new ManualTicker(),
        seed: 1,
      })

      delayed.previewStep(0)

      expect(sink.ofType(0x90)[0].time).toBe(1200)
      expect(delayed.playhead(0)).toBe(0)
      delayed.dispose()
    })

    it("waits for a buffered output before auditioning a step", () => {
      const sink = Object.assign(new FakeSink(), { minimumLeadMs: () => 150 })
      const router = new OutputRouter()
      router.setAssignment(
        { all: [sink], voices: [null, null, null, null] },
        clock.time,
      )
      const delayed = new SequencerPlayer(previewPatch(), router, {
        now: clock.now,
        ticker: new ManualTicker(),
        seed: 1,
      })

      delayed.previewStep(0)
      expect(sink.ofType(0x90)[0].time).toBe(1150)
      expect(delayed.playhead(0)).toBeNull()
      clock.time = 1150
      expect(delayed.playhead(0)).toBe(0)
      delayed.dispose()
    })

    it("follows a voice's own rhythm pattern", () => {
      const patch = previewPatch()
      patch.voices[0] = {
        ...patch.voices[0],
        pace: "16th",
        patternLength: 2,
        pattern: patch.voices[0].pattern.map((dot, index) => ({
          ...dot,
          on: index % 2 === 0,
        })),
      }
      player.setPatch(patch)
      player.previewStep(0)
      runFor(500)

      // every other 16th rests, so notes land on the beat and halfway
      expect(all.ofType(0x90).map((message) => message.time)).toEqual([
        1000, 1250,
      ])
    })

    it("stays quiet on an empty step", () => {
      player.setPatch(previewPatch())
      player.previewStep(20)
      expect(all.sent).toHaveLength(0)
    })

    it("keeps to the four notes a step plays", () => {
      const patch = previewPatch()
      // a fifth note, as a file saved before the count was fixed may hold
      patch.steps[0].notes = [48, 55, 60, 64, 72]
      patch.voices[0] = { ...patch.voices[0], pace: "16th" }
      player.setPatch(patch)
      player.previewStep(0)
      runFor(500)

      // one note per voice, lowest first; the fifth never sounds
      expect(all.ofType(0x90).map((message) => message.data[1])).toEqual([
        48, 55, 60, 64,
      ])
    })

    it("sounds a slow step all the way through", () => {
      const patch = previewPatch()
      // 4 bars, 8 seconds of 8ths
      patch.pace = "4bar"
      player.setPatch(patch)
      player.previewStep(0)
      runFor(9000)

      const ons = all.ofType(0x90).map((message) => message.time ?? 0)
      expect(ons).toHaveLength(32)
      expect(Math.max(...ons)).toBe(1000 + 7750)
      expect(ticker.isRunning).toBe(false)
    })

    it("sends ahead only as far as the lookahead", () => {
      const patch = previewPatch()
      patch.pace = "4bar"
      player.setPatch(patch)
      player.previewStep(0)

      const last = Math.max(...all.sent.map((message) => message.time ?? 0))
      expect(last).toBeLessThanOrEqual(1000 + 100)
    })

    it("plays a step as the sequence first reaches it", () => {
      const patch = previewPatch()
      // a dotted-8th voice comes to step 1 a quarter of a beat in
      patch.voices[0] = { ...patch.voices[0], pace: "8thD" }
      player.setPatch(patch)
      player.previewStep(1)
      runFor(500)

      expect(all.ofType(0x90).map((message) => message.time)).toEqual([1250])
    })

    it("is cut short by clicking another step, its notes ended", () => {
      const patch = previewPatch()
      patch.pace = "4bar"
      player.setPatch(patch)
      player.previewStep(0)
      runFor(1000)
      player.previewStep(1)
      runFor(9000)

      // step 0 sounds for a second of its 8, and none of it is left hanging
      const step0 = all.sent.filter(
        (message) => message.data[1] === 60 || message.data[1] === 64,
      )
      const ons = step0.filter((message) => (message.data[0] & 0xf0) === 0x90)
      const offs = step0.filter((message) => (message.data[0] & 0xf0) === 0x80)
      expect(Math.max(...ons.map((message) => message.time ?? 0))).toBeLessThan(
        2200,
      )
      expect(offs).toHaveLength(ons.length)
    })

    it("pauses after a stall, as the sequence does", () => {
      const patch = previewPatch()
      patch.pace = "4bar"
      player.setPatch(patch)
      player.previewStep(0)
      // sent up to 2100 ms when the page stalls for three seconds
      runFor(1000)
      clock.time += 3000
      ticker.tick()
      // 1100 ms into its 8 seconds, where it paused
      expect(player.playhead(0)).toBeCloseTo(1100 / 8000)
      runFor(1000)

      const ons = all.ofType(0x90).map((message) => message.time ?? 0)
      const gaps = ons.slice(1).map((time, index) => time - ons[index])
      // 8ths 250 ms apart, but for the one pause
      expect(gaps.filter((gap) => gap !== 250)).toEqual([250 + 2900])
      expect(player.stats.report()).toMatchObject({ stalls: 1, late: 0 })
    })

    it("stops sending once silenced", () => {
      const patch = previewPatch()
      patch.pace = "4bar"
      player.setPatch(patch)
      player.previewStep(0)
      runFor(1000)
      player.panic()
      const sent = all.ofType(0x90).length
      runFor(2000)

      expect(all.ofType(0x90)).toHaveLength(sent)
      expect(ticker.isRunning).toBe(false)
    })
  })

  describe("roundNotes", () => {
    // each step is a beat; a dotted-8th voice comes to it at a different
    // point each time round
    const driftingPatch = () => {
      const patch = makePatch()
      patch.voices[0] = { ...patch.voices[0], pace: "8thD" }
      return patch
    }

    it("are the notes the sounding step plays this time round", () => {
      player.setPatch(driftingPatch())
      player.play()
      // step 0 lands at 1050 ms, and again at 2050 ms, 2 beats on
      runFor(100)
      expect(player.roundNotes?.step).toBe(0)
      expect(player.roundNotes?.notes.map((note) => note.start)).toEqual([
        0, 0.75,
      ])

      runFor(1000)
      expect(player.roundNotes?.step).toBe(0)
      // its only dot, at beat 2.25, falls a quarter of the way in
      expect(player.roundNotes?.notes.map((note) => note.start)).toEqual([0.25])
      expect(all.ofType(0x90).map((message) => message.time)).toContain(2175)

      player.stop()
      expect(player.roundNotes).toBeNull()
    })

    it("follow an edit made while the step sounds", () => {
      player.setPatch(driftingPatch())
      player.play()
      runFor(100)
      const patch = driftingPatch()
      patch.steps[0].notes = [67]
      player.setPatch(patch)

      expect(player.roundNotes?.notes.map((note) => note.note)).toEqual([
        67, 67,
      ])
    })

    describe("played ahead in their own time", () => {
      let previewer: ManualRoundPreviewer
      let patch: PatchJSON
      let deferred: SequencerPlayer
      const notesShown = () =>
        deferred.roundNotes?.notes.map((note) => note.note)

      beforeEach(() => {
        previewer = new ManualRoundPreviewer()
        patch = driftingPatch()
        deferred = new SequencerPlayer(patch, new OutputRouter(), {
          now: clock.now,
          ticker,
          seed: 1,
          roundPreviewer: previewer.create,
        })
        deferred.setOutputs({ all: [all], voices: [voice0, null, null, null] })
      })

      it("wait on what is due, and show once played", () => {
        deferred.play()
        // the first note is out before its round has been played ahead
        expect(all.ofType(0x90).map((message) => message.time)).toEqual([1050])
        expect(previewer.wakes).toBe(1)
        runFor(100)
        expect(deferred.step).toBe(0)
        expect(deferred.roundNotes).toBeNull()

        const job = previewer.take()
        expect(job).not.toBeNull()
        previewer.finish(job as RoundJob)
        expect(deferred.roundNotes?.notes.map((note) => note.start)).toEqual([
          0, 0.75,
        ])
        expect(previewer.take()).toBeNull()
      })

      it("keep to the latest edit, whichever is played first", () => {
        deferred.play()
        runFor(100)
        const before = previewer.take() as RoundJob
        const patch = driftingPatch()
        patch.steps[0].notes = [67]
        deferred.setPatch(patch)
        expect(previewer.wakes).toBe(2)
        const after = previewer.take() as RoundJob
        expect(after.id).toBe(before.id)
        expect(after.revision).toBeGreaterThan(before.revision)

        previewer.finish(after)
        previewer.finish(before)
        expect(deferred.roundNotes?.notes.map((note) => note.note)).toEqual([
          67, 67,
        ])
      })

      it("forget a round gone by, and play the sounding one first", () => {
        deferred.play()
        runFor(100)
        const gone = previewer.take() as RoundJob
        // step 1 lands at 1550 ms, then step 0 again at 2050 ms
        runFor(1000)
        previewer.finish(gone)
        expect(deferred.roundNotes).toBeNull()

        previewer.finish(previewer.take() as RoundJob)
        expect(deferred.roundNotes?.step).toBe(0)
        expect(deferred.roundNotes?.notes.map((note) => note.start)).toEqual([
          0.25,
        ])
      })

      it("are not played again for an edit none of them hears", () => {
        deferred.play()
        // step 1 lands at 1550 ms, so it is on its way behind step 0
        runFor(500)
        expect(previewer.takeAll().map(({ id }) => id)).toEqual([0, 1])
        const wakes = previewer.wakes

        const unheard: PatchJSON[] = [
          { ...patch, name: "Renamed" },
          { ...patch, tempo: 90 },
          {
            ...patch,
            modOuts: patch.modOuts.map((out) => ({ ...out, enabled: true })),
          },
          {
            ...patch,
            voices: patch.voices.map((voice) => ({ ...voice, program: 5 })),
          },
          // a CC that drives nothing, on a step with notes already
          addEnvelope(patch, 0, {
            cc: 1,
            channel: 1,
            points: [{ time: 0, value: 10 }],
          }),
        ]
        for (const edit of unheard) {
          deferred.setPatch(edit)
          expect(previewer.take()).toBeNull()
        }
        expect(previewer.wakes).toBe(wakes)
        expect(deferred.roundStats.report()).toMatchObject({
          replays: 0,
          unheard: 5,
          requested: 2,
        })

        // the next round on its way is played with the patch the worker
        // already has
        runFor(500)
        const next = previewer.take()
        expect(next?.id).toBe(2)
        expect(next?.patch).toBe(patch)
      })

      it("are played again for an edit they hear, the sounding one first", () => {
        deferred.play()
        runFor(500)
        previewer.takeAll()

        const heard: PatchJSON[] = [
          setStep(patch, 1, { notes: [67] }),
          {
            ...patch,
            voices: patch.voices.map((voice, index) =>
              index === 0 ? { ...voice, pace: "16th" } : voice,
            ),
          },
          { ...patch, syncVoices: true },
          // the first points on a step without notes, which take the
          // recorded loop on to it
          addEnvelope(patch, 3, {
            cc: 1,
            channel: 1,
            points: [{ time: 0, value: 10 }],
          }),
        ]
        heard.forEach((edit, index) => {
          deferred.setPatch(edit)
          const replays = previewer.takeAll()
          expect(replays.map(({ id, revision }) => [id, revision])).toEqual([
            [0, index + 1],
            [1, index + 1],
          ])
          expect(replays.every((job) => job.patch === edit)).toBe(true)
        })
        expect(deferred.roundStats.report()).toMatchObject({
          replays: 4,
          unheard: 0,
        })
      })

      it("hear an envelope on a CC that drives a setting, not one on any other", () => {
        deferred.play()
        runFor(100)
        previewer.takeAll()
        const edit = (edited: PatchJSON) => {
          deferred.setPatch(edited)
          return previewer.takeAll().length
        }

        const modulated: PatchJSON = {
          ...patch,
          modulations: [
            {
              target: { kind: "voice", voice: 0, setting: "pace" },
              cc: 3,
              from: "16th",
              to: "4th",
            },
          ],
        }
        expect(edit(modulated)).toBe(1)
        const driving = addEnvelope(modulated, 0, {
          cc: 3,
          channel: 1,
          points: [{ time: 0, value: 0 }],
        })
        expect(edit(driving)).toBe(1)
        const [{ id }] = driving.steps[0].envelopes
        const other = addEnvelope(driving, 0, {
          cc: 74,
          channel: 1,
          points: [{ time: 0, value: 20 }],
        })
        expect(edit(other)).toBe(0)
        expect(
          edit(
            updateEnvelope(other, 0, id, { points: [{ time: 0, value: 127 }] }),
          ),
        ).toBe(1)
      })

      it("are played again for a new accent amount, not for the same one", () => {
        deferred.play()
        runFor(100)
        previewer.takeAll()

        deferred.setAccentAmount(DEFAULT_ACCENT_AMOUNT)
        expect(previewer.take()).toBeNull()
        deferred.setAccentAmount(30)
        expect(previewer.takeAll()).toEqual([
          expect.objectContaining({ id: 0, accentAmount: 30 }),
        ])
      })

      it("are each played with what was held and selected as it was reached", () => {
        deferred.play()
        runFor(100)
        previewer.takeAll()
        deferred.setAction("hold", true)
        deferred.setSelectedVoice(2)
        deferred.setPatch({ ...patch, name: "Renamed" })
        expect(previewer.take()).toBeNull()

        // the next round, reached at 1550 ms, which Hold keeps on step 0
        runFor(400)
        const held = previewer.take() as RoundJob
        expect(held.from.actions.hold).toBe(true)
        expect(held.from.selectedVoice).toBe(2)
        previewer.finish(held)
        runFor(100)
        expect(deferred.roundNotes?.step).toBe(0)
        expect(deferred.roundNotes?.notes).toEqual(playJob(held).notes)
      })

      it("show the latest played while an edit's replay is on its way, and never go back", () => {
        deferred.play()
        runFor(100)
        const before = previewer.take() as RoundJob
        deferred.setPatch(setStep(patch, 0, { notes: [67] }))
        const after = previewer.take() as RoundJob

        // played before the edit, they show until those after it come back
        previewer.finish(before)
        expect(notesShown()).toEqual([60, 60])
        expect(deferred.roundNotes).toMatchObject({
          id: before.id,
          revision: before.revision,
        })
        expect(deferred.roundNotes?.collisions).toEqual(
          noteCollisions(deferred.roundNotes?.notes ?? []),
        )
        const previousPicture = deferred.roundNotes
        previewer.finish(after)
        expect(notesShown()).toEqual([67, 67])
        expect(deferred.roundNotes).toMatchObject({
          id: after.id,
          revision: after.revision,
        })
        expect(deferred.roundNotes?.collisions).toEqual(
          noteCollisions(deferred.roundNotes?.notes ?? []),
        )
        expect(deferred.roundNotes).not.toBe(previousPicture)
        const latestPicture = deferred.roundNotes
        previewer.finish(before)
        expect(notesShown()).toEqual([67, 67])
        expect(deferred.roundNotes).toBe(latestPicture)
        expect(deferred.roundStats.report()).toMatchObject({
          stale: 1,
          current: 1,
          dropped: 1,
        })
      })

      it("keep to one replay a round, however many edits come while one plays", () => {
        deferred.play()
        runFor(500)
        const underWay = previewer.take() as RoundJob
        let edited = patch
        for (let note = 61; note <= 110; note++) {
          edited = setStep(edited, 0, { notes: [note] })
          deferred.setPatch(edited)
        }

        const replays = previewer.takeAll()
        expect(replays.map(({ id, revision }) => [id, revision])).toEqual([
          [0, 50],
          [1, 50],
        ])
        expect(replays.every((job) => job.patch === edited)).toBe(true)
        previewer.finish(underWay)
        expect(notesShown()).toEqual([60, 60])
        for (const job of replays) {
          previewer.finish(job)
        }
        expect(notesShown()).toEqual([110, 110])
      })

      it("hand a round lost with its worker out again, until it has gone by", () => {
        deferred.play()
        runFor(100)
        const job = previewer.take() as RoundJob
        expect(previewer.take()).toBeNull()

        previewer.lose(job)
        expect(previewer.take()).toMatchObject({
          id: job.id,
          revision: job.revision,
        })
        deferred.stop()
        previewer.lose(job)
        expect(previewer.take()).toBeNull()
        expect(deferred.roundStats.report()).toMatchObject({
          requested: 2,
          lost: 2,
        })
      })

      it("come back to nothing once stopped, nor to the rounds played after", () => {
        deferred.play()
        runFor(100)
        const late = previewer.take() as RoundJob
        deferred.stop()
        previewer.finish(late)
        expect(deferred.isPlaying).toBe(false)
        expect(deferred.roundNotes).toBeNull()
        expect(previewer.take()).toBeNull()

        deferred.play()
        runFor(100)
        previewer.finish(late)
        expect(deferred.roundNotes).toBeNull()
        const fresh = previewer.take() as RoundJob
        expect(fresh.id).not.toBe(late.id)
        previewer.finish(fresh)
        expect(deferred.roundNotes?.step).toBe(0)
      })

      it("come back to nothing once disposed", () => {
        deferred.play()
        runFor(100)
        const late = previewer.take() as RoundJob
        deferred.dispose()
        expect(previewer.disposed).toBe(true)

        previewer.finish(late)
        deferred.play()
        expect(deferred.isPlaying).toBe(false)
        expect(deferred.roundNotes).toBeNull()
      })
    })
  })

  describe("playhead", () => {
    it("is nowhere while nothing sounds", () => {
      expect(player.playhead(0)).toBeNull()
      expect(player.sounding()).toBe(false)
    })

    it("crosses each step as the sequence plays it", () => {
      player.play()
      // step 1 lands at 1050 ms and lasts a beat, 500 ms
      runFor(300)
      expect(player.step).toBe(0)
      expect(player.playhead(0)).toBeCloseTo(0.5)
      expect(player.playhead(1)).toBeNull()

      runFor(500)
      expect(player.step).toBe(1)
      expect(player.playhead(1)).toBeCloseTo(0.5)
      expect(player.playhead(0)).toBeNull()

      player.stop()
      expect(player.step).toBeNull()
      expect(player.playhead(1)).toBeNull()
    })

    it("crosses a held step again each time round", () => {
      player.play()
      runFor(300)
      player.setAction("hold", true)

      // step 1 lands at 1050 ms; Hold keeps it at 1550 and again at 2050
      runFor(500)
      expect(player.step).toBe(0)
      expect(player.playhead(0)).toBeCloseTo(0.5)
      runFor(500)
      expect(player.step).toBe(0)
      expect(player.playhead(0)).toBeCloseTo(0.5)
      // recording still reads the held step as played out
      expect(player.stepProgress()?.time).toBe(1)

      // let go, the round in progress plays out and step 2 lands at 2550
      player.setAction("hold", false)
      runFor(200)
      expect(player.step).toBe(0)
      expect(player.playhead(0)).toBeCloseTo(0.9)
      runFor(300)
      expect(player.step).toBe(1)
      expect(player.playhead(1)).toBeCloseTo(0.5)
    })

    it("crosses a clicked step as it sounds, and is gone once it has", () => {
      player.previewStep(1)
      expect(player.playhead(1)).toBe(0)
      expect(player.playhead(0)).toBeNull()

      clock.time += 250
      expect(player.playhead(1)).toBeCloseTo(0.5)
      expect(player.sounding()).toBe(true)

      clock.time += 250
      expect(player.playhead(1)).toBeNull()
      expect(player.sounding()).toBe(false)
    })

    it("crosses a slow step all the way", () => {
      const patch = makePatch()
      // 4 bars, 8 seconds
      patch.pace = "4bar"
      player.setPatch(patch)
      player.previewStep(0)

      clock.time += 6000
      expect(player.playhead(0)).toBeCloseTo(3 / 4)
      clock.time += 2000
      expect(player.playhead(0)).toBeNull()
    })

    it("goes with the sound when it is stopped", () => {
      player.previewStep(0)
      player.panic()
      expect(player.playhead(0)).toBeNull()
      expect(player.sounding()).toBe(false)
    })
  })

  describe("MIDI clock", () => {
    const clockBytesSent = () =>
      all.sent.filter((message) => message.data[0] >= 0xf8)

    it("sends start, 24 ticks to the beat, then stop", () => {
      player.setSendClock(true)
      player.play()
      runFor(1000)

      const sent = clockBytesSent()
      expect(sent[0].data).toEqual([0xfa])
      expect(sent[0].time).toBe(1050)

      const ticks = sent.filter((message) => message.data[0] === 0xf8)
      // the first beat lands at 1050 ms, and a beat is 500 ms at 120 BPM
      expect(ticks[0].time).toBe(1050)
      expect(ticks[24].time).toBeCloseTo(1550, 6)
      // every tick is its own message, evenly spaced
      for (let index = 1; index <= 24; index++) {
        const gap = (ticks[index].time ?? 0) - (ticks[index - 1].time ?? 0)
        expect(gap).toBeCloseTo(500 / 24, 6)
      }

      player.stop()
      expect(clockBytesSent().at(-1)?.data).toEqual([0xfc])
    })

    it("stops on a pause, and continues on from the tick it got to", () => {
      player.setSendClock(true)
      player.play()
      // held half a beat in, on tick 12, at 1300 ms
      runFor(300)
      player.pause()
      expect(clockBytesSent().at(-1)?.data).toEqual([0xfc])

      clock.time = 3000
      const before = all.sent.length
      player.play()
      runFor(500)
      const sent = all.sent
        .slice(before)
        .filter((message) => message.data[0] >= 0xf8)
      expect(sent[0]).toEqual(expect.objectContaining({ data: [0xfb] }))
      expect(sent[0].time).toBe(3050)
      // tick 13 lands a 24th of a beat after the start delay, at 3050 ms
      const ticks = sent.filter((message) => message.data[0] === 0xf8)
      expect(ticks[0].time).toBeCloseTo(3050 + 500 / 24, 6)
      for (let index = 1; index < ticks.length; index++) {
        const gap = (ticks[index].time ?? 0) - (ticks[index - 1].time ?? 0)
        expect(gap).toBeCloseTo(500 / 24, 6)
      }
      // a stop already went out with the pause
      player.pause()
      player.stop()
      expect(
        all.sent.filter((message) => message.data[0] === 0xfc),
      ).toHaveLength(2)
    })

    it("stays quiet unless it is asked for", () => {
      player.play()
      runFor(1000)
      expect(clockBytesSent()).toHaveLength(0)
    })

    it("only goes to the ports taking the whole sequence", () => {
      player.setSendClock(true)
      player.play()
      runFor(500)
      // the voice's own port carries its notes, not the transport
      expect(voice0.sent.some((message) => message.data[0] >= 0xf8)).toBe(false)
    })
  })

  describe("modulation", () => {
    const PACE: ModulationTarget = { kind: "voice", voice: 0, setting: "pace" }
    // Voice 1's pace from a 16th to a 4th, on CC 3, which the second step
    // ramps from the one to the other across its beat; that step sends
    // brightness as well.
    const modulated = () => {
      let patch: PatchJSON = {
        ...makePatch(),
        modulations: [{ target: PACE, cc: 3, from: "16th", to: "4th" }],
      }
      patch = addEnvelope(patch, 1, {
        cc: 3,
        channel: 1,
        shape: "ramps",
        points: [
          { time: 0, value: 0 },
          { time: 1, value: 127 },
        ],
      })
      return addEnvelope(patch, 1, {
        cc: 74,
        channel: 1,
        points: [{ time: 0, value: 20 }],
      })
    }
    const ccsSent = () => all.ofType(0xb0).map((message) => message.data[1])

    it("shows the settings the sounding step drives, as its envelopes have them now", () => {
      player.setPatch(modulated())
      expect(player.modulated).toBeNull()
      player.play()
      // the first step, which drives nothing
      runFor(75)
      expect(player.modulated).toEqual([])
      // the second lands at 1550 ms: a twentieth of the way along its ramp
      runFor(500)
      expect(player.modulated).toEqual([
        { target: PACE, cc: 3, ccValue: 6, value: "16th" },
      ])
      // and past halfway, an 8th
      runFor(250)
      expect(player.modulated).toEqual([
        { target: PACE, cc: 3, ccValue: 70, value: "8th" },
      ])

      player.stop()
      expect(player.modulated).toBeNull()
    })

    it("sends the CCs driving settings unless told not to, and the rest either way", () => {
      player.setPatch(modulated())
      player.play()
      runFor(1000)
      expect(ccsSent()).toContain(3)
      expect(ccsSent()).toContain(74)
      player.stop()

      all.sent.length = 0
      player.setSendModulationCCs(false)
      player.play()
      runFor(1000)
      expect(ccsSent()).not.toContain(3)
      expect(ccsSent()).toContain(74)
      // the setting still follows its CC
      expect(player.modulated).toMatchObject([{ target: PACE }])
      player.stop()

      // nor does a clicked step send them
      all.sent.length = 0
      player.previewStep(1)
      expect(ccsSent()).toEqual([74])
    })
  })
})

const bufferedPlayback = async (renderBudget?: number) => {
  let latencyMs = 150
  const clock = new FakeClock()
  clock.time = 1000
  const context = {
    get currentTime() {
      return 10 + (clock.time - 1000) / 1000
    },
    destination: {} as AudioNode,
    getOutputTimestamp() {
      return {
        contextTime: 10 + (clock.time - 1000) / 1000 - latencyMs / 1000,
        performanceTime: clock.time,
      }
    },
  }
  const synth = {
    connect: vi.fn(),
    noteOn: vi.fn(),
    noteOff: vi.fn(),
    controllerChange: vi.fn(),
    programChange: vi.fn(),
    isReady: Promise.resolve(),
    soundBankManager: { addSoundBank: vi.fn() },
  }
  const sound = new SoundFontSynth(context as unknown as AudioContext, {
    createSynth: async () => synth,
    now: clock.now,
  })
  await sound.loadSoundFont(new ArrayBuffer(8))
  const nominalAttacks: number[] = []
  const originalSend = sound.send.bind(sound)
  sound.send = (data, timestamp) => {
    if ((data[0] & 0xf0) === 0x90 && data[2] > 0)
      nominalAttacks.push(timestamp ?? clock.time)
    originalSend(data, timestamp)
  }
  const router = new OutputRouter()
  router.setAssignment(
    { all: [sound], voices: [null, null, null, null] },
    clock.time,
  )
  const ticker = new ManualTicker()
  const previewer = new ManualRoundPreviewer()
  let reply: (() => void) | undefined
  let waitingBatch: PlaybackBatch | undefined
  const flush = () => {
    const next = reply
    reply = undefined
    next?.()
  }
  const player = new SequencerPlayer(makePatch(), router, {
    now: clock.now,
    renderBudget,
    ticker,
    roundPreviewer: previewer.create,
    seed: 1,
    playbackWorker: (patch, seed) => {
      const runner = new PlaybackRunner()
      runner.command({ kind: "init", patch, seed })
      return {
        command: (command) => runner.command(command),
        render: (window, received) => {
          const batch = runner.window(window)
          waitingBatch = batch
          reply = () => {
            waitingBatch = undefined
            received(batch)
          }
        },
        cancel: () => {
          reply = undefined
          return false
        },
        dispose: () => runner.dispose(),
      }
    },
  })
  return {
    clock,
    context,
    synth,
    sound,
    ticker,
    player,
    flush,
    waiting: () => waitingBatch,
    nominalAttacks,
    setLatency: (ms: number) => {
      latencyMs = ms
    },
  }
}

it("keeps a late worker reply's step playhead behind the buffered synth's audible deadline", async () => {
  const { clock, context, synth, ticker, player, flush } =
    await bufferedPlayback()
  player.play()
  flush()
  for (clock.time = 1025; clock.time <= 1450; clock.time += 25) {
    ticker.tick()
    flush()
  }
  clock.time = 1475
  ticker.tick()
  // This reply arrives at the previous dispatched horizon, so the old
  // wall-clock stall check passes although its attack is inside audio latency.
  clock.time = 1650
  flush()
  const nextNote = synth.noteOn.mock.calls.find((call) => call[1] === 62)
  expect(nextNote).toBeDefined()
  const stamp = context.getOutputTimestamp()
  const audibleAt =
    stamp.performanceTime + (nextNote?.[3].time - stamp.contextTime) * 1000
  clock.time = audibleAt - 1
  expect(player.playhead(1)).toBeNull()
  clock.time = audibleAt
  expect(player.playhead(1)).not.toBeNull()
  expect(player.playhead(1)).toBeCloseTo(0)
  player.dispose()
})

const lateBufferedPlayback = async (deliveredAt = 1650) => {
  const setup = await bufferedPlayback()
  const { clock, ticker, player, flush } = setup
  player.play()
  flush()
  for (clock.time = 1025; clock.time <= 1450; clock.time += 25) {
    ticker.tick()
    flush()
  }
  clock.time = 1475
  ticker.tick()
  clock.time = deliveredAt
  return setup
}

it("holds buffered transport at the dispatched horizon instead of running ahead while a reply waits", async () => {
  const { clock, context, synth, player, flush } =
    await lateBufferedPlayback(1700)
  expect(player.transportBeat()).toBeCloseTo(0.95)
  flush()
  expect(player.transportBeat()).toBeCloseTo(0.95)
  clock.time = 1849
  expect(player.transportBeat()).toBeCloseTo(0.95)
  clock.time = 1850
  expect(player.transportBeat()).toBeCloseTo(0.95)
  const stamp = context.getOutputTimestamp()
  const audioTime = synth.noteOn.mock.calls.find((call) => call[1] === 62)?.[3]
    .time
  clock.time = stamp.performanceTime + (audioTime - stamp.contextTime) * 1000
  expect(clock.time).toBeCloseTo(1875)
  expect(player.playhead(1)).not.toBeNull()
  expect(player.playhead(1)).toBeCloseTo(0)
  player.dispose()
})

for (const gate of [0.9, 0.95]) {
  it(`keeps a queued release at gate ${gate} fixed across a buffered hold's tempo edit`, async () => {
    const { clock, ticker, player, synth, context, flush } =
      await bufferedPlayback()
    const patch = makePatch()
    patch.voices[0].gate = gate
    player.setPatch(patch)
    player.play()
    flush()
    for (clock.time = 1025; clock.time <= 1450; clock.time += 25) {
      ticker.tick()
      flush()
    }
    const release = synth.noteOff.mock.calls.find((call) => call[1] === 60)?.[2]
      .time
    expect(release).toBeCloseTo(10.025 + gate / 2)
    clock.time = 1475
    ticker.tick()
    clock.time = 1550
    flush()
    patch.tempo = 240
    player.setPatch({ ...patch })
    clock.time = 1600
    ticker.tick()
    flush()
    expect(
      synth.noteOff.mock.calls.find((call) => call[1] === 60)?.[2].time,
    ).toBe(release)
    const attack = synth.noteOn.mock.calls.find((call) => call[1] === 62)?.[3]
      .time
    const stamp = context.getOutputTimestamp()
    const audibleAt =
      stamp.performanceTime + (attack - stamp.contextTime) * 1000
    expect(audibleAt).toBeCloseTo(1725)
    clock.time = audibleAt
    expect(player.playhead(1)).not.toBeNull()
    expect(player.playhead(1)).toBeCloseTo(0)
    clock.time += 25
    expect(player.playhead(1)).toBeCloseTo(0.1)
    player.dispose()
  })
}

for (const pausedAt of [1700, 1800]) {
  it(`resumes the still-unheard attack after pausing a buffered hold at ${pausedAt}ms`, async () => {
    const { clock, context, player, synth, flush } =
      await lateBufferedPlayback()
    flush()
    clock.time = pausedAt
    player.pause()
    flush()
    clock.time = 2000
    player.play()
    flush()
    const attacks = synth.noteOn.mock.calls.filter((call) => call[1] === 62)
    expect(attacks).toHaveLength(2)
    const audioTime = attacks[1][3].time
    expect(audioTime).toBeCloseTo(11.05)
    const stamp = context.getOutputTimestamp()
    clock.time = stamp.performanceTime + (audioTime - stamp.contextTime) * 1000
    expect(clock.time).toBeCloseTo(2200)
    expect(player.playhead(1)).not.toBeNull()
    expect(player.playhead(1)).toBeCloseTo(0)
    player.dispose()
  })
}

it("keeps actual audible deadlines and monotonic transport through repeated late worker replies", async () => {
  const { clock, context, synth, player, ticker, flush, waiting } =
    await bufferedPlayback()
  player.play()
  flush()
  let delayed = 0
  let previous = player.transportBeat()
  const monotonic = () => {
    const beat = player.transportBeat()
    expect(beat).toBeGreaterThanOrEqual(previous - 1e-9)
    previous = beat
  }
  for (let ticks = 0; delayed < 8 && ticks < 1000; ticks++) {
    clock.time += 25
    ticker.tick()
    monotonic()
    const attack = waiting()?.events.find((event) => event.type === "noteOn")
    if (attack !== undefined) {
      for (let wait = 0; wait < 7; wait++) {
        clock.time += 25
        ticker.tick()
        monotonic()
      }
      flush()
      monotonic()
      const options = synth.noteOn.mock.calls.at(-1)?.[3]
      const stamp = context.getOutputTimestamp()
      const audibleAt =
        stamp.performanceTime + (options.time - stamp.contextTime) * 1000
      clock.time = audibleAt - 1
      ticker.tick()
      monotonic()
      expect(player.transportBeat()).toBeLessThan(attack.beat)
      clock.time = audibleAt
      monotonic()
      flush()
      monotonic()
      expect(
        (player as unknown as { clockHistory: unknown[] }).clockHistory.length,
      ).toBeLessThanOrEqual(3)
      delayed++
    } else {
      flush()
      monotonic()
    }
  }
  expect(delayed).toBe(8)
  player.dispose()
})

it("keeps already settled music moving after an empty reply during an increased-output-latency hold", async () => {
  const { clock, context, synth, ticker, player, flush, setLatency, waiting } =
    await bufferedPlayback()
  player.play()
  flush()
  setLatency(250)
  clock.time = 1500
  ticker.tick()
  flush()
  const state = player as unknown as { scheduledUntil: number }
  const settled = state.scheduledUntil
  clock.time = 1525
  ticker.tick()
  expect(waiting()?.events).toHaveLength(0)
  flush()
  const release = synth.noteOff.mock.calls.find((call) => call[1] === 60)?.[2]
    .time
  expect(release).toBeDefined()
  const stamp = context.getOutputTimestamp()
  const releaseAt = stamp.performanceTime + (release - stamp.contextTime) * 1000
  clock.time = releaseAt + 65
  // Gate 0.5 released at transport beat 0.5; the settled continuation
  // remains valid even though the newer request covers a smaller horizon.
  expect(player.transportBeat()).toBeCloseTo(0.63)
  expect(player.stepProgress()?.time).toBeCloseTo(0.63)
  expect(state.scheduledUntil).toBeGreaterThanOrEqual(settled)
  player.dispose()
})

it("keeps queued step progress available when output lead declines during a future tempo pivot", async () => {
  const { clock, ticker, player, setLatency, waiting, flush } =
    await bufferedPlayback()
  player.play()
  flush()
  setLatency(50)
  const patch = makePatch()
  patch.tempo = 240
  player.setPatch(patch)
  clock.time = 1025
  ticker.tick()
  expect(waiting()?.events).toHaveLength(0)
  flush()
  clock.time = 1180
  expect(player.playhead(0)).not.toBeNull()
  expect(player.playhead(0)).toBeCloseTo(0.01)
  expect(player.transportBeat()).toBeCloseTo(0.01)
  player.dispose()
})

it("keeps partial-budget buffered attacks aligned with the actual output clock", async () => {
  const {
    clock,
    context,
    ticker,
    player,
    synth,
    nominalAttacks,
    waiting,
    flush,
  } = await bufferedPlayback(1)
  let partialReplies = 0
  let inspected = 0
  let previousBeat = 0
  player.play()
  for (let tick = 0; tick < 200; tick++) {
    if (waiting()?.done === false) partialReplies++
    flush()
    const beat = player.transportBeat()
    expect(beat).toBeGreaterThanOrEqual(previousBeat - 1e-9)
    previousBeat = beat
    const stamp = context.getOutputTimestamp()
    while (inspected < synth.noteOn.mock.calls.length) {
      const audioTime = synth.noteOn.mock.calls[inspected][3].time
      const audibleAt =
        stamp.performanceTime + (audioTime - stamp.contextTime) * 1000
      expect(audibleAt).toBeCloseTo(nominalAttacks[inspected])
      inspected++
    }
    clock.time += 25
    ticker.tick()
  }
  expect(partialReplies).toBeGreaterThan(0)
  expect(inspected).toBeGreaterThan(2)
  player.dispose()
})
