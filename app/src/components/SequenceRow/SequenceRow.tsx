import {
  MAX_STEPS,
  maxStepIndex,
  NOTES_PER_STEP,
  stepCount,
} from "@midiseq/core"
import { FC, Fragment, ReactNode, useState } from "react"
import { usePatchEditor } from "../../actions/patch"
import { useFormat, useLocalization } from "../../localize/useLocalization"
import { SEQUENCER_SCALE_CHOICES } from "../../theory/scales"
import {
  ModulatedControl,
  useShownModulation,
} from "../Modulation/ModulatedField"
import { FitSelect, ScaleSelects } from "../Scale/ScalePicker"
import {
  Choices,
  Named,
  STRIP_JOINED,
  StripControl,
  StripMore,
  StripPanel,
  StripRow,
  useStripFolds,
} from "../Strip/Strip"
import { IconButton } from "../ui/Button"
import { ComboBox } from "../ui/ComboBox"
import { cn } from "../ui/cn"
import { DirectionIcon } from "../ui/icons"
import { AutoFixIcon } from "../ui/mdi"
import { paceOptions } from "../ui/PaceIcon"
import { Stepper } from "../ui/Stepper"
import { Toggle } from "../ui/Toggle"
import {
  DIRECTIONS,
  LOOP_MODES,
  sequencerTarget as target,
  useSequencerSettings,
} from "./useSequencerSettings"

// Every combobox in the row as tall as the buttons beside it, border and
// all, at any density, as the dot strip's are; and a bar's named buttons a
// little narrower, for the row to fit a 1440 px window's grid column.
export const COMPACT_ALL =
  "[&_.ds-combobox>input]:h-[calc(var(--midiseq-control-height,1.7rem)-2px)] [&_.ds-combobox>input]:py-0 [&_fieldset>button[data-size=sm]]:px-2"

// a control showing a step's value in the envelopes' colour, lit or on
export const LIVE_IN_ENVELOPE =
  "[&_[data-live=true]]:[--midiseq-button-active-bg:var(--midiseq-envelope)] [&_[data-live=true]]:[--midiseq-toggle-active:var(--midiseq-envelope)]"

// The row's settings in its three groups, in the order a sequence is built:
// its steps, its pitch, and the two set once and left.
const ORDER = [
  "size",
  "pace",
  "direction",
  "loop",
  "sync",
  "notes",
  "scale",
  "transpose",
] as const
type RowControl = (typeof ORDER)[number]

// The order they go behind ⋯ as the row narrows, the least used first: the
// two set once, the recording fit and transpose, then the loop, direction
// and pace, and last the scale and the size.
const FOLD_ORDER: readonly RowControl[] = [
  "sync",
  "notes",
  "transpose",
  "loop",
  "direction",
  "pace",
  "scale",
  "size",
]

// Controls that go side by side as one joined bar in the strip; in ⋯'s panel
// or a sheet they are plain rows, so they take no wrapper there.
const Pair: FC<{ joined: boolean; children: ReactNode }> = ({
  joined,
  children,
}) => (joined ? <div className={STRIP_JOINED}>{children}</div> : children)

/**
 * The sequencer's settings, in a strip across the top of the grid's column,
 * built as the dot strip is: a small name over each control, what is lit in
 * the theme colour. In the order a sequence is built, with no hairlines:
 * size, pace, direction, loop, sync voices, notes per step, then the pitch
 * (scale joined to its wand, transpose joined to the recording fit). Where the strip
 * hasn't the room they go behind ⋯ one after another in FOLD_ORDER, so the
 * row stays one line: ⋯ opens a small panel of the same controls in the
 * row's order, gears and all. Every setting a CC can drive has its gear at
 * the control's corner while hovered, and shows the step's value in the
 * envelopes' colour while one drives it. `end`, when given, closes the
 * strip at its far right, after ⋯.
 */
