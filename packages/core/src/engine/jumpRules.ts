import { JumpJSON, JumpRule } from "../entities/types"

import { evalProbability } from "./patternConditions"
import { Rng } from "./rng"

// visitCount is how many times this step's jump has already been evaluated.
export const evalJumpRule = (rule: JumpRule, visitCount: number): boolean => {
  switch (rule.kind) {
    case "always":
      return true
    // nx: succeed n times, then fail once
    case "times":
      return visitCount % (rule.n + 1) < rule.n
    // n:n: succeed on the nth of every n visits
    case "every":
      return visitCount % rule.n === rule.n - 1
  }
}

// Roll before testing the rule, including on visits the rule rejects.
export const jumpPasses = (jump: JumpJSON, visitCount: number, rng: Rng) =>
  evalProbability(jump.probability, rng) && evalJumpRule(jump.rule, visitCount)
