import { afterEach, describe, expect, it, vi } from "vitest"
import { MIDITransport } from "./MIDITransport"
import type { SequencerPlayer } from "./SequencerPlayer"

describe("MIDITransport", () => {
  afterEach(() => vi.useRealTimers())
  const setup = () => {
    vi.useFakeTimers()
    let now = 1000
    const player = {
      isPlaying: false,
      isPaused: false,
      startSynced: vi.fn(),
      syncClock: vi.fn(),
      pause: vi.fn(),
      play: vi.fn(),
      stop: vi.fn(),
      setExternalSync: vi.fn(),
    }
    const tempo = vi.fn()
    const transport = new MIDITransport(
      player as unknown as SequencerPlayer,
      tempo,
      () => now,
    )
    transport.configure({
      followTempo: true,
      followTransport: true,
      input: null,
      offsetMs: 0,
    })
    const tick = (source = "A") => {
      now += 60000 / (120 * 24)
      transport.receive({ type: "clock" }, source)
    }
    return { player, tempo, transport, tick }
  }

  it("waits for clock after Start and excludes a second clock source", () => {
    const { player, transport, tick, tempo } = setup()
    transport.receive({ type: "start" }, "A")
    expect(player.startSynced).not.toHaveBeenCalled()
    tick("B")
    expect(player.startSynced).not.toHaveBeenCalled()
    tick()
    expect(player.startSynced).toHaveBeenCalledWith(0, expect.any(Number), 0)
    for (let i = 0; i < 24; i++) tick()
    expect(tempo).toHaveBeenLastCalledWith(120)
    expect(transport.status).toBe("locked")
    transport.dispose()
  })

  it("preserves song position across Stop and Continue instead of restarting", () => {
    const { player, transport, tick } = setup()
    transport.receive({ type: "position", position: 257 }, "A")
    transport.receive({ type: "continue" }, "A")
    tick()
    expect(player.startSynced).toHaveBeenLastCalledWith(
      64.25,
      expect.any(Number),
      0,
    )
    tick()
    transport.receive({ type: "stop" }, "A")
    expect(player.pause).toHaveBeenCalled()
    const calls = player.syncClock.mock.calls.length
    tick()
    expect(player.syncClock).toHaveBeenCalledTimes(calls)
    transport.receive({ type: "continue" }, "A")
    tick()
    expect(player.startSynced).toHaveBeenLastCalledWith(
      64.25 + 2 / 24,
      expect.any(Number),
      0,
    )
    transport.dispose()
  })

  it("pauses on clock loss and requires a fresh transport command to recover", () => {
    const { player, transport, tick } = setup()
    transport.receive({ type: "start" }, "A")
    tick()
    vi.advanceTimersByTime(600)
    expect(transport.status).toBe("lost")
    expect(player.pause).toHaveBeenCalled()
    const calls = player.startSynced.mock.calls.length
    tick()
    expect(player.startSynced).toHaveBeenCalledTimes(calls)
    transport.dispose()
    expect(vi.getTimerCount()).toBe(0)
  })

  it("ignores transport in tempo-only mode and honors an explicit input", () => {
    const { player, transport, tick, tempo } = setup()
    transport.configure({
      followTempo: true,
      followTransport: false,
      input: "B",
      offsetMs: 0,
    })
    transport.receive({ type: "start" }, "B")
    for (let i = 0; i < 25; i++) tick("A")
    expect(tempo).not.toHaveBeenCalled()
    for (let i = 0; i < 25; i++) tick("B")
    expect(tempo).toHaveBeenLastCalledWith(120)
    expect(player.startSynced).not.toHaveBeenCalled()
    transport.dispose()
  })

  it("accepts Continue after a local emergency stop without waiting for remote Stop", () => {
    const { player, transport, tick } = setup()
    transport.receive({ type: "start" }, "A")
    tick()
    transport.halt()
    transport.receive({ type: "continue" }, "A")
    tick()
    expect(player.startSynced).toHaveBeenCalledTimes(2)
    transport.dispose()
  })

  it("adjusts sync offset during playback without resetting the input lock or pausing", () => {
    const { player, transport, tick } = setup()
    transport.receive({ type: "start" }, "A")
    tick()
    transport.configure({
      followTempo: true,
      followTransport: true,
      input: null,
      offsetMs: 15,
    })
    tick()
    expect(player.pause).not.toHaveBeenCalled()
    expect(transport.source).toBe("A")
    expect(player.syncClock).toHaveBeenLastCalledWith(
      1 / 24,
      expect.any(Number),
      null,
      15,
    )
    transport.dispose()
  })
})
