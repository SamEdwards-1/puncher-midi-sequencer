import { createDefaultPatch } from "@midiseq/core"
import { describe, expect, it } from "vitest"
import {
  FakeClock,
  FakeSink,
  ManualRoundPreviewer,
  ManualTicker,
} from "../test/fakes"
import { OutputRouter } from "./OutputRouter"
import type { PlaybackBatch } from "./playbackProtocol"
import { PlaybackRunner } from "./playbackRunner"
import { SequencerPlayer } from "./SequencerPlayer"

const setup = () => {
  const clock = new FakeClock()
  clock.time = 1000
  const ticker = new ManualTicker()
  const previewer = new ManualRoundPreviewer()
  const sink = new FakeSink()
  const router = new OutputRouter()
  router.setAssignment(
    { all: [sink], voices: [null, null, null, null] },
    clock.time,
  )
  const patch = createDefaultPatch()
  patch.steps[0].notes = [60]
  let reply: (() => void) | undefined
  let fail: (message: string) => void = () => {}
  const player = new SequencerPlayer(patch, router, {
    now: clock.now,
    ticker,
    roundPreviewer: previewer.create,
    playbackWorker: (patch, seed, failed) => {
      fail = failed
      const runner = new PlaybackRunner()
      runner.command({ kind: "init", patch, seed })
      return {
        command: (command) => runner.command(command),
        render: (window, received) => {
          const batch: PlaybackBatch = runner.window(window)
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
  return {
    clock,
    ticker,
    sink,
    player,
    previewer,
    flush: () => {
      const next = reply
      reply = undefined
      next?.()
    },
    fail: (message: string) => fail(message),
  }
}

describe("delayed playback batches", () => {
  it("pauses at the dispatched horizon when the first worker batch is overdue", () => {
    const { player, sink, clock, flush } = setup()
    player.play()
    clock.time = 1500
    player.pause()
    flush()
    clock.time = 1800
    player.play()
    flush()
    expect(sink.ofType(0x90)[0].time).toBe(1900)
    expect(player.stats.report().late).toBe(0)
    player.dispose()
  })
  it("keeps a round delivered while paused aligned with its resumed notes", () => {
    const { player, sink, clock, ticker, previewer, flush } = setup()
    player.play()
    player.pause()
    clock.time = 1300
    flush()
    for (const job of previewer.takeAll()) previewer.finish(job)
    clock.time = 1400
    player.play()
    flush()
    expect(sink.ofType(0x90)[0].time).toBe(1500)
    clock.time = 1500
    ticker.tick()
    flush()
    expect(player.roundNotes?.step).toBe(0)
    player.dispose()
  })
  for (const transport of ["stop", "pause", "panic"] as const)
    it(`releases voice-only notes explicitly on ${transport} without reading the worker engine`, () => {
      const clock = new FakeClock()
      clock.time = 1000
      const voice = new FakeSink()
      const router = new OutputRouter()
      router.setAssignment(
        { all: [], voices: [voice, null, null, null] },
        clock.time,
      )
      const patch = createDefaultPatch()
      patch.steps[0].notes = [60]
      const player = new SequencerPlayer(patch, router, {
        now: clock.now,
        ticker: new ManualTicker(),
      })
      player.play()
      clock.time += 75
      player[transport]()
      expect(
        voice
          .ofType(0x80)
          .some(
            (message) => message.data[1] === 60 && message.time === clock.time,
          ),
      ).toBe(true)
      player.dispose()
    })
  it("keeps an in-flight continuation through pause and sends it only after resume", () => {
    const { player, sink, clock, flush } = setup()
    player.play()
    player.pause()
    flush()
    expect(sink.ofType(0x90)).toHaveLength(0)
    clock.time += 300
    player.play()
    flush()
    expect(sink.ofType(0x90)).toHaveLength(1)
    expect(sink.ofType(0x90)[0].time).toBeGreaterThanOrEqual(clock.time)
    player.dispose()
  })
  it("shifts a late first batch instead of bursting overdue notes", () => {
    const { player, sink, clock, flush } = setup()
    player.play()
    clock.time += 500
    flush()
    expect(sink.ofType(0x90)[0].time).toBe(1550)
    expect(player.stats.report().late).toBe(0)
    player.dispose()
  })
  it("silences a failed run and allows only explicit Play to create a new worker", () => {
    const { player, sink, flush, fail } = setup()
    player.play()
    flush()
    fail("worker failed")
    expect(player.isPlaying).toBe(false)
    expect(player.workerError).toBe("worker failed")
    const notes = sink.ofType(0x90).length
    player.tick()
    expect(sink.ofType(0x90)).toHaveLength(notes)
    player.play()
    flush()
    expect(player.workerError).toBeNull()
    expect(sink.ofType(0x90)).toHaveLength(notes + 1)
    player.dispose()
  })
})