export const SequenceRow: FC<{ className?: string; end?: ReactNode }> = ({
  className,
  end,
}) => {
  const {
    settings,
    shownScale,
    tonicShown,
    nameShown,
    detected,
    best,
    detect,
  } = useSequencerSettings()
  const { editSequencer, editScale } = usePatchEditor()
  const localized = useLocalization()
  const format = useFormat()
  const { strip, folded } = useStripFolds(false, undefined, FOLD_ORDER)
  const foldedAway = new Set(FOLD_ORDER.slice(0, folded))
  const [moreOpen, setMoreOpen] = useState(false)
  // with nothing left behind ⋯, its panel is shut, not to open again by
  // itself when the row next narrows
  if (folded === 0 && moreOpen) {
    setMoreOpen(false)
  }
  const loop = useShownModulation(target("loop"))
  const loopMode =
    loop.showing === undefined
      ? settings.loop.mode
      : (loop.showing.value as typeof settings.loop.mode)

  // One of the controls: under its name in the row, or a row, its name
  // beside it, in ⋯'s panel (`rows`).
  const control = (name: RowControl, rows: boolean) => {
    switch (name) {
      case "size":
        // steps past the size are kept, and come back as it grows
        return (
          <StripControl
            label={localized["sequencer-size"]}
            target={target("size")}
            sheet={rows}
            className="w-[5rem]"
          >
            {(shown) => (
              <Stepper
                label={localized["sequencer-size"]}
                value={shown(settings.size)}
                min={1}
                max={MAX_STEPS}
                onChange={(size) => editSequencer({ size }, "size")}
              />
            )}
          </StripControl>
        )
      case "pace":
        return (
          <StripControl
            label={localized["sequencer-pace"]}
            target={target("pace")}
            sheet={rows}
            className="w-[7.25rem]"
          >
            {(shown) => (
              <ComboBox
                aria-label={localized["sequencer-pace"]}
                withIcon
                value={shown(settings.pace)}
                options={paceOptions(format)}
                onChange={(pace) => editSequencer({ pace })}
              />
            )}
          </StripControl>
        )
      case "direction":
        // the way it goes as glyphs, the one chosen named over them
        return (
          <StripControl
            label={(shown) => (
              <Named
                name={localized["sequencer-direction"]}
                value={
                  localized[`sequencer-direction-${shown(settings.direction)}`]
                }
              />
            )}
            target={target("direction")}
            sheet={rows}
            className={rows ? "justify-self-start" : undefined}
          >
            {(shown) => (
              <Choices
                label={localized["sequencer-direction"]}
                value={shown(settings.direction)}
                options={DIRECTIONS.map((value) => ({
                  value,
                  text: localized[`sequencer-direction-${value}`],
                  icon: <DirectionIcon direction={value} />,
                }))}
                onPick={(direction) => editSequencer({ direction })}
              />
            )}
          </StripControl>
        )
      case "loop":
        // a custom loop brings its end in beside it
        return (
          <StripRow
            label={
              loopMode === "custom" ? (
                <Named
                  name={localized["sequencer-loop"]}
                  value={localized["sequencer-loop-ends-at"]}
                />
              ) : (
                localized["sequencer-loop"]
              )
            }
            sheet={rows}
          >
            <div className="flex items-center gap-group">
              <ModulatedControl
                target={target("loop")}
                live={loop.showing !== undefined}
                control={loop.control}
              >
                <Choices
                  label={localized["sequencer-loop"]}
                  value={loopMode}
                  options={LOOP_MODES.map((value) => ({
                    value,
                    text: localized[`sequencer-loop-${value}`],
                  }))}
                  onPick={(mode) =>
                    editSequencer({ loop: { ...settings.loop, mode } })
                  }
                />
              </ModulatedControl>
              {settings.loop.mode === "custom" && (
                <div className="grid w-[5rem] min-w-0">
                  <Stepper
                    label={localized["sequencer-loop-end"]}
                    // an end kept past a smaller grid shows as its last step
                    value={
                      Math.min(settings.loop.end, maxStepIndex(settings.size)) +
                      1
                    }
                    min={1}
                    max={stepCount(settings.size)}
                    onChange={(value) =>
                      editSequencer(
                        { loop: { ...settings.loop, end: value - 1 } },
                        "loop-end",
                      )
                    }
                  />
                </div>
              )}
            </div>
          </StripRow>
        )
      case "scale":
        // two selects, each with a gear of its own, offering the scales a
        // modulation can reach, those found in the notes at the head of the
        // names; and the wand, which takes the best of them
        return (
          <StripRow label={localized["sequencer-scale"]} sheet={rows}>
            <div className="flex min-w-0 items-center gap-group">
              <ScaleSelects
                scale={shownScale}
                onScale={editScale}
                choices={SEQUENCER_SCALE_CHOICES}
                detected={detected}
                after={
                  <IconButton
                    aria-label={localized["sequencer-scale-detect"]}
                    title={
                      best
                        ? localized["sequencer-scale-detect"]
                        : localized["sequencer-scale-no-notes"]
                    }
                    disabled={!best}
                    className={cn(
                      "h-7 w-7 bg-background-secondary",
                      // in the strip, the bar's last part: square where it
                      // meets the name, bordered as the fields are
                      !rows &&
                        "rounded-s-none border border-[var(--midiseq-field-border,var(--midiseq-divider))]",
                    )}
                    onClick={detect}
                  >
                    <AutoFixIcon size={16} />
                  </IconButton>
                }
                // the tonic and the name, one joined bar in the strip as
                // Transpose's pair is; apart in a row, ⋯'s panel or a sheet
                className={rows ? undefined : "ds-joined gap-0!"}
                wrap={(part, select) => {
                  const shown = part === "tonic" ? tonicShown : nameShown
                  return (
                    <ModulatedControl
                      target={target(part)}
                      live={shown.showing !== undefined}
                      control={shown.control}
                      className={
                        part === "tonic"
                          ? "flex-none"
                          : rows
                            ? "w-[7.625rem]"
                            : "w-[6rem]"
                      }
                      // in a row its gear left of it would sit on the
                      // tonic's (2.5.8), so it goes after it, its 26 px
                      // added to the select's 6rem
                      beside={rows && part !== "tonic"}
                    >
                      {select}
                    </ModulatedControl>
                  )
                }}
              />
            </div>
          </StripRow>
        )
      case "transpose":
        // the transpose and the scale its recording fits to, each under its
        // own name, joined into one bar in the strip as Scale's parts are;
        // apart, one row each, in ⋯'s panel or a sheet
        return (
          <Pair joined={!rows}>
            <StripControl
              label={localized["sequencer-transpose-amt"]}
              target={target("transposeAmt")}
              sheet={rows}
              className="w-[5rem]"
            >
              {(shown) => (
                <Stepper
                  label={localized["sequencer-transpose-amt"]}
                  value={shown(settings.transposeAmt)}
                  min={-24}
                  max={24}
                  onChange={(transposeAmt) =>
                    editSequencer({ transposeAmt }, "transpose-amt")
                  }
                />
              )}
            </StripControl>
            <StripControl
              label={localized["sequencer-record-fit"]}
              target={target("transposeFit")}
              sheet={rows}
              className="w-[5rem]"
            >
              {(shown) => (
                <FitSelect
                  aria-label={localized["sequencer-record-fit"]}
                  value={shown(settings.transposeFit)}
                  onChange={(transposeFit) => editSequencer({ transposeFit })}
                />
              )}
            </StripControl>
          </Pair>
        )
      case "notes":
        return (
          <StripControl
            label={localized["sequencer-max-notes"]}
            target={target("maxNotesPerStep")}
            sheet={rows}
            className={rows ? "justify-self-start" : undefined}
          >
            {(shown) => (
              <Choices
                label={localized["sequencer-max-notes"]}
                value={shown(settings.maxNotesPerStep)}
                options={Array.from({ length: NOTES_PER_STEP }, (_, index) => ({
                  value: index + 1,
                  text: String(index + 1),
                }))}
                onPick={(maxNotesPerStep) =>
                  editSequencer({ maxNotesPerStep }, "max-notes")
                }
              />
            )}
          </StripControl>
        )
      case "sync":
        return (
          <StripControl
            label={localized["sequencer-sync-voices"]}
            target={target("syncVoices")}
            sheet={rows}
            className="justify-self-start"
          >
            {(shown) => (
              // as tall as the controls beside it, the switch in its middle
              <span className="flex h-[1.7rem] items-center">
                <Toggle
                  label={localized["sequencer-sync-voices"]}
                  checked={shown(settings.syncVoices)}
                  onChange={(syncVoices) => editSequencer({ syncVoices })}
                />
              </span>
            )}
          </StripControl>
        )
    }
  }

  return (
    // What is lit is in the theme colour; a control showing a step's value
    // is in the envelopes'.
    <fieldset
      ref={strip}
      aria-label={localized["sequencer-panel"]}
      data-sequence-row
      className={cn(
        "relative z-20 m-0 flex min-w-0 flex-wrap items-end gap-strip border-0 border-b border-divider border-solid bg-background-dark px-panel py-strip",
        LIVE_IN_ENVELOPE,
        COMPACT_ALL,
        className,
      )}
    >
      {ORDER.filter((name) => !foldedAway.has(name)).map((name) => (
        <div key={name} data-fold={name}>
          {control(name, false)}
        </div>
      ))}

      {/* ⋯ at the end of the line, while it holds any */}
      {folded > 0 && (
        <div className="ms-auto flex flex-none items-end" data-fold-more>
          <StripMore
            label={localized["sequencer-row-more-panel"]}
            open={moreOpen}
            onToggle={() => setMoreOpen(!moreOpen)}
          />
        </div>
      )}
      {/* `end` after it, at the far right */}
      {end !== undefined && (
        <div
          className={cn("flex flex-none items-end", folded === 0 && "ms-auto")}
          data-strip-tail
        >
          {end}
        </div>
      )}
      {folded > 0 && moreOpen && (
        <StripPanel
          label={localized["sequencer-row-more-panel"]}
          className="right-panel min-w-[16.5rem]"
          onClose={(refocus) => {
            setMoreOpen(false)
            if (refocus) {
              strip.current
                ?.querySelector<HTMLElement>("[data-strip-more]")
                ?.focus()
            }
          }}
        >
          {ORDER.filter((name) => foldedAway.has(name)).map((name) => (
            <Fragment key={name}>{control(name, true)}</Fragment>
          ))}
        </StripPanel>
      )}
    </fieldset>
  )
}
