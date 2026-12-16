import { createDefaultPatch, paceBeats, stepPace } from "@midiseq/core"
import { describe, expect, it } from "vitest"
import {
  clockPosition,
  formatClockPosition,
} from "../components/TransportPanel/clockPosition"
import { BridgePlayer } from "./BridgePlayer"
import { FakeNativeBridge } from "./fakeNativeBridge"
import { HostPosition, type HostSnapshot } from "./hostPosition"
import { connect } from "./nativeBridge"

const snapshot = (over: Partial<HostSnapshot> = {}): HostSnapshot => ({
  beat: 0,
  age: 0,
  playing: true,
  tempo: 120,
  epoch: 1,
  cycle: null,
  ...over,
})

// 120 BPM: 2 beats a second, 0.002 a millisecond
describe("the clock's bars.beats.sixteenths", () => {
  it.each([
    [0, "1.1.1"],
    [0.24, "1.1.1"],
    [0.25, "1.1.2"],
    [3.75, "1.4.4"],
    [4, "2.1.1"],
    // the Live 11 capture of #458: its 25.3.1 is projectTimeMusic 98
    [98, "25.3.1"],
    [97.99999999999, "25.3.1"],
    [97.75, "25.2.4"],
    // a count-in before the song holds at the start
    [-1.5, "1.1.1"],
  ])("reads %d quarter notes as %s", (beat, text) => {
    expect(formatClockPosition(clockPosition(beat))).toBe(text)
  })

  it("takes the beats in a bar, which is where a time signature goes in (#457)", () => {
    expect(formatClockPosition(clockPosition(7, 3))).toBe("3.2.1")
  })
})

describe("the host position drawn between native's snapshots", () => {
  it("moves with the tempo between snapshots instead of waiting for the next", () => {
    const position = new HostPosition()
    position.update(snapshot({ beat: 10 }), 1000)
    expect(position.beat(1000)).toBe(10)
    expect(position.beat(1250)).toBeCloseTo(10.5, 6)
  })

  it("stops extrapolating when idle snapshots keep reporting the same stale audio block", () => {
    const position = new HostPosition()
    position.update(snapshot({ beat: 10 }), 1000)
    expect(position.beat(2000)).toBe(12)
    position.update(snapshot({ beat: 10, age: 5000 }), 6000)
    expect(position.beat(6100)).toBe(12)
  })

  it("counts from when native read the beat, not from when the snapshot arrived", () => {
    const position = new HostPosition()
    position.update(snapshot({ beat: 10, age: 100 }), 1000)
    expect(position.beat(1000)).toBeCloseTo(10.2, 6)
  })

  it("snaps to a seek and holds a snapshot that lands a hair behind", () => {
    const position = new HostPosition()
    position.update(snapshot({ beat: 10 }), 1000)
    position.beat(1100)
    // the next snapshot reads 0.01 beat behind where the position had got to
    position.update(snapshot({ beat: 10.19 }), 1100)
    expect(position.beat(1100)).toBeCloseTo(10.2, 6)
    // a seek is a new epoch: shown where the host went, however far back
    position.update(snapshot({ beat: 2, epoch: 2 }), 1200)
    expect(position.beat(1200)).toBe(2)
  })

  it("wraps at the host's loop end and carries on from its start", () => {
    const position = new HostPosition()
    const cycle = { start: 4, end: 8 }
    position.update(snapshot({ beat: 7.9, cycle }), 1000)
    // 0.1 beat to the end, then 0.2 into the loop
    expect(position.beat(1150)).toBeCloseTo(4.2, 6)
    position.update(snapshot({ beat: 4.21, cycle, epoch: 2 }), 1150)
    expect(position.beat(1150)).toBeCloseTo(4.21, 6)
  })

  it("holds still while the host is stopped and stops running on when native goes quiet", () => {
    const position = new HostPosition()
    position.update(snapshot({ beat: 10 }), 1000)
    expect(position.beat(1000 + 60_000)).toBeCloseTo(12, 6)
    position.update(snapshot({ beat: 12, playing: false, epoch: 2 }), 2000)
    expect(position.beat(9000)).toBe(12)
  })

  it("keeps the last tempo when a snapshot reports none", () => {
    const position = new HostPosition()
    position.update(snapshot({ beat: 0, tempo: 60 }), 1000)
    position.update(snapshot({ beat: 1, tempo: 0 }), 2000)
    expect(position.beat(3000)).toBeCloseTo(2, 6)
  })
})

