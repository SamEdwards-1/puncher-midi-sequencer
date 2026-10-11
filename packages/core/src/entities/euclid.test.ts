import { describe, expect, it } from "vitest"
import { euclidean } from "./euclid"

const notate = (dots: boolean[]) => dots.map((on) => (on ? "x" : ".")).join("")

describe("euclidean", () => {
  it("spreads hits as Bjorklund does", () => {
    expect(notate(euclidean(3, 8))).toBe("x..x..x.")
    expect(notate(euclidean(5, 8))).toBe("x.xx.xx.")
    expect(notate(euclidean(5, 16))).toBe("x..x..x..x..x...")
    expect(notate(euclidean(7, 16))).toBe("x..x.x.x..x.x.x.")
  })

  it("rotates the start later, wrapping", () => {
    expect(notate(euclidean(3, 8, 1))).toBe("..x..x.x")
    expect(notate(euclidean(3, 8, 8))).toBe("x..x..x.")
    expect(notate(euclidean(3, 8, -1))).toBe(".x..x..x")
  })

  it("clamps hits and handles the edges", () => {
    expect(notate(euclidean(0, 4))).toBe("....")
    expect(notate(euclidean(9, 4))).toBe("xxxx")
    expect(euclidean(2, 0)).toEqual([])
  })
})
