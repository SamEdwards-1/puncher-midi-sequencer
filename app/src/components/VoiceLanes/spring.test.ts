import { describe, expect, it } from "vitest"
import { settleTime, springAt, springTiming } from "./spring"

const peak = (spring: Parameters<typeof springAt>[0]) => {
  let highest = 0
  for (let t = 0; t < spring.duration * 4; t += 1 / 480) {
    highest = Math.max(highest, springAt(spring, t).value)
  }
  return highest
}

describe("a spring", () => {
  it("sets off from 0 at the speed it is given, and comes to rest at 1", () => {
    const spring = { duration: 0.5, bounce: 0.3 }
    expect(springAt(spring, 0).value).toBeCloseTo(0, 6)
    expect(springAt(spring, 0, 3).velocity).toBeCloseTo(3, 6)
    expect(springAt(spring, 5).value).toBeCloseTo(1, 4)
    expect(springAt({ duration: 0.5, bounce: 0 }, 5).value).toBeCloseTo(1, 4)
  })

  it("never passes its mark without a bounce, and passes it further the more it has", () => {
    expect(peak({ duration: 0.4, bounce: 0 })).toBeLessThanOrEqual(1)
    // a damping ratio of 0.7 overshoots by e^(−0.7π / √(1 − 0.7²)), 4.6%
    expect(peak({ duration: 0.4, bounce: 0.3 })).toBeCloseTo(1.046, 2)
    expect(peak({ duration: 0.4, bounce: 0.5 })).toBeGreaterThan(
      peak({ duration: 0.4, bounce: 0.3 }),
    )
  })

  it("takes longer to settle the longer and bouncier it is", () => {
    const quick = settleTime({ duration: 0.3, bounce: 0 })
    expect(quick).toBeGreaterThan(0.2)
    expect(quick).toBeLessThan(0.6)
    expect(settleTime({ duration: 0.6, bounce: 0 })).toBeGreaterThan(quick)
    expect(settleTime({ duration: 0.3, bounce: 0.5 })).toBeGreaterThan(quick)
  })

  it("gives an animation as long as it takes to settle", () => {
    const spring = { duration: 0.45, bounce: 0.2 }
    expect(springTiming(spring).duration).toBe(
      Math.round(settleTime(spring) * 1000),
    )
  })
})
