import {
  MAX_STEPS,
  maxStepIndex,
  NOTES_PER_STEP,
  SCALE_FITS,
  stepCount,
} from "@midiseq/core"
import { FC, ReactNode, useRef, useState } from "react"
import { usePatchEditor } from "../../actions/patch"
import { useFormat, useLocalization } from "../../localize/useLocalization"
import { SEQUENCER_SCALE_CHOICES, scaleLabel } from "../../theory/scales"
import { ModulatedControl } from "../Modulation/ModulatedField"
import { ScaleGuesses, ScaleSelects } from "../Scale/ScalePicker"
import { Sheet } from "../Sheet/Sheet"
import {
  Choices,
  STRIP_LABEL,
  STRIP_NAMED,
  STRIP_SHEET,
  STRIP_SHEET_LABEL,
  STRIP_SHEET_ROW,
  StripControl,
  StripRow,
} from "../Strip/Strip"
import { IconButton } from "../ui/Button"
import { ComboBox } from "../ui/ComboBox"
import { cn } from "../ui/cn"
import { DirectionIcon } from "../ui/icons"
import { AutoFixIcon, ChevronUpIcon } from "../ui/mdi"
import { PaceIcon, paceLabel, paceOptions } from "../ui/PaceIcon"
import { Stepper } from "../ui/Stepper"
import { Toggle } from "../ui/Toggle"
import { COMPACT_ALL, LIVE_IN_ENVELOPE } from "./SequenceRow"
import {
  DIRECTIONS,
  LOOP_MODES,
  SequencerSettings,
  sequencerTarget as target,
  useSequencerSettings,
} from "./useSequencerSettings"

// a transpose as the summary has it: +7, −3, 0
const signed = (amount: number) =>
  amount > 0 ? `+${amount}` : amount < 0 ? `−${-amount}` : "0"

/** One of the settings the summary names, its glyph and words together. */
const Part: FC<{ children: ReactNode }> = ({ children }) => (
  <span className="flex flex-none items-center gap-label">{children}</span>
)

/** What the summary has between the settings it names. */
const Dot: FC = () => (
  <i aria-hidden className="flex-none text-fg-tertiary not-italic">
    ·
  </i>
)

// On the narrowest phones a row whose control wants the width — the scale's
// selects, or a bar of named buttons, French's "Personnalisée" or "Ignorer"
// among them — has its name over it, the control across the sheet.
const STACKS =
  "max-[24rem]:grid-cols-1 max-[24rem]:gap-group max-[24rem]:pt-label max-[24rem]:pb-label"

/** A hairline between the sheet's groups, as the row has between its. */
const Rule: FC = () => (
  <hr
    aria-hidden
    className="mx-0 my-label h-px flex-none border-0 bg-divider"
  />
)

/**
 * The sequencer's settings on a phone, where the grid has the width to
 * itself: one line over the grid, 56 px tall and one target all of it,
 * saying what they are set to — size, pace, direction, loop, scale and
 * transpose — that opens the Sequence sheet, every setting the sequence row
 * has, in rows.
 */
