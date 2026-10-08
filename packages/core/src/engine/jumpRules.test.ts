import { describe, expect, it } from "vitest"
import { JumpRule } from "../entities/types"
import { evalJumpRule } from "./jumpRules"

const run = (rule: JumpRule, visits: number) =>
  Array.from({ length: visits }, (_, i) => evalJumpRule(rule, i))

describe("evalJumpRule", () => {
  it("always succeeds", () => {
    expect(run({ kind: "always" }, 3)).toEqual([true, true, true])
  })

  it("nx succeeds n times then fails once", () => {
    expect(run({ kind: "times", n: 3 }, 8)).toEqual([
      true,
      true,
      true,
      false,
      true,
      true,
      true,
      false,
    ])
    expect(run({ kind: "times", n: 1 }, 4)).toEqual([true, false, true, false])
  })

  it("n:n succeeds on the nth of every n visits", () => {
    expect(run({ kind: "every", n: 3 }, 6)).toEqual([
      false,
      false,
      true,
      false,
      false,
      true,
    ])
    expect(run({ kind: "every", n: 2 }, 4)).toEqual([false, true, false, true])
  })
})
