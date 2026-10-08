import { JumpRule } from "../entities/types"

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
