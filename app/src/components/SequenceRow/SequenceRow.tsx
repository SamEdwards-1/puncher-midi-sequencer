import {
  MAX_STEPS,
  maxStepIndex,
  NOTES_PER_STEP,
  stepCount,
} from "@midiseq/core"
import AutoFixIcon from "mdi-react/AutoFixIcon"
import DotsHorizontalIcon from "mdi-react/DotsHorizontalIcon"
import { FC, ReactNode, useEffect, useRef, useState } from "react"
import { usePatchEditor } from "../../actions/patch"
import { useLocalization } from "../../localize/useLocalization"
import { SEQUENCER_SCALE_CHOICES } from "../../theory/scales"
import {
  ModulatedControl,
  useShownModulation,
} from "../Modulation/ModulatedField"
import { FitSelect, ScaleSelects } from "../Scale/ScalePicker"
import { Choices, StripControl, StripRow, useStripFold } from "../Strip/Strip"
import { IconButton } from "../ui/Button"
import { ComboBox } from "../ui/ComboBox"
import { cn } from "../ui/cn"
import { DirectionIcon } from "../ui/icons"
import { PACE_OPTIONS } from "../ui/PaceIcon"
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
const COMPACT_ALL =
  "[&_.ds-combobox>input]:h-[calc(var(--midiseq-control-height,1.7rem)-2px)] [&_.ds-combobox>input]:py-0 [&_fieldset>button[data-size=sm]]:px-2"

/** A control's name, then what it is set to, a shade brighter. */
const Named: FC<{ name: string; value: string }> = ({ name, value }) => (
  <>
    {name} ·{" "}
    <b className="font-medium tracking-[0.04em] text-fg-secondary">{value}</b>
  </>
)

/** A hairline between the row's groups; it goes where the row wraps. */
const Rule: FC<{ hidden: boolean }> = ({ hidden }) => (
  <span
    aria-hidden
    data-strip-rule
    className={cn("h-7 w-px flex-none bg-divider", hidden && "invisible")}
  />
)

/**
 * The sequencer's settings, in a strip across the top of the grid's column,
 * built as the dot strip is: a small name over each control, what is lit in
 * the theme colour. In the order a sequence is built, in three groups with
 * a hairline between them: its steps (size, pace, direction, loop), its
 * pitch (scale, transpose, and the recording fit that goes with it), and
 * the two set once and left (step notes, sync voices), which fold behind ⋯
 * where the strip itself has no room for them: ⋯ opens a small panel of the
 * same controls, gears and all. Narrower still the strip wraps, a control
 * never apart from its name. Every setting a CC can drive has its gear at
 * the control's corner while hovered, and shows the step's value in the
 * envelopes' colour while one drives it.
 */
