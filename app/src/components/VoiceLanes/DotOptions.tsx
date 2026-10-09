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
import DotsHorizontalIcon from "mdi-react/DotsHorizontalIcon"
import { FC, ReactNode, useState } from "react"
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
import {
  ModulatedControl,
  Shown,
  useShownModulation,
} from "../Modulation/ModulatedField"
import { Button, ButtonGroup, IconButton } from "../ui/Button"
import { ComboBox } from "../ui/ComboBox"
import { cn } from "../ui/cn"
import { ContextMenu, MenuDivider, MenuItem, Point } from "../ui/Menu"
import { conditionPasses, PassDots } from "../ui/PassDots"
import { Stepper } from "../ui/Stepper"
import { Toggle } from "../ui/Toggle"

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

// a control's name over it, small and set apart, as the step editor's are
const LABEL =
  "whitespace-nowrap text-micro uppercase tracking-[0.08em] text-fg-tertiary"
// a combobox as tall as the buttons beside it, border and all, at any
// density
const COMPACT =
  "[&>input]:h-[calc(var(--midiseq-control-height,1.7rem)-2px)] [&>input]:py-0"

/**
 * One of the strip's controls under its name, with the gear for the dot's
 * setting at its corner while it is hovered, showing the value a step's
 * envelope has the setting at as the Voices panel's fields do.
 */
const StripControl: FC<{
  label: string
  target: DotTarget
  className?: string
  children: (shown: Shown) => ReactNode
}> = ({ label, target, className, children }) => {
  const { showing, control } = useShownModulation(target)
  const shown: Shown = (own) =>
    showing === undefined ? own : (showing.value as typeof own)
  return (
    <div className="flex flex-col gap-[3px]">
      <span aria-hidden className={LABEL}>
        {label}
      </span>
      <ModulatedControl
        target={target}
        live={showing !== undefined}
        control={control}
        className={className}
      >
        {children(shown)}
      </ModulatedControl>
    </div>
  )
}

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

export interface DotOptionsProps {
  voiceIndex: VoiceIndex
  dotIndex: number
  dot: PatternStepJSON
}

/**
 * The selected dot's options, in a strip under its open voice's dots: on or
 * off, then each option a CC can drive, each with its gear, and behind the
 * ⋯ button the edits that move dots about. Everything takes the voice's
 * colour, and nothing needs a right-click.
 */
export const DotOptions: FC<DotOptionsProps> = ({
  voiceIndex,
  dotIndex,
  dot,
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
  // the ⋯ menu, opened under its button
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

  // the ⋯ menu's edits that move dots about, and when each can't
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
  const more = localized["sequencer-dot-more"]

  return (
    // In the voice's colour: what is lit, and the switch when it is on.
    <fieldset
      aria-label={format("sequencer-voice-dot-of", {
        voice: voiceIndex + 1,
        dot: dotIndex + 1,
      })}
      data-dot-options
      className={cn(
        "relative z-[5] m-0 flex min-w-0 flex-wrap items-end gap-x-2.5 gap-y-2 border-0 pt-0.5 pr-3.5 pb-2.5 pl-4",
        "[--midiseq-button-active-bg:var(--midiseq-voice)] [--midiseq-toggle-active:var(--midiseq-voice)]",
        // a control showing a step's value is in the envelopes' colour
        "[&_[data-live=true]]:[--midiseq-button-active-bg:var(--midiseq-envelope)]",
      )}
      style={voiceStyle(voiceIndex)}
    >
      <div className="flex flex-col gap-[3px]">
        <span aria-hidden className={LABEL}>
          {format("sequencer-dot-of-length", {
            dot: dotIndex + 1,
            length: patternLength,
          })}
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

      <StripControl
        label={localized["sequencer-dot-accent"]}
        target={target("accent")}
      >
        {(shown) => (
          <Choices
            label={localized["sequencer-dot-accent"]}
            value={shown(shownAccent(voiceVelocity, accentAmount, dot))}
            options={ACCENTS.map((value) => ({
              value,
              text:
                value === "none"
                  ? localized["sequencer-dot-none"]
                  : value === "-"
                    ? "−"
                    : value,
            }))}
            // an accent picked here is exactly that accent, so it clears any
            // velocity of the dot's own
            onPick={(accent) => change({ accent, velocityOffset: 0 })}
          />
        )}
      </StripControl>

      {/* A step drives the velocity the dot plays at, not its accent and
          offset, so its gear is the played velocity's. */}
      <StripControl
        label={localized["sequencer-voice-velocity"]}
        target={target("velocity")}
        className="w-[6.5rem]"
      >
        {(shown) => (
          <Stepper
            label={localized["sequencer-voice-velocity"]}
            value={shown(playedVelocity(voiceVelocity, accentAmount, dot))}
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
        )}
      </StripControl>

      <StripControl
        label={localized["sequencer-dot-ratchet"]}
        target={target("ratchet")}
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
        className="w-[5.5rem]"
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
        className="w-[7.5rem]"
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

      {/* the rest, at the strip's far end */}
      <IconButton
        aria-label={more}
        title={more}
        aria-haspopup="menu"
        aria-expanded={menuAt !== null}
        className="ml-auto h-7 w-7 bg-background-secondary"
        // a press on it while the menu is open is the menu's to close, not
        // a press elsewhere that closes it only for the click to reopen it
        onPointerDown={(event) => {
          if (menuAt !== null) event.stopPropagation()
        }}
        onClick={(event) => {
          const { left, bottom } = event.currentTarget.getBoundingClientRect()
          setMenuAt(menuAt === null ? { x: left, y: bottom + 4 } : null)
        }}
      >
        <DotsHorizontalIcon size={16} aria-hidden="true" />
      </IconButton>
      {menuAt !== null && (
        <ContextMenu label={more} at={menuAt} onClose={() => setMenuAt(null)}>
          {(close) => (
            <>
              <MenuItem close={close} onSelect={() => setCopiedDot({ ...dot })}>
                {localized["sequencer-dot-copy"]}
              </MenuItem>
              <MenuItem
                close={close}
                disabled={copiedDot === null}
                onSelect={() => {
                  if (copiedDot !== null) change(copiedDot)
                }}
              >
                {localized["sequencer-dot-paste"]}
              </MenuItem>
              <MenuDivider />
              {moves.map(([action, name, disabled]) => (
                <MenuItem
                  key={action}
                  close={close}
                  disabled={disabled}
                  onSelect={() => rearrange(action)}
                >
                  {localized[name]}
                </MenuItem>
              ))}
              <MenuDivider />
              <MenuItem
                close={close}
                // everything but whether it is on
                onSelect={() =>
                  change({ ...createDefaultPatternStep(), on: dot.on })
                }
              >
                {localized["sequencer-dot-reset"]}
              </MenuItem>
            </>
          )}
        </ContextMenu>
      )}
    </fieldset>
  )
}
