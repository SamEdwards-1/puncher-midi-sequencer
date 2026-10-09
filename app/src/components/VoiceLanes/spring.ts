/**
 * A spring, named as a designer would name one: roughly how long it takes to
 * get there, and how much it bounces when it does. Under it is a mass of 1
 * on a spring of stiffness (2π / duration)², damped to a ratio of
 * 1 − bounce: a bounce of 0 is critically damped, arriving as fast as it can
 * without passing its mark, and the nearer 1, the more it rings.
 */
export interface Spring {
  /** in seconds: one period of the spring left to swing undamped */
  duration: number
  /** 0 … 1 */
  bounce: number
}

/**
 * Where a spring is, and how fast it is going, `t` seconds into a move from
 * 0 to 1 that it set off on at `velocity` — in moves a second, so 2 is
 * heading for 1 fast enough to have got there in half a second.
 */
export const springAt = (
  { duration, bounce }: Spring,
  t: number,
  velocity = 0,
): { value: number; velocity: number } => {
  const omega = (2 * Math.PI) / duration
  const zeta = 1 - Math.min(Math.max(bounce, 0), 0.95)
  // how far it is from 1, y, and how fast that changes, from y(0) = 1 and
  // y'(0) = −velocity
  if (zeta >= 1) {
    const b = omega - velocity
    const decay = Math.exp(-omega * t)
    const y = decay * (1 + b * t)
    const dy = decay * (b - omega * (1 + b * t))
    return { value: 1 - y, velocity: -dy }
  }
  const damped = omega * Math.sqrt(1 - zeta * zeta)
  const b = (zeta * omega - velocity) / damped
  const decay = Math.exp(-zeta * omega * t)
  const cos = Math.cos(damped * t)
  const sin = Math.sin(damped * t)
  const y = decay * (cos + b * sin)
  const dy =
    decay * (-zeta * omega * (cos + b * sin) + damped * (b * cos - sin))
  return { value: 1 - y, velocity: -dy }
}

// Close enough to rest: within a thousandth of the move, barely moving. A
// move of 200 px is then a fifth of a pixel short at most.
const REST = 0.001
const STEP = 1 / 240

/** How many seconds the spring takes to come to rest, from `velocity`. */
export const settleTime = (spring: Spring, velocity = 0): number => {
  let last = 0
  for (let t = 0; t <= spring.duration * 8; t += STEP) {
    const at = springAt(spring, t, velocity)
    if (Math.abs(1 - at.value) > REST || Math.abs(at.velocity) > REST * 10) {
      last = t
    }
  }
  return last + STEP
}

/** A spring as an animation's duration, in milliseconds, and its easing. */
export interface SpringTiming {
  duration: number
  easing: string
}

const supportsLinear = () =>
  typeof CSS !== "undefined" &&
  typeof CSS.supports === "function" &&
  CSS.supports("transition-timing-function", "linear(0, 1)")

const timings = new Map<string, SpringTiming>()

/**
 * The spring as an animation's timing: the whole of its swing, overshoot
 * and all, drawn as a `linear()` easing sampled sixty times a second, and
 * as long as it takes to settle. Where `linear()` isn't to be had, a curve
 * near enough, overshooting a little where the spring bounces.
 */
export const springTiming = (spring: Spring, velocity = 0): SpringTiming => {
  const key = `${spring.duration}:${spring.bounce}:${velocity.toFixed(2)}`
  const known = timings.get(key)
  if (known !== undefined) {
    return known
  }
  const settle = settleTime(spring, velocity)
  let easing: string
  if (supportsLinear()) {
    const samples = Math.min(Math.max(Math.round(settle * 60), 12), 96)
    const points: string[] = []
    for (let index = 0; index < samples; index++) {
      const { value } = springAt(spring, (settle * index) / samples, velocity)
      points.push(String(Math.round(value * 10000) / 10000))
    }
    easing = `linear(${[...points, "1"].join(", ")})`
  } else {
    easing =
      spring.bounce > 0.1
        ? "cubic-bezier(0.34, 1.36, 0.64, 1)"
        : "cubic-bezier(0.2, 0, 0, 1)"
  }
  const timing = { duration: Math.round(settle * 1000), easing }
  timings.set(key, timing)
  return timing
}