export const SequenceRow: FC<{ className?: string }> = ({ className }) => {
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
  const { strip, inline, wraps } = useStripFold(false, undefined, {
    end: "[data-row-end]",
    inline: "[data-row-set-once]",
    folded: "[data-row-more]",
  })
  const [moreOpen, setMoreOpen] = useState(false)
  // the panel goes with its ⋯ where the row unfolds, and stays shut when
  // it folds again
  useEffect(() => {
    if (inline) {
      setMoreOpen(false)
    }
  }, [inline])
  const loop = useShownModulation(target("loop"))
  const loopMode =
    loop.showing === undefined
      ? settings.loop.mode
      : (loop.showing.value as typeof settings.loop.mode)

  // the two set once and left, in the row or in the ⋯ panel
  const setOnce = (sheet: boolean) => (
    <>
      <StripControl
        label={localized["sequencer-max-notes"]}
        target={target("maxNotesPerStep")}
        sheet={sheet}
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
      <StripControl
        label={localized["sequencer-sync-voices"]}
        target={target("syncVoices")}
        sheet={sheet}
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
    </>
  )

  return (
    // What is lit is in the theme colour; a control showing a step's value
    // is in the envelopes'.
    <fieldset
      ref={strip}
      aria-label={localized["sequencer-panel"]}
      data-sequence-row
      className={cn(
        "relative z-20 m-0 flex min-w-0 flex-wrap items-end gap-x-2.5 gap-y-2 border-0 border-b border-divider border-solid bg-background-dark pt-1.5 pr-3.5 pb-2.5 pl-4",
        "[&_[data-live=true]]:[--midiseq-button-active-bg:var(--midiseq-envelope)] [&_[data-live=true]]:[--midiseq-toggle-active:var(--midiseq-envelope)]",
        COMPACT_ALL,
        className,
      )}
    >
      {/* its steps */}
      {/* steps past the size are kept, and come back as it grows */}
      <StripControl
        label={localized["sequencer-size"]}
        target={target("size")}
        sheet={false}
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

      <StripControl
        label={localized["sequencer-pace"]}
        target={target("pace")}
        sheet={false}
        className="w-[6rem]"
      >
        {(shown) => (
          <ComboBox
            aria-label={localized["sequencer-pace"]}
            withIcon
            value={shown(settings.pace)}
            options={PACE_OPTIONS}
            onChange={(pace) => editSequencer({ pace })}
          />
        )}
      </StripControl>

      {/* the way it goes as glyphs, the one chosen named over them */}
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
        sheet={false}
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

      {/* a custom loop brings its end in beside it */}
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
        sheet={false}
      >
        <div className="flex items-center gap-1">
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
                  Math.min(settings.loop.end, maxStepIndex(settings.size)) + 1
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

      <Rule hidden={wraps} />

      {/* its pitch: two selects, each with a gear of its own, offering the
          scales a modulation can reach, those found in the notes at the
          head of the names; and the wand, which takes the best of them */}
      <StripRow label={localized["sequencer-scale"]} sheet={false}>
        <div className="flex min-w-0 items-center gap-1">
          <ScaleSelects
            scale={shownScale}
            onScale={editScale}
            choices={SEQUENCER_SCALE_CHOICES}
            detected={detected}
            wrap={(part, select) => {
              const shown = part === "tonic" ? tonicShown : nameShown
              return (
                <ModulatedControl
                  target={target(part)}
                  live={shown.showing !== undefined}
                  control={shown.control}
                  className={part === "tonic" ? "flex-none" : "w-[6rem]"}
                >
                  {select}
                </ModulatedControl>
              )
            }}
          />
          <IconButton
            aria-label={localized["sequencer-scale-detect"]}
            title={
              best
                ? localized["sequencer-scale-detect"]
                : localized["sequencer-scale-no-notes"]
            }
            disabled={!best}
            className="h-7 w-7 bg-background-secondary"
            onClick={detect}
          >
            <AutoFixIcon size={16} />
          </IconButton>
        </div>
      </StripRow>

      <StripControl
        label={localized["sequencer-transpose-amt"]}
        target={target("transposeAmt")}
        sheet={false}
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
        sheet={false}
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

      {/* The strip's far end, one element whichever it holds: the two set
          once in a row where they fit, otherwise the ⋯ button, at the end
          of the last line. */}
      <div
        className={cn("flex flex-none items-end", !inline && "ml-auto")}
        data-row-end
      >
        {inline ? (
          <div className="flex items-end gap-x-2.5" data-row-set-once>
            <Rule hidden={false} />
            {setOnce(false)}
          </div>
        ) : (
          <IconButton
            data-row-more
            aria-label={localized["sequencer-row-more"]}
            title={localized["sequencer-row-more"]}
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
            active={moreOpen}
            className={cn(
              "h-7 w-7",
              moreOpen ? "bg-theme text-on-surface" : "bg-background-secondary",
            )}
            // a press on it while the panel is open is the panel's to
            // close, not a press elsewhere that closes it only for the
            // click to reopen it
            onPointerDown={(event) => {
              if (moreOpen) event.stopPropagation()
            }}
            onClick={() => setMoreOpen(!moreOpen)}
          >
            <DotsHorizontalIcon size={16} aria-hidden="true" />
          </IconButton>
        )}
      </div>
      {!inline && moreOpen && (
        <MorePanel
          label={localized["sequencer-row-more-panel"]}
          onClose={(refocus) => {
            setMoreOpen(false)
            if (refocus) {
              strip.current
                ?.querySelector<HTMLElement>("[data-row-more]")
                ?.focus()
            }
          }}
        >
          {setOnce(true)}
        </MorePanel>
      )}
    </fieldset>
  )
}

/**
 * The controls the row folded away, in a small panel under its ⋯ at the
 * row's right: a row each, its name then its control, as a sheet has them,
 * gears and all. A press outside it, or Escape, closes it; Escape gives the
 * focus back to ⋯.
 */
const MorePanel: FC<{
  label: string
  onClose: (refocus: boolean) => void
  children: ReactNode
}> = ({ label, onClose, children }) => {
  const panel = useRef<HTMLDivElement>(null)
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (!panel.current?.contains(event.target as Node)) {
        close.current(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      // a popover opened from the panel, a gear's, closes first
      if (
        event.key === "Escape" &&
        !event.defaultPrevented &&
        panel.current?.querySelector("[role='dialog']") === null
      ) {
        close.current(true)
      }
    }
    window.addEventListener("pointerdown", onPointerDown)
    window.addEventListener("keydown", onKeyDown)
    return () => {
      window.removeEventListener("pointerdown", onPointerDown)
      window.removeEventListener("keydown", onKeyDown)
    }
  }, [])
  return (
    <div
      ref={panel}
      role="dialog"
      aria-label={label}
      className="ds-popover absolute top-full right-3.5 z-30 mt-1 box-border flex w-[16.5rem] flex-col border px-3 py-1 [&>div+div]:border-t [&>div+div]:border-divider [&>div+div]:border-solid [&>div]:min-h-[2.4rem] [&>div]:grid-cols-[minmax(0,1fr)_auto]"
    >
      {children}
    </div>
  )
}
