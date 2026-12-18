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
import { FC, Fragment, ReactNode, useState } from "react"
import { usePatchEditor } from "../../actions/patch"
import { voiceStyle } from "../../design-system/SequencerPrimitives"
import { useAccentAmount } from "../../hooks/useAccentAmount"
import { useFeatureOpen } from "../../hooks/useFeatureOpen"
import { usePatchSelector } from "../../hooks/usePatch"
import { useCopiedDot, useSelectedDotsOf } from "../../hooks/useSequencerView"
import { useStores } from "../../hooks/useStores"
import { Format } from "../../localize/messages"
import {
  LocalizationKey,
  useFormat,
  useLocalization,
} from "../../localize/useLocalization"
import { conditionLabel } from "../Modulation/labels"
import type { Shown } from "../Modulation/ModulatedField"
import {
  Choices,
  COMPACT,
  STRIP_LABEL,
  STRIP_NAMED,
  STRIP_SHEET,
  STRIP_SHEET_LABEL,
  STRIP_SHEET_ROW,
  StripControl,
  StripPanel,
  StripRow,
  useStripFolds,
} from "../Strip/Strip"
import { Button, ButtonGroup, IconButton } from "../ui/Button"
import { ComboBox } from "../ui/ComboBox"
import { cn } from "../ui/cn"
import { ContextMenu, MenuDivider, MenuItem, Point } from "../ui/Menu"
import {
  ContentCopyIcon,
  ContentPasteIcon,
  DotsHorizontalIcon,
  MenuLeftIcon,
  MenuRightIcon,
  RestoreIcon,
} from "../ui/mdi"
import { conditionPasses, PassDots } from "../ui/PassDots"
import { Stepper } from "../ui/Stepper"
import { Toggle } from "../ui/Toggle"
import { Tooltip } from "../ui/Tooltip"

// digits are all a typed velocity means; the stepper clamps it to 1-127
const parseNumber = (text: string) => {
  const number = Number.parseInt(text.replace(/[^0-9]/g, ""), 10)
  return Number.isFinite(number) ? number : null
}

const ARTICULATIONS: Articulation[] = ["none", "hold", "tie"]
// softer to the left, louder to the right
const DOT_FOLD_ORDER = [
  "edits",
  "condition",
  "probability",
  "ratchet",
  "velocity",
  "accent",
  "articulation",
] as const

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

interface DotEdit {
  key: PatternEdit | "copy" | "paste" | "reset"
  label: string
  disabled: boolean
  run: () => void
}

// The edits in their groups, as the strip shows them in a row: the
// clipboard, each move to the left and to the right under its name, and the
// reset. The menu sets the clipboard and the reset apart from the moves.
// `name` is drawn over a group; `label` is what every group is read as,
// drawn name or not (1.3.1).
const EDIT_GROUPS: {
  name?: LocalizationKey
  label: LocalizationKey
  keys: DotEdit["key"][]
}[] = [
  { label: "sequencer-dot-clipboard", keys: ["copy", "paste"] },
  {
    name: "sequencer-dot-shift",
    label: "sequencer-dot-shift",
    keys: ["shift-left", "shift-right"],
  },
  {
    name: "sequencer-dot-swap",
    label: "sequencer-dot-swap",
    keys: ["swap-left", "swap-right"],
  },
  {
    name: "sequencer-dot-insert",
    label: "sequencer-dot-insert",
    keys: ["insert-before", "insert-after"],
  },
  { label: "sequencer-dot-reset", keys: ["reset"] },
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
  /**
   * The layout the lanes are in: a change of it is a new width to measure
   * the strip against at once, before the lanes' motion measures them
   */
  layout?: string
}

/**
 * The selected dot's options, in a strip under its open voice's dots: the
 * dot and whether it is on, leading the strip, then its options, each but
 * its accent and velocity with the gear that lets a CC drive it, and at the
 * far end the edits that move dots about: buttons in a row where the strip
 * has the room, otherwise behind the ⋯ button. Everything takes the voice's colour, and nothing needs a
 * right-click. In a phone's `sheet` they are a column of rows, and the
 * edits a grid of buttons under them.
 *
 * With dots selected together in the voice (#310), the options are theirs:
 * each one set sets every dot selected, as one undo, and shows what they
 * share — a mix lights no choice, leaves a select empty, says Mixed by the
 * switch, and shows the velocity as the range they span, which a step or a
 * drag moves together (an offset to each) and a typed velocity moves the
 * lowest to. No gear: a CC drives one dot. Of the edits, paste and reset
 * act on every dot selected; copy and the moves, on one dot, wait for one.
 */