export const SequenceSummary: FC = () => {
  const sequencer = useSequencerSettings()
  const { settings } = sequencer
  const localized = useLocalization()
  const format = useFormat()
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)

  const loop =
    settings.loop.mode === "recorded"
      ? localized["sequencer-loop-recorded-short"]
      : settings.loop.mode === "all"
        ? localized["sequencer-loop-all"]
        : // a custom loop as the steps it plays, its end kept past a
          // smaller grid as its last step
          `1–${Math.min(settings.loop.end, maxStepIndex(settings.size)) + 1}`
  const scale =
    settings.scale === null
      ? localized["sequencer-scale-chromatic"]
      : scaleLabel(settings.scale, format)
  const transpose = signed(settings.transposeAmt)
  const steps = format("sequencer-steps-count", { count: settings.size })
  return (
    <>
      <button
        ref={button}
        type="button"
        data-sequence-summary
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={format("sequencer-sequence-open", {
          steps,
          pace: paceLabel(format, settings.pace),
          direction: localized[`sequencer-direction-${settings.direction}`],
          loop:
            settings.loop.mode === "custom"
              ? `${localized["sequencer-loop-custom"]} ${loop}`
              : localized[`sequencer-loop-${settings.loop.mode}`],
          scale,
          transpose,
        })}
        className="box-border flex min-h-14 w-full flex-none items-center gap-strip border-b border-divider bg-background-dark py-group pe-strip ps-panel text-start hover:bg-highlight focus-visible:-outline-offset-2"
        onClick={() => setOpen(true)}
      >
        <span className={cn("min-w-0 flex-1", STRIP_NAMED)}>
          <small className={STRIP_LABEL}>
            {localized["sequencer-sequence"]}
          </small>
          {/* closer set on the narrowest phones, for more of the scale */}
          <span className="flex min-w-0 items-center gap-group overflow-hidden max-[24rem]:gap-label whitespace-nowrap font-mono text-small text-fg">
            <Part>{settings.size}</Part>
            <Dot />
            <Part>
              <PaceIcon pace={settings.pace} style={{ fontSize: "1.25rem" }} />
              {paceLabel(format, settings.pace)}
            </Part>
            <Dot />
            <Part>
              <DirectionIcon direction={settings.direction} size={14} />
            </Part>
            <Dot />
            <Part>{loop}</Part>
            <Dot />
            {/* where the line runs out of room, the scale's name gives way */}
            <span className="min-w-0 truncate">{scale}</span>
            <Dot />
            <Part>{transpose}</Part>
          </span>
        </span>
        <span className="flex size-11 flex-none items-center max-[24rem]:w-9 justify-center rounded-[10px] bg-background-secondary text-fg-secondary">
          <ChevronUpIcon size={18} aria-hidden="true" />
        </span>
      </button>
      {open && (
        <SequenceSheet
          sequencer={sequencer}
          summary={format("sequencer-sequence-sheet-summary", {
            steps,
            scale,
            transpose,
          })}
          onClose={() => {
            setOpen(false)
            button.current?.focus({ preventScroll: true })
          }}
        />
      )}
    </>
  )
}

/**
 * The sequencer's settings in a phone's sheet, a row each as the dot
 * options sheet has them, 44 px controls beside their names, in the
 * sequence row's order and groups: its steps (size, pace, direction as six
 * glyphs, the one chosen named under its name, and loop, a custom loop
 * bringing its end in under it); its pitch (the scale's tonic and name and
 * the wand, the scales found in the notes as chips under them, transpose,
 * recording fit); and the two set once and left (step notes, sync voices).
 * Every setting a CC can drive has its gear at its control's corner, and
 * shows a step's value in the envelopes' colour while one drives it.
 */
