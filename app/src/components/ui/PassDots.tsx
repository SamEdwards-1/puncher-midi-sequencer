import {
  evalCondition,
  evalJumpRule,
  JumpRule,
  PatternCondition,
} from "@midiseq/core"
import { FC } from "react"
import { cn } from "./cn"

// Enough passes to show a whole cycle of the longest rules, 8:8 and 7x.
const PASSES = 8

/**
 * Which of the first passes a dot's condition plays on, or null for one that
 * hangs on the dot before it rather than on the pass.
 */
export const conditionPasses = (
  condition: PatternCondition,
): boolean[] | null =>
  condition === "last" || condition === "notLast"
    ? null
    : Array.from({ length: PASSES }, (_, pass) =>
        evalCondition(condition, pass, null),
      )

/** Which of the first visits a jump's rule lets it through on. */
export const jumpRulePasses = (rule: JumpRule): boolean[] =>
  Array.from({ length: PASSES }, (_, visit) => evalJumpRule(rule, visit))

/** A rule's cycle as text, for a tooltip: "○ ● ○ ● ○ ● ○ ●". */
export const passesText = (passes: readonly boolean[]) =>
  passes.map((on) => (on ? "●" : "○")).join(" ")

/**
 * A rhythm's dots at a glance, drawn as PassDots draws passes: a filled dot
 * for each on, a hollow one for each off, a larger one for an accent, a
 * dashed one for a ghost note, and a short bar for a dot held on from the
 * one before. `dots` is RhythmNotation: x X o . ~.
 */
export const RhythmDots: FC<{ dots: string }> = ({ dots }) => (
  <span aria-hidden="true" className="flex items-center gap-[3px]">
    {[...dots].map((char, index) => (
      <span
        // biome-ignore lint/suspicious/noArrayIndexKey: the dots are fixed, in order
        key={index}
        data-rhythm-dot={char}
        className={cn(
          char === "~"
            ? "h-[2px] w-[6px] rounded-full bg-current opacity-80"
            : "rounded-full border border-current",
          char === "X" ? "size-[8px]" : char !== "~" && "size-[6px]",
          (char === "x" || char === "X") && "bg-current",
          char === "o" && "border-dashed",
          char === "." && "opacity-60",
        )}
      />
    ))}
  </span>
)

/**
 * A rule's cycle at a glance, as the docs draw it: a filled dot for each pass
 * it plays on, a hollow one for each it sits out.
 */
export const PassDots: FC<{ passes: readonly boolean[] }> = ({ passes }) => (
  <span aria-hidden="true" className="flex items-center gap-[3px]">
    {passes.map((on, index) => (
      <span
        // biome-ignore lint/suspicious/noArrayIndexKey: the passes are fixed, in order
        key={index}
        data-plays={on}
        className={cn(
          "size-[6px] rounded-full border border-current",
          on ? "bg-current" : "opacity-60",
        )}
      />
    ))}
  </span>
)
