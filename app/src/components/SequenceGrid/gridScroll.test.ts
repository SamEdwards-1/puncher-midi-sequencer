import { describe, expect, it } from "vitest"
import { actionsUnder, gridBottomAfter, gridPlacement } from "./gridScroll"

// smallest 100, full 300; the grid gives way after 200px of scroll
const place = (scrollTop: number) => gridPlacement(scrollTop, 200, 100, 300)

describe("grid scroll geometry", () => {
  it("scrolls the extended Chords rail away with the last row of actions", () => {
    expect(gridPlacement(330, 200, 100, 300, 52).lift).toBe(130)
    expect(gridPlacement(500, 200, 100, 300, 52).lift).toBe(152)
  })
  it("never shrinks the grid below its smallest or lifts it further", () => {
    expect(place(-20)).toEqual({ scroll: 0, lift: 0, height: 300 })
    expect(place(150)).toEqual({ scroll: 150, lift: 0, height: 150 })
    expect(place(250.4)).toEqual({ scroll: 250.4, lift: 50, height: 100 })
    expect(place(900)).toEqual({ scroll: 900, lift: 100, height: 100 })
  })

  it("judges the actions against the grid as newly placed, not its stale bounds", () => {
    // read at scroll 50: the frame's top at 40, so its bottom at 40 + 250
    const prev = place(50)
    const next = place(120)
    const bottom = gridBottomAfter(290, prev, next)
    // the write shrinks it by 70px
    expect(bottom).toBe(220)
    // actions centred at 250: under the stale bottom, clear of the new one
    const actions = { top: 230, height: 40 }
    expect(actionsUnder(actions, 290, 0)).toBe(true)
    expect(actionsUnder(actions, bottom, 0)).toBe(false)
  })

  it("moves the grid's bottom up with its lift once it is at its smallest", () => {
    expect(gridBottomAfter(140, place(210), place(260))).toBe(90)
  })
})