const SequenceSheet: FC<{
  sequencer: SequencerSettings
  summary: string
  onClose: () => void
}> = ({ sequencer, summary, onClose }) => {
  const { settings, shownScale, tonicShown, nameShown, guesses, best, detect } =
    sequencer
  const { editSequencer, editScale } = usePatchEditor()
  const localized = useLocalization()
  const format = useFormat()
  return (
    <Sheet
      label={localized["sequencer-sequence-sheet"]}
      title={localized["sequencer-sequence"]}
      summary={summary}
      closeLabel={localized["sequencer-sequence-close"]}
      onClose={onClose}
      data-sheet="sequence"
    >
      <fieldset
        aria-label={localized["sequencer-panel"]}
        data-sequence-sheet
        className={cn(
          "relative z-[5] m-0 flex min-w-0 border-0",
          STRIP_SHEET,
          LIVE_IN_ENVELOPE,
          COMPACT_ALL,
          // on the narrowest phones a bar's named buttons each as wide as
          // their names need, not shares of the width, so the longest fit
          "max-[24rem]:[&_fieldset>button[data-size=sm]]:flex-auto max-[24rem]:[&_fieldset>button[data-size=sm]]:px-1.5",
        )}
      >
        {/* its steps */}
        {/* steps past the size are kept, and come back as it grows */}
        <StripControl
          label={localized["sequencer-size"]}
          target={target("size")}
          sheet
          className="w-44"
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
          sheet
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

        {/* the way it goes as glyphs, the one chosen named under its name */}
        <StripControl
          label={(shown) => (
            <>
              {localized["sequencer-direction"]}
              <small className="mt-bar block text-tiny text-fg-tertiary">
                {localized[`sequencer-direction-${shown(settings.direction)}`]}
              </small>
            </>
          )}
          target={target("direction")}
          sheet
        >
          {(shown) => (
            <Choices
              label={localized["sequencer-direction"]}
              value={shown(settings.direction)}
              options={DIRECTIONS.map((value) => ({
                value,
                text: localized[`sequencer-direction-${value}`],
                icon: <DirectionIcon direction={value} size={18} />,
              }))}
              onPick={(direction) => editSequencer({ direction })}
            />
          )}
        </StripControl>

        <StripControl
          label={localized["sequencer-loop"]}
          target={target("loop")}
          sheet
          rowClassName={STACKS}
        >
          {(shown) => (
            <Choices
              label={localized["sequencer-loop"]}
              value={shown(settings.loop.mode)}
              options={LOOP_MODES.map((value) => ({
                value,
                text: localized[`sequencer-loop-${value}`],
              }))}
              onPick={(mode) =>
                editSequencer({ loop: { ...settings.loop, mode } })
              }
            />
          )}
        </StripControl>

        {/* a custom loop brings its end in under it */}
        {settings.loop.mode === "custom" && (
          <StripRow label={localized["sequencer-loop-end"]} sheet>
            <div className="grid w-44 min-w-0">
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
          </StripRow>
        )}

        <Rule />

        {/* its pitch: two selects, each with a gear of its own, offering the
            scales a modulation can reach, and the wand, which takes the best
            of those found in the notes; they are chips under them */}
        <div className={cn(STRIP_SHEET_ROW, STACKS)}>
          <span aria-hidden className={STRIP_SHEET_LABEL}>
            {localized["sequencer-scale"]}
          </span>
          <div className="flex min-w-0 items-center gap-group [&>[data-detect]]:size-11">
            <ScaleSelects
              className="flex-1"
              scale={shownScale}
              onScale={editScale}
              choices={SEQUENCER_SCALE_CHOICES}
              wrap={(part, select) => {
                const shown = part === "tonic" ? tonicShown : nameShown
                return (
                  <ModulatedControl
                    target={target(part)}
                    live={shown.showing !== undefined}
                    control={shown.control}
                    className={
                      part === "tonic"
                        ? "w-16 flex-none [&_.ds-combobox]:w-full"
                        : "min-w-0 flex-1"
                    }
                    // its gear left of it would sit on the tonic (2.5.8)
                    beside={part !== "tonic"}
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
              data-detect
              className="rounded-[10px] bg-background-secondary"
              onClick={detect}
            >
              <AutoFixIcon size={18} />
            </IconButton>
          </div>
        </div>
        <ScaleGuesses
          className="pb-group ps-[calc(6.5rem+var(--midiseq-space-strip))] max-[24rem]:ps-0 [&>button]:h-8 [&>button]:rounded-full [&>button]:px-3"
          guesses={guesses}
          scale={settings.scale}
          onScale={editScale}
        />

        <StripControl
          label={localized["sequencer-transpose-amt"]}
          target={target("transposeAmt")}
          sheet
          className="w-44"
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
          sheet
          rowClassName={STACKS}
        >
          {(shown) => (
            <Choices
              label={localized["sequencer-record-fit"]}
              value={shown(settings.transposeFit)}
              options={SCALE_FITS.map((fit) => ({
                value: fit,
                text: localized[`sequencer-scale-fit-${fit}`],
              }))}
              onPick={(transposeFit) => editSequencer({ transposeFit })}
            />
          )}
        </StripControl>

        <Rule />

        {/* the two set once and left */}
        <StripControl
          label={localized["sequencer-max-notes"]}
          target={target("maxNotesPerStep")}
          sheet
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
          sheet
          className="justify-self-start"
        >
          {(shown) => (
            // as tall as the other rows' controls, and as wide as the switch
            // drawn bigger, so the gear is at its corner
            <span className="flex h-11 w-12 items-center">
              <Toggle
                label={localized["sequencer-sync-voices"]}
                checked={shown(settings.syncVoices)}
                onChange={(syncVoices) => editSequencer({ syncVoices })}
              />
            </span>
          )}
        </StripControl>
      </fieldset>
    </Sheet>
  )
}