export const DotOptions: FC<DotOptionsProps> = ({
  voiceIndex,
  dotIndex,
  dot,
  sheet = false,
  layout = "",
}) => {
  const { editPatternSteps, rearrangePattern } = usePatchEditor()
  const { sequencerStore } = useStores()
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
  const pattern = usePatchSelector(
    (patch) => patch.voices[voiceIndex].pattern,
    [voiceIndex],
  )
  const localized = useLocalization()
  const format = useFormat()

  // The dots selected together, which the options set (#310), or
  // undefined for the dot's own; the dots every change goes to, and what
  // each of them is now.
  const selected = useSelectedDotsOf(voiceIndex)
  const many =
    selected !== undefined && selected.length > 0 ? selected : undefined
  const targets = many ?? [dotIndex]
  const dots = many?.map((index) => pattern[index]) ?? [dot]
  // what every dot has, or null where they differ
  const shared = <T,>(read: (each: PatternStepJSON) => T): T | null => {
    const first = read(dots[0])
    return dots.every((each) => Object.is(read(each), first)) ? first : null
  }
  // a mix in a field that shows one value
  const mixed = localized["sequencer-dots-mixed"]

  const dotOfLength =
    many === undefined
      ? format("sequencer-dot-of-length", {
          dot: dotIndex + 1,
          length: patternLength,
        })
      : format("sequencer-dots-of-length", {
          count: many.length,
          length: patternLength,
        })
  // the edits in a row, or the ⋯ menu, opened under its button
  const { strip, folded } = useStripFolds(
    sheet,
    `${dotOfLength}|${layout}`,
    DOT_FOLD_ORDER,
  )
  const foldedAway = new Set<string>(DOT_FOLD_ORDER.slice(0, folded))
  const inline = folded === 0
  const [menuAt, setMenuAt] = useState<Point | null>(null)
  useFeatureOpen("dot_options", menuAt !== null)

  // one of this dot's options, as a CC can drive it
  const target = (setting: DotSetting): DotTarget => ({
    kind: "dot",
    voice: voiceIndex,
    dot: dotIndex,
    setting,
  })

  // to the dot, or every dot selected, as one undo
  const change = (
    changes:
      | Partial<PatternStepJSON>
      | ((each: PatternStepJSON) => Partial<PatternStepJSON>),
    key?: string,
  ) => editPatternSteps(voiceIndex, targets, changes, key)

  // One of the options, under its name: for the one dot, with the gear that
  // lets a CC drive it, showing the value a step's envelope has it at; for
  // dots selected together, which no one CC drives, without.
  const own: Shown = (value) => value
  const option = (
    label: string,
    setting: DotSetting,
    className: string | undefined,
    control: (shown: Shown) => ReactNode,
  ) =>
    many === undefined ? (
      <StripControl
        label={label}
        target={target(setting)}
        sheet={sheet}
        className={className}
      >
        {control}
      </StripControl>
    ) : (
      <StripRow label={label} sheet={sheet}>
        <div className={cn("grid min-w-0", className)}>{control(own)}</div>
      </StripRow>
    )

  // the velocities the dots play at, shown as the range they span
  const velocities = dots.map((each) =>
    playedVelocity(voiceVelocity, accentAmount, each),
  )
  const lowest = Math.min(...velocities)
  const highest = Math.max(...velocities)
  const allOn = dots.every((each) => each.on)
  const someOn = !allOn && dots.some((each) => each.on)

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
      disabled: many !== undefined,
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
      disabled: disabled || many !== undefined,
      run: () => rearrange(action),
    })),
    {
      key: "reset",
      label: localized["sequencer-dot-reset"],
      disabled: false,
      // everything but whether it is on
      run: () =>
        change((each) => ({ ...createDefaultPatternStep(), on: each.on })),
    },
  ]
  const more =
    localized[folded > 1 ? "sequencer-dot-more-options" : "sequencer-dot-more"]
  const editOf = (key: DotEdit["key"]) => edits.find((each) => each.key === key)

  const controls = {
    articulation: option(
      localized["sequencer-dot-articulation"],
      "articulation",
      undefined,
      (shown) => (
        <Choices
          label={localized["sequencer-dot-articulation"]}
          value={
            many === undefined
              ? shown(dot.articulation)
              : shared((each) => each.articulation)
          }
          options={ARTICULATIONS.map((value) => ({
            value,
            text: localized[`sequencer-dot-articulation-${value}`],
          }))}
          onPick={(articulation) => change({ articulation })}
        />
      ),
    ),
    accent: (
      <StripRow label={localized["sequencer-dot-accent"]} sheet={sheet}>
        <div className="grid min-w-0">
          <Choices
            label={localized["sequencer-dot-accent"]}
            value={shared((each) =>
              shownAccent(voiceVelocity, accentAmount, each),
            )}
            options={ACCENTS.map((value) => ({
              value,
              text:
                value === "none"
                  ? localized["sequencer-dot-none"]
                  : value === "-"
                    ? "−"
                    : value,
              name:
                value === "-"
                  ? localized["sequencer-dot-accent-softer"]
                  : value === "+"
                    ? localized["sequencer-dot-accent-louder"]
                    : undefined,
            }))}
            // an accent picked here is exactly that accent, so it clears
            // any velocity of the dot's own
            onPick={(accent) => change({ accent, velocityOffset: 0 })}
          />
        </div>
      </StripRow>
    ),
    velocity: (
      <StripRow label={localized["sequencer-voice-velocity"]} sheet={sheet}>
        <div className={cn("grid min-w-0", sheet ? "w-44" : "w-[6.5rem]")}>
          <Stepper
            label={localized["sequencer-voice-velocity"]}
            value={lowest}
            // several dots apart: the range they span
            format={
              lowest === highest ? undefined : () => `${lowest}–${highest}`
            }
            min={1}
            max={127}
            parse={parseNumber}
            // Exactly as typed or stepped: an accent only where it lands on
            // one, and one undo entry for a run of steps. Several dots move
            // together, each by what the lowest of them moves, so they keep
            // apart as they were (alike, they all go to exactly that), each
            // held to 1-127. Read from the patch as it is now: a held
            // stepper's run calls this from the render it began in.
            onChange={(velocity) => {
              const now = sequencerStore.patch.voices[voiceIndex]
              const played = (each: PatternStepJSON) =>
                playedVelocity(now.velocity, accentAmount, each)
              const from = Math.min(
                ...targets.map((index) => played(now.pattern[index])),
              )
              change(
                (each) =>
                  typedVelocityToDot(
                    now.velocity,
                    accentAmount,
                    played(each) + velocity - from,
                  ),
                `dot-velocity-${voiceIndex}-${targets.join("-")}`,
              )
            }}
          />
        </div>
      </StripRow>
    ),
    ratchet: option(
      localized["sequencer-dot-ratchet"],
      "ratchet",
      undefined,
      (shown) => (
        <Choices
          label={localized["sequencer-dot-ratchet"]}
          value={
            many === undefined
              ? shown(dot.ratchet)
              : shared((each) => each.ratchet)
          }
          options={RATCHETS.map((value) => ({
            value,
            text: String(value),
            name: format("sequencer-dot-ratchet-count", { count: value }),
          }))}
          onPick={(ratchet) => change({ ratchet })}
        />
      ),
    ),
    probability: option(
      localized["sequencer-dot-probability"],
      "probability",
      sheet ? undefined : "w-[5.5rem]",
      (shown) => (
        <ComboBox
          aria-label={localized["sequencer-dot-probability"]}
          className={COMPACT}
          placeholder={mixed}
          value={
            many === undefined
              ? shown(dot.probability)
              : shared((each) => each.probability)
          }
          options={PROBABILITIES.map((value) => ({
            value,
            label: `${value}%`,
          }))}
          onChange={(probability) => change({ probability })}
        />
      ),
    ),
    condition: option(
      localized["sequencer-dot-condition"],
      "condition",
      sheet ? undefined : "w-[7.5rem]",
      (shown) => {
        const condition =
          many === undefined
            ? shown(dot.condition)
            : shared((each) => each.condition)
        return (
          // the hint shown as the field takes the keyboard's focus too,
          // not only in a title the mouse alone can find (3.3.2)
          <Tooltip
            content={
              condition === null ? mixed : conditionHint(condition, format)
            }
          >
            <div className="grid w-full min-w-0">
              <ComboBox
                aria-label={localized["sequencer-dot-condition"]}
                className={COMPACT}
                placeholder={mixed}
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
          </Tooltip>
        )
      },
    ),
  }
  const renderControl = (name: keyof typeof controls) =>
    sheet ? (
      <Fragment key={name}>{controls[name]}</Fragment>
    ) : foldedAway.has(name) ? null : (
      <div className="flex-none" data-fold={name}>
        {controls[name]}
      </div>
    )

  return (
    // In the voice's colour: what is lit, and the switch when it is on.
    <fieldset
      ref={strip}
      aria-label={
        many === undefined
          ? format("sequencer-voice-dot-of", {
              voice: voiceIndex + 1,
              dot: dotIndex + 1,
            })
          : format("sequencer-voice-dots-of", {
              voice: voiceIndex + 1,
              count: many.length,
            })
      }
      data-dot-options
      data-dots={targets.length}
      className={cn(
        "relative z-[5] m-0 flex min-w-0 border-0",
        sheet
          ? STRIP_SHEET
          : // placed, and padded, by the card it is in
            "flex-nowrap items-end gap-strip p-0 [&>div]:shrink-0",
        "[--midiseq-button-active-bg:var(--midiseq-voice)] [--midiseq-button-active-fg:var(--midiseq-voice-on)] [--midiseq-toggle-active:var(--midiseq-voice)]",
        // a control showing a step's value is in the envelopes' colour
        "[&_[data-live=true]]:[--midiseq-button-active-bg:var(--midiseq-envelope)]",
      )}
      style={voiceStyle(voiceIndex)}
    >
      <div className={sheet ? STRIP_SHEET_ROW : STRIP_NAMED}>
        <span aria-hidden className={sheet ? STRIP_SHEET_LABEL : STRIP_LABEL}>
          {dotOfLength}
        </span>
        {/* as tall as the controls beside it, the switch in its middle */}
        <span className="flex h-[1.7rem] items-center gap-label">
          <Toggle
            checked={allOn}
            label={
              many === undefined
                ? format("sequencer-dot-on", { dot: dotIndex + 1 })
                : someOn
                  ? `${localized["sequencer-dots-on"]} (${mixed})`
                  : localized["sequencer-dots-on"]
            }
            onChange={(on) => change({ on })}
          />
          {/* some on, some off: the switch shows off, and turns all on */}
          {someOn && (
            <span aria-hidden className="text-tiny text-fg-tertiary">
              {mixed}
            </span>
          )}
        </span>
      </div>

      {renderControl("articulation")}

      {/* The accent and velocity are the dot's alone: no CC drives them,
          so they have no gear. */}
      {renderControl("accent")}

      {renderControl("velocity")}

      {renderControl("ratchet")}

      {renderControl("probability")}

      {renderControl("condition")}

      {sheet ? (
        // in a sheet, in three columns: the moves in pairs, left and
        // right, then the clipboard and the reset
        <div
          className="mt-group grid grid-cols-3 gap-group [&>button]:justify-center [&>button]:text-center [&>button]:leading-tight"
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
          className="ms-auto flex flex-none items-end"
          data-dot-end
          data-fold={inline ? "edits" : undefined}
          data-fold-more={!inline ? "" : undefined}
        >
          {inline ? (
            // a bar for each group, a move's under its name
            <div className="flex items-end gap-group" data-dot-edits>
              {EDIT_GROUPS.map(({ name, label, keys }) => (
                <div key={keys[0]} className={STRIP_NAMED}>
                  {name !== undefined && (
                    <span aria-hidden className={STRIP_LABEL}>
                      {localized[name]}
                    </span>
                  )}
                  <ButtonGroup aria-label={localized[label]}>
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
              aria-haspopup={folded > 1 ? "dialog" : "menu"}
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
      {menuAt !== null && folded > 1 && (
        <StripPanel
          label={more}
          onClose={(refocus) => {
            setMenuAt(null)
            if (refocus)
              strip.current
                ?.querySelector<HTMLButtonElement>("[data-fold-more] button")
                ?.focus()
          }}
        >
          {Object.entries(controls)
            .filter(([name]) => foldedAway.has(name))
            .map(([name, control]) => (
              <div key={name}>{control}</div>
            ))}
          <div className="grid grid-cols-2 gap-label">
            {SHEET_EDITS.map((key) => {
              const edit = editOf(key)
              return (
                edit && (
                  <Button key={key} disabled={edit.disabled} onClick={edit.run}>
                    {edit.label}
                  </Button>
                )
              )
            })}
          </div>
        </StripPanel>
      )}
      {menuAt !== null && folded <= 1 && (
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
