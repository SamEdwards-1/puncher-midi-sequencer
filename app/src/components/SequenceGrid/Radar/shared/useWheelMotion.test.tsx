import { act, cleanup, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { useWheelMotion } from "./useWheelMotion"

const a = [60],
  b = [64],
  c = [67],
  d = [72]
const initial: Parameters<typeof useWheelMotion>[0] = {
  identities: [a, b, c, d],
  start: 0,
  radii: [10, 20],
  projection: 30,
  metric: "a",
  direct: false,
  reduced: false,
}
let now = 0
let frames = new Map<number, FrameRequestCallback>()
let sequence = 0
function advance(ms: number) {
  act(() => {
    now += ms
    const pending = [...frames.values()]
    frames.clear()
    for (const frame of pending) frame(now)
  })
}
beforeEach(() => {
  now = 0
  frames = new Map()
  vi.spyOn(performance, "now").mockImplementation(() => now)
  vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) => {
    frames.set(++sequence, frame)
    return sequence
  })
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id))
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe("useWheelMotion", () => {
  it("keeps incoming labels clear of a survivor moving through the same slot", () => {
    const identities = Array.from({ length: 16 }, (_, i) => [i])
    const { result, rerender } = renderHook(useWheelMotion, {
      initialProps: {
        ...initial,
        identities,
        start: 4,
        radii: identities.slice(4).map(() => 100),
      },
    })
    rerender({
      ...initial,
      identities,
      start: 0,
      radii: identities.map(() => 100),
    })
    advance(46)
    // Step 05 is crossing the new position of 03 on its way from noon.
    expect(result.current.slots[2].opacity).toBeLessThan(0.1)
    advance(180)
    expect(result.current.slots.every((s) => s.opacity === 1)).toBe(true)
  })
  it("returns the target count and order during render before layout effects", () => {
    const renders: number[] = []
    const { rerender } = renderHook(
      (props: typeof initial) => {
        const view = useWheelMotion(props)
        renders.push(view.slots.length)
        return view
      },
      { initialProps: initial },
    )
    renders.length = 0
    rerender({ ...initial, radii: [10, 20, 30] })
    expect(renders[0]).toBe(3)
  })
  it("snaps projection to the new destination on disjoint page changes", () => {
    const { result, rerender } = renderHook(useWheelMotion, {
      initialProps: initial,
    })
    rerender({ ...initial, start: 2, projection: 80 })
    expect(result.current.projection).toBe(80)
  })
  it("does not prolong departing silhouettes when scores keep updating", () => {
    const { result, rerender } = renderHook(useWheelMotion, {
      initialProps: initial,
    })
    rerender({ ...initial, start: 2 })
    advance(100)
    rerender({ ...initial, start: 2, radii: [50, 60] })
    advance(60)
    expect(result.current.exits).toHaveLength(0)
  })
  it("retains surviving keys through insertion and interrupts from displayed geometry", () => {
    const { result, rerender } = renderHook(useWheelMotion, {
      initialProps: initial,
    })
    const keys = result.current.slots.map((s) => s.key)
    rerender({ ...initial, identities: [a, d, b, c], radii: [10, 40, 20] })
    expect(result.current.slots[2].key).toBe(keys[1])
    expect(result.current.slots[1].scale).toBe(0.78)
    advance(80)
    const visible = result.current.slots[2].turn
    rerender({ ...initial, identities: [a, d, b, c], radii: [10, 40, 20, 30] })
    expect(result.current.slots[2].turn).toBe(visible)
    advance(220)
    expect(result.current.slots[2].turn).toBeCloseTo(0.5)
    expect(frames.size).toBe(0)
  })
  it("slides disjoint pages together without changing tilt and removes obsolete exits", () => {
    const { result, rerender } = renderHook(useWheelMotion, {
      initialProps: initial,
    })
    rerender({ ...initial, start: 2 })
    expect(result.current.slots[0].offset).toBe(22)
    expect(result.current.exits).toHaveLength(2)
    advance(80)
    expect(result.current.slots[0].tilt).toBe(-90)
    expect(result.current.exits[0].offset).toBeLessThan(0)
    rerender(initial)
    expect(
      result.current.exits.every(
        (s) => !result.current.slots.some((t) => t.key === s.key),
      ),
    ).toBe(true)
    advance(220)
    expect(result.current.exits).toHaveLength(0)
  })
  it("does not restart on fresh arrays and snaps gaps, metric changes and direct manipulation", () => {
    const { result, rerender } = renderHook(useWheelMotion, {
      initialProps: initial,
    })
    rerender({ ...initial, radii: [30, 40], projection: 50 })
    advance(80)
    expect(result.current.slots[0].radius).toBeGreaterThan(10)
    rerender({
      ...initial,
      identities: [...initial.identities],
      radii: [30, 40],
      projection: 50,
    })
    advance(80)
    expect(result.current.slots[0].radius).toBe(30)
    expect(result.current.projection).toBe(50)
    rerender({ ...initial, radii: [null, 80], projection: null, metric: "b" })
    expect(result.current.slots.map((s) => s.radius)).toEqual([null, 80])
    expect(result.current.projection).toBeNull()
    rerender({ ...initial, direct: true, radii: [80, 90, 100] })
    expect(result.current.slots[1].turn).toBeCloseTo(1 / 3)
    expect(result.current.exits).toHaveLength(0)
    expect(frames.size).toBe(0)
  })
  it("keeps repeated note references distinct and cancels frames on reduced motion and unmount", () => {
    const props = { ...initial, identities: [a, a, b, c] }
    const { result, rerender, unmount } = renderHook(useWheelMotion, {
      initialProps: props,
    })
    expect(new Set(result.current.slots.map((s) => s.key)).size).toBe(2)
    rerender({ ...props, radii: [20, 30, 40] })
    expect(frames.size).toBe(1)
    rerender({ ...props, radii: [20, 30, 40], reduced: true })
    expect(frames.size).toBe(0)
    expect(result.current.slots[1].tilt).toBe(30)
    unmount()
    expect(frames.size).toBe(0)
  })
})
