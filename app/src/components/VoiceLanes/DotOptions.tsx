import {
  Accent,
  Articulation,
  createDefaultPatternStep,
  DotSetting,
  DotTarget,
  PATTERN_CONDITIONS,
  PatternCondition,
  PatternEdit,
  PatternStepJSON,
  Probability,
  playedVelocity,
  Ratchet,
  shownAccent,
  typedVelocityToDot,
  VoiceIndex,
} from "@midiseq/core"
import type { MdiReactIconComponentType } from "mdi-react"
import ContentCopyIcon from "mdi-react/ContentCopyIcon"
import ContentPasteIcon from "mdi-react/ContentPasteIcon"
import DotsHorizontalIcon from "mdi-react/DotsHorizontalIcon"
import MenuLeftIcon from "mdi-react/MenuLeftIcon"
import MenuRightIcon from "mdi-react/MenuRightIcon"
import RestoreIcon from "mdi-react/RestoreIcon"
import { FC, Fragment, useState } from "react"
import { usePatchEditor } from "../../actions/patch"
import { voiceStyle } from "../../design-system/SequencerPrimitives"
import { useAccentAmount } from "../../hooks/useAccentAmount"
import { usePatchSelector } from "../../hooks/usePatch"
import { useCopiedDot } from "../../hooks/useSequencerView"
import { Format } from "../../localize/messages"
import {
  LocalizationKey,
  useFormat,
  useLocalization,
} from "../../localize/useLocalization"
import { conditionLabel } from "../Modulation/labels"
import { Button, ButtonGroup, IconButton } from "../ui/Button"
import { ComboBox } from "../ui/ComboBox"
import { cn } from "../ui/cn"
import { ContextMenu, MenuDivider, MenuItem, Point } from "../ui/Menu"
import { conditionPasses, PassDots } from "../ui/PassDots"
import { Stepper } from "../ui/Stepper"
import { Toggle } from "../ui/Toggle"
import {
  COMPACT,
  LABEL,
  SHEET_LABEL,
  SHEET_ROW,
  StripControl,
  StripRow,
  useFitsInline,
} from "./strip"

// digits are all a typed velocity means; the stepper clamps it to 1-127
const parseNumber = (text: string) => {
  const number = Number.parseInt(text.replace(/[^0-9]/g, ""), 10)
  return Number.isFinite(number) ? number : null
}

const ARTICULATIONS: Articulation[] = ["none", "hold", "tie"]
// softer to the left, louder to the right
const ACCENTS: Accent[] = ["-", "none", "+"]
const RATCHETS: Ratchet[] = [1, 2, 3, 4]
const PROBABILITIES: Probability[] = [100, 90, 75, 67, 50, 33, 25, 10]

// what a condition does, in a sentence
export const conditionHint = (condition: PatternCondition, format: Format) =>
  condition === "always" || condition === "last" || condition === "notLast"
    ? format(`sequencer-dot-condition-${condition}-hint`)
    : format(
        condition.endsWith("x")
          ? "sequencer-dot-condition-times-hint"
          : "sequencer-dot-condition-every-hint",
        { n: Number.parseInt(condition, 10) },
      )

/** Buttons in a bar, one of them lit: the value shown. */
const Choices = <T extends string | number>({
  label,
  value,
  options,
  onPick,
}: {
  label: string
  value: T
  options: readonly { value: T; text: string }[]
  onPick: (value: T) => void
}) => (
  <ButtonGroup aria-label={label}>
    {options.map((option) => (
      <Button
        key={option.value}
        size="sm"
        active={option.value === value}
        aria-pressed={option.value === value}
        className="justify-center"
        onClick={() => {
          if (option.value !== value) onPick(option.value)
        }}
      >
        {option.text}
      </Button>
    ))}
  </ButtonGroup>
)

interface DotEdit {
  key: PatternEdit | "copy" | "paste" | "reset"
  label: string
  disabled: boolean
  run: () => void
}

// The edits in their groups, as the strip shows them in a row: the
// clipboard, each move to the left and to the right under its name, and the
// reset. The menu sets the clipboard and the reset apart from the moves.
const EDIT_GROUPS: {
  name?: LocalizationKey
  keys: DotEdit["key"][]
}[] = [
  { keys: ["copy", "paste"] },
  { name: "sequencer-dot-shift", keys: ["shift-left", "shift-right"] },
  { name: "sequencer-dot-swap", keys: ["swap-left", "swap-right"] },
  { name: "sequencer-dot-insert", keys: ["insert-before", "insert-after"] },
  { keys: ["reset"] },
]

