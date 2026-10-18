import {
  createDefaultJump,
  JumpJSON,
  JumpRule,
  Probability,
} from "@midiseq/core"
import { FC } from "react"
import { usePatchEditor } from "../../actions/patch"
import { usePatchSelector } from "../../hooks/usePatch"
import { useGridMode, useSelectedStep } from "../../hooks/useSequencerView"
import {
  LocalizationKey,
  Localized,
  useLocalization,
} from "../../localize/useLocalization"
import { IconButton } from "../ui/Button"
import { ComboBox } from "../ui/ComboBox"
import { cn } from "../ui/cn"
import { CloseIcon, CrosshairsGpsIcon } from "../ui/mdi"
import { BLEED_RIGHT, GUTTER_RIGHT } from "../ui/Panel"
import { jumpRulePasses, PassDots } from "../ui/PassDots"
import { Select } from "../ui/Select"

const VALUE = "font-mono text-fg"

// The rules a jump can follow, in the order a dot's conditions are listed:
// words to translate, or notation that reads the same in every language.
const RULES: ({ rule: JumpRule } & (
  | { key: LocalizationKey }
  | { label: string }
))[] = [
  { rule: { kind: "always" }, key: "sequencer-jump-always" },
  ...([2, 3, 4, 5, 6, 7, 8] as const).map((n) => ({
    rule: { kind: "every", n } as const,
    label: `${n}:${n}`,
  })),
  ...([1, 2, 3, 4, 5, 6, 7] as const).map((n) => ({
    rule: { kind: "times", n } as const,
    label: `${n}x`,
  })),
]

const PROBABILITIES: Probability[] = [100, 90, 75, 67, 50, 33, 25, 10]

const ruleValue = (rule: JumpRule): string => {
  switch (rule.kind) {
    case "times":
      return `times:${rule.n}`
    case "every":
      return `every:${rule.n}`
    default:
      return rule.kind
  }
}

const parseRule = (value: string): JumpRule => {
  const [kind, amount] = value.split(":")
  switch (kind) {
    case "times":
      return { kind: "times", n: Number(amount) as 1 }
    case "every":
      return { kind: "every", n: Number(amount) as 2 }
    default:
      return { kind: "always" }
  }
}

// A jump that does anything: somewhere to go, a rule other than always, or a
// step to carry on to.
export const hasJump = (jump: JumpJSON) =>
  jump.dest !== null ||
  jump.normal !== null ||
  jump.rule.kind !== "always" ||
  jump.probability !== 100

/**
 * The step's own jump, on one row, so it sits in the step editor: the step it
 * leaves from is the one the editor is on. Its X takes the whole jump away.
 */
export const JumpPatcher: FC<{
  onRemove: () => void
  // in the step editor's row of actions, rather than a band of its own
  // under them
  inline?: boolean
}> = ({ onRemove, inline = false }) => {
  const [selected] = useSelectedStep()
  const jump = usePatchSelector(
    (patch) => patch.steps[selected].jump,
    [selected],
  )
  const [mode, setMode] = useGridMode()
  const { editJump } = usePatchEditor()
  const localized = useLocalization()

  const picking = mode === "dest" || mode === "normal"

  const target = (
    kind: "dest" | "normal",
    label: string,
    value: number | null,
    emptyLabel: string,
  ) => (
    <div className="flex items-center gap-label">
      <span>{label}</span>
      <span className={VALUE}>{value === null ? emptyLabel : value + 1}</span>
      <IconButton
        aria-label={localized[`sequencer-jump-pick-${kind}`]}
        title={localized[`sequencer-jump-pick-${kind}`]}
        aria-pressed={mode === kind}
        active={mode === kind}
        onClick={() => setMode(mode === kind ? null : kind)}
      >
        <CrosshairsGpsIcon size={16} />
      </IconButton>
    </div>
  )

  const remove = () => {
    if (picking) {
      setMode(null)
    }
    editJump(selected, createDefaultJump())
    onRemove()
  }

  return (
    <div
      className={
        inline
          ? "flex min-w-0 flex-col gap-group"
          : cn(
              "-ms-panel",
              BLEED_RIGHT,
              "flex flex-col gap-group border-t border-divider ps-panel",
              GUTTER_RIGHT,
              "pt-group",
            )
      }
    >
      <div className="flex flex-wrap items-center gap-strip">
        <div className="flex items-center gap-label">
          <span>{localized["sequencer-jump-rule"]}</span>
          <ComboBox
            aria-label={localized["sequencer-jump-rule"]}
            className="w-[7.5rem]"
            value={ruleValue(jump.rule)}
            options={RULES.map((each) => {
              const passes = jumpRulePasses(each.rule)
              return {
                value: ruleValue(each.rule),
                label: "key" in each ? localized[each.key] : each.label,
                hint:
                  passes === null ? undefined : <PassDots passes={passes} />,
              }
            })}
            onChange={(value) => editJump(selected, { rule: parseRule(value) })}
          />
        </div>
        <div className="flex items-center gap-label">
          <label htmlFor="jump-probability">
            {localized["sequencer-jump-probability"]}
          </label>
          <Select
            id="jump-probability"
            value={String(jump.probability)}
            onChange={(event) =>
              editJump(selected, {
                probability: Number(event.target.value) as Probability,
              })
            }
          >
            {PROBABILITIES.map((value) => (
              <option key={value} value={value}>
                {value}%
              </option>
            ))}
          </Select>
        </div>
        {target(
          "dest",
          localized["sequencer-jump-dest"],
          jump.dest,
          localized["sequencer-jump-none"],
        )}
        {target(
          "normal",
          localized["sequencer-jump-normal"],
          jump.normal,
          localized["sequencer-jump-next"],
        )}
        <IconButton
          bare
          aria-label={localized["sequencer-jump-remove"]}
          title={localized["sequencer-jump-remove"]}
          onClick={remove}
        >
          <CloseIcon size={16} />
        </IconButton>
      </div>

      {picking && (
        <div className="text-small text-fg-secondary">
          <Localized name="sequencer-jump-hint" />
        </div>
      )}
    </div>
  )
}