describe("the plug-in player's host clock and playhead (#458)", () => {
  const setup = async () => {
    const patch = createDefaultPatch()
    const bridge = new FakeNativeBridge({ patch, deliver: (run) => run() })
    const result = await connect(bridge)
    if (!result.ok) throw new Error("no handshake")
    let now = 5000
    const player = new BridgePlayer(result.connection, () => now)
    player.setPatch(patch)
    const lengthBeats = paceBeats(stepPace(patch, 0))
    return {
      player,
      bridge,
      patch,
      lengthBeats,
      advance: (ms: number) => {
        now += ms
      },
      report: (over: Record<string, unknown>) =>
        bridge.push({
          type: "transport",
          epoch: 1,
          playing: true,
          paused: false,
          step: 0,
          beat: 0,
          tempo: 120,
          ...over,
        } as never),
    }
  }

  it("reads the host's beat and keeps moving until the next snapshot", async () => {
    const { player, report, advance } = await setup()
    report({ beat: 98, age: 0 })
    expect(formatClockPosition(clockPosition(player.transportBeat()))).toBe(
      "25.3.1",
    )
    advance(250)
    expect(formatClockPosition(clockPosition(player.transportBeat()))).toBe(
      "25.3.3",
    )
  })

  it("follows the host through a seek and a loop wrap without a stale beat", async () => {
    const { player, report, advance } = await setup()
    const cycle = { start: 0, end: 4 }
    report({ beat: 3.9, cycle })
    advance(100)
    expect(player.transportBeat()).toBeCloseTo(0.1, 6)
    report({ beat: 0.12, cycle, epoch: 2 })
    expect(player.transportBeat()).toBeCloseTo(0.12, 6)
    report({ beat: 50, epoch: 3 })
    expect(player.transportBeat()).toBe(50)
  })

  it("puts the step's playhead where the host is in it, and ends the arc at 1 unless Hold repeats it", async () => {
    const { player, report, advance, lengthBeats } = await setup()
    report({ beat: 8, step: 0, stepBeat: 8 })
    advance(0.5 * lengthBeats * 500)
    expect(player.playhead(0)).toBeCloseTo(0.5, 3)
    expect(player.playhead(1)).toBeNull()
    advance(lengthBeats * 500)
    expect(player.playhead(0)).toBe(1)
    player.setAction("hold", true)
    expect(player.playhead(0)).toBeCloseTo(0.5, 3)
  })

  it("has no playhead while the host is stopped", async () => {
    const { player, report } = await setup()
    report({ beat: 8, step: 0, stepBeat: 8, playing: false })
    expect(player.playhead(0)).toBeNull()
  })

  it("times a bar-paced step's playhead in the host's bars, not the patch's (#457)", async () => {
    const { player, report, advance, patch } = await setup()
    player.setPatch({ ...patch, pace: "1bar" })
    const meter = { numerator: 3, denominator: 4, anchor: 8, bar: 3 }
    report({ beat: 8, step: 0, stepBeat: 8, meter })
    expect(player.hostMeter).toEqual(meter)
    // a bar of 3/4 is 3 beats, 1500 ms at 120 BPM: half of it is 750
    advance(750)
    expect(player.playhead(0)).toBeCloseTo(0.5, 3)
    report({ beat: 8, step: 0, stepBeat: 8, meter: null })
    expect(player.hostMeter).toBeNull()
  })
})