// each edit's glyph in the strip, a move's the way it goes
const EDIT_ICONS: Record<DotEdit["key"], MdiReactIconComponentType> = {
  copy: ContentCopyIcon,
  paste: ContentPasteIcon,
  "shift-left": MenuLeftIcon,
  "shift-right": MenuRightIcon,
  "swap-left": MenuLeftIcon,
  "swap-right": MenuRightIcon,
  "insert-before": MenuLeftIcon,
  "insert-after": MenuRightIcon,
  reset: RestoreIcon,
}

// A sheet's edits, row by row in three columns.
const SHEET_EDITS: DotEdit["key"][] = [
  "shift-left",
  "shift-right",
  "copy",
  "swap-left",
  "swap-right",
  "paste",
  "insert-before",
  "insert-after",
  "reset",
]

export interface DotOptionsProps {
  voiceIndex: VoiceIndex
  dotIndex: number
  dot: PatternStepJSON
  /** in a phone's bottom sheet: a row each, 44 px tall, the edits a grid */
  sheet?: boolean
}

// In a sheet, every control is 44 px tall, a bar's buttons share its width,
// a stepper's buttons are as wide as they are tall, and the switch is
// scaled up to suit. A gear, drawn 20 px at its control's corner, takes a
// press 32 px across.
const SHEET =
  "flex-col flex-nowrap items-stretch gap-1 p-0 [--midiseq-control-height:2.75rem] [&_fieldset]:h-11 [&_fieldset]:w-full [&_fieldset>button]:flex-1 [&_.ds-stepper-button]:w-11 [&_.ds-stepper-value]:text-title [&_.ds-toggle]:origin-left [&_.ds-toggle]:scale-[1.4] [&_.ds-toggle_input]:-inset-2 [&_.ds-toggle_input]:size-auto [&_[data-modulated]]:before:absolute [&_[data-modulated]]:before:-inset-1.5 [&_[data-modulated]]:before:content-['']"

/**
 * The selected dot's options, in a strip under its open voice's dots: the
 * dot and whether it is on, leading the strip, then its options, each but its accent and velocity with the gear
 * that lets a CC drive it, and at the far end the edits that move dots
 * about: buttons in a row where the strip has the room, otherwise behind
 * the ⋯ button. Everything takes the voice's colour, and nothing needs a
 * right-click. In a phone's `sheet` they are a column of rows, and the
 * edits a grid of buttons under them.
 */
export const DotOptions: FC<DotOptionsProps> = ({
  voiceIndex,
  dotIndex,
  dot,
  sheet = false,
}) => {
  const { editPatternStep, rearrangePattern } = usePatchEditor()
  const [copiedDot, setCopiedDot] = useCopiedDot()
  const { accentAmount } = useAccentAmount()
  const voiceVelocity = usePatchSelector(
    (patch) => patch.voices[voiceIndex].velocity,
    [voiceIndex],
  )
  const patternLength = usePatchSelector(
    (patch) => patch.voices[voiceIndex].patternLength,
    [voiceIndex],
  )
  const localized = useLocalization()
  const format = useFormat()
  const dotOfLength = format("sequencer-dot-of-length", {
    dot: dotIndex + 1,
    length: patternLength,
  })
  // the edits in a row, or the ⋯ menu, opened under its button
  const { strip, inline } = useFitsInline<HTMLFieldSetElement>(
    sheet,
    dotOfLength,
  )
  const [menuAt, setMenuAt] = useState<Point | null>(null)

  // one of this dot's options, as a CC can drive it
  const target = (setting: DotSetting): DotTarget => ({
    kind: "dot",
    voice: voiceIndex,
    dot: dotIndex,
    setting,
  })

  const change = (changes: Partial<PatternStepJSON>) =>
    editPatternStep(voiceIndex, dotIndex, changes)

  const rearrange = (action: PatternEdit) =>
    rearrangePattern(voiceIndex, dotIndex, action)

  // the edits that move dots about, and when each can't
  const moves: [PatternEdit, LocalizationKey, boolean][] = [
    ["shift-left", "sequencer-dot-shift-left", dotIndex >= patternLength],
    ["shift-right", "sequencer-dot-shift-right", dotIndex >= patternLength],
    [
      "swap-left",
      "sequencer-dot-swap-left",
      dotIndex <= 0 || dotIndex >= patternLength,
    ],
    ["swap-right", "sequencer-dot-swap-right", dotIndex >= patternLength - 1],
    ["insert-before", "sequencer-dot-insert-before", dotIndex >= patternLength],
    [
      "insert-after",
      "sequencer-dot-insert-after",
      dotIndex >= patternLength || dotIndex === 15,
    ],
  ]
  // every edit, in a row, behind the ⋯ button or in a sheet's grid: the
  // clipboard, the moves, and the reset
  const edits: DotEdit[] = [
    {
      key: "copy",
      label: localized["sequencer-dot-copy"],
      disabled: false,
      run: () => setCopiedDot({ ...dot }),
    },
    {
      key: "paste",
      label: localized["sequencer-dot-paste"],
      disabled: copiedDot === null,
      run: () => {
        if (copiedDot !== null) change(copiedDot)
      },
    },
    ...moves.map(([action, name, disabled]) => ({
      key: action,
      label: localized[name],
      disabled,
      run: () => rearrange(action),
    })),
    {
      key: "reset",
      label: localized["sequencer-dot-reset"],
      disabled: false,
      // everything but whether it is on
      run: () => change({ ...createDefaultPatternStep(), on: dot.on }),
    },
  ]
  const more = localized["sequencer-dot-more"]
  const editOf = (key: DotEdit["key"]) => edits.find((each) => each.key === key)

  return (
    // In the voice's colour: what is lit, and the switch when it is on.
    <fieldset
      ref={strip}
      aria-label={format("sequencer-voice-dot-of", {
        voice: voiceIndex + 1,
        dot: dotIndex + 1,
      })}
      data-dot-options
      className={cn(
        "relative z-[5] m-0 flex min-w-0 border-0",
        sheet
          ? SHEET
          : // placed, and padded, by the card it is in
            "flex-wrap items-end gap-x-2.5 gap-y-2 p-0",
        "[--midiseq-button-active-bg:var(--midiseq-voice)] [--midiseq-toggle-active:var(--midiseq-voice)]",
        // a control showing a step's value is in the envelopes' colour
        "[&_[data-live=true]]:[--midiseq-button-active-bg:var(--midiseq-envelope)]",
      )}
      style={voiceStyle(voiceIndex)}
    >
      <div className={sheet ? SHEET_ROW : "flex flex-col gap-[3px]"}>
        <span aria-hidden className={sheet ? SHEET_LABEL : LABEL}>
          {dotOfLength}
        </span>
        {/* as tall as the controls beside it, the switch in its middle */}
        <span className="flex h-[1.7rem] items-center">
          <Toggle
            checked={dot.on}
            label={format("sequencer-dot-on", { dot: dotIndex + 1 })}
            onChange={(on) => change({ on })}
          />
        </span>
      </div>

      <StripControl
        label={localized["sequencer-dot-articulation"]}
        target={target("articulation")}
        sheet={sheet}
      >
        {(shown) => (
          <Choices
            label={localized["sequencer-dot-articulation"]}
            value={shown(dot.articulation)}
            options={ARTICULATIONS.map((value) => ({
              value,
              text: localized[`sequencer-dot-articulation-${value}`],
            }))}
            onPick={(articulation) => change({ articulation })}
          />
        )}
      </StripControl>

      {/* The accent and velocity are the dot's alone: no CC drives them,
          so they have no gear. */}
      <StripRow label={localized["sequencer-dot-accent"]} sheet={sheet}>
        <div className="grid min-w-0">
          <Choices
            label={localized["sequencer-dot-accent"]}
            value={shownAccent(voiceVelocity, accentAmount, dot)}
            options={ACCENTS.map((value) => ({
              value,
              text:
                value === "none"
                  ? localized["sequencer-dot-none"]
                  : value === "-"
                    ? "−"
                    : value,
            }))}
            // an accent picked here is exactly that accent, so it clears
            // any velocity of the dot's own
            onPick={(accent) => change({ accent, velocityOffset: 0 })}
          />
        </div>
      </StripRow>

      <StripRow label={localized["sequencer-voice-velocity"]} sheet={sheet}>
        <div className={cn("grid min-w-0", sheet ? "w-44" : "w-[6.5rem]")}>
          <Stepper
            label={localized["sequencer-voice-velocity"]}
            value={playedVelocity(voiceVelocity, accentAmount, dot)}
            min={1}
            max={127}
            parse={parseNumber}
            // exactly as typed or stepped: an accent only where it lands on
            // one, and one undo entry for a run of steps
            onChange={(velocity) =>
              editPatternStep(
                voiceIndex,
                dotIndex,
                typedVelocityToDot(voiceVelocity, accentAmount, velocity),
                `dot-velocity-${voiceIndex}-${dotIndex}`,
              )
            }
          />
        </div>
      </StripRow>

      <StripControl
        label={localized["sequencer-dot-ratchet"]}
        target={target("ratchet")}
        sheet={sheet}
      >
        {(shown) => (
          <Choices
            label={localized["sequencer-dot-ratchet"]}
            value={shown(dot.ratchet)}
            options={RATCHETS.map((value) => ({ value, text: String(value) }))}
            onPick={(ratchet) => change({ ratchet })}
          />
        )}
      </StripControl>

      <StripControl
        label={localized["sequencer-dot-probability"]}
        target={target("probability")}
        sheet={sheet}
        className={sheet ? undefined : "w-[5.5rem]"}
      >
        {(shown) => (
          <ComboBox
            aria-label={localized["sequencer-dot-probability"]}
            className={COMPACT}
            value={shown(dot.probability)}
            options={PROBABILITIES.map((value) => ({
              value,
              label: `${value}%`,
            }))}
            onChange={(probability) => change({ probability })}
          />
        )}
      </StripControl>

      <StripControl
        label={localized["sequencer-dot-condition"]}
        target={target("condition")}
        sheet={sheet}
        className={sheet ? undefined : "w-[7.5rem]"}
      >
        {(shown) => {
          const condition = shown(dot.condition)
          return (
            <div
              className="grid min-w-0"
              title={conditionHint(condition, format)}
            >
              <ComboBox
                aria-label={localized["sequencer-dot-condition"]}
                className={COMPACT}
                value={condition}
                options={PATTERN_CONDITIONS.map((value) => {
                  const passes = conditionPasses(value)
                  return {
                    value,
                    label: conditionLabel(value, localized),
                    hint:
                      passes === null ? undefined : (
                        <PassDots passes={passes} />
                      ),
                  }
                })}
                onChange={(next) => change({ condition: next })}
              />
            </div>
          )
        }}
      </StripControl>

      {sheet ? (
        // in a sheet, in three columns: the moves in pairs, left and
        // right, then the clipboard and the reset
        <div
          className="mt-2 grid grid-cols-3 gap-2 [&>button]:justify-center [&>button]:text-center [&>button]:leading-tight"
          data-dot-edits
        >
          {SHEET_EDITS.map((key) => {
            const edit = editOf(key)
            return edit === undefined ? null : (
              <Button
                key={edit.key}
                disabled={edit.disabled}
                onClick={edit.run}
              >
                {edit.label}
              </Button>
            )
          })}
        </div>
      ) : (
        // The strip's far end, one element whichever it holds, so the
        // lanes' motion drops it in with the rest even when it changes
        // from one to the other as the strip is first measured.
        <div
          className="ml-auto flex flex-none items-end"
          data-strip-end
          data-dot-end
        >
          {inline ? (
            // a bar for each group, a move's under its name
            <div
              className="flex items-end gap-1.5"
              data-strip-full
              data-dot-edits
            >
              {EDIT_GROUPS.map(({ name, keys }) => (
                <div key={keys[0]} className="flex flex-col gap-[3px]">
                  {name !== undefined && (
                    <span aria-hidden className={LABEL}>
                      {localized[name]}
                    </span>
                  )}
                  <ButtonGroup
                    aria-label={
                      name === undefined ? undefined : localized[name]
                    }
                  >
                    {keys.map((key) => {
                      const edit = editOf(key)
                      const Icon = EDIT_ICONS[key]
                      return edit === undefined ? null : (
                        <Button
                          key={edit.key}
                          size="icon"
                          aria-label={edit.label}
                          title={edit.label}
                          disabled={edit.disabled}
                          onClick={edit.run}
                        >
                          <Icon
                            size={name === undefined ? 15 : 20}
                            aria-hidden
                          />
                        </Button>
                      )
                    })}
                  </ButtonGroup>
                </div>
              ))}
            </div>
          ) : (
            // the rest, behind the one button
            <IconButton
              aria-label={more}
              title={more}
              aria-haspopup="menu"
              aria-expanded={menuAt !== null}
              className="h-7 w-7 bg-background-secondary"
              // a press on it while the menu is open is the menu's to close,
              // not a press elsewhere that closes it only for the click to
              // reopen it
              onPointerDown={(event) => {
                if (menuAt !== null) event.stopPropagation()
              }}
              onClick={(event) => {
                const { left, bottom } =
                  event.currentTarget.getBoundingClientRect()
                setMenuAt(menuAt === null ? { x: left, y: bottom + 4 } : null)
              }}
            >
              <DotsHorizontalIcon size={16} aria-hidden="true" />
            </IconButton>
          )}
        </div>
      )}
      {menuAt !== null && (
        <ContextMenu label={more} at={menuAt} onClose={() => setMenuAt(null)}>
          {(close) =>
            // the clipboard, the moves, then the reset, set apart
            edits.map((edit, index) => (
              <Fragment key={edit.key}>
                {(index === 2 || index === edits.length - 1) && <MenuDivider />}
                <MenuItem
                  close={close}
                  disabled={edit.disabled}
                  onSelect={edit.run}
                >
                  {edit.label}
                </MenuItem>
              </Fragment>
            ))
          }
        </ContextMenu>
      )}
    </fieldset>
  )
}
