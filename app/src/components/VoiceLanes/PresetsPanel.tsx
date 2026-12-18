import { VoiceIndex } from "@midiseq/core"
import {
  CSSProperties,
  FC,
  ReactNode,
  RefObject,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react"
import { flushSync } from "react-dom"
import { usePatchEditor } from "../../actions/patch"
import { useFeatureOpen } from "../../hooks/useFeatureOpen"
import {
  usePresetPreview,
  useSelectedDotsOf,
} from "../../hooks/useSequencerView"
import { useFormat, useLocalization } from "../../localize/useLocalization"
import { GearBlocksContext } from "../Modulation/ModulationButton"
import { STRIP_LABEL, StripRow, useStripPanelDismiss } from "../Strip/Strip"
import { cn } from "../ui/cn"
import { canStartBox } from "./dotSelection"
import { PRESET_LIST_HEIGHT, PresetList } from "./PresetList"
import {
  EuclidSteppers,
  PatternEdits,
  PresetsFoot,
  PresetsNotes,
  SavePreset,
  useEuclid,
  usePatternAutomation,
  useShownPreset,
} from "./PresetsControls"
import { placePanel } from "./presetsPlacement"

// the narrowest the panel gets
const MIN_WIDTH = 240

// The panel goes in the top layer where the browser has one; elsewhere, as
// in jsdom, a popover is only ever hidden.
const POPOVER =
  typeof HTMLElement !== "undefined" && "showPopover" in HTMLElement.prototype
    ? "manual"
    : undefined

/**
 * The open voice's Presets panel: hung below its card, its left edge on the
 * wand (`anchor`), so the card's dots stay in view while it changes them;
 * standing on the card's top instead where it doesn't fit below and there
 * is more room above (see placePanel), its list scrolling where it fits on
 * neither side. At the top, the named rhythms under Percussion and Melody,
 * and the patch's own under Custom (PresetList), the one the dots are
 * checked and named beside Preset, or Custom; the one looked at is drawn on
 * the card's dots until it is chosen. Preset, Hits, Length, Rotate
 * and Pace each have a gear, so a CC can drive them per step
 * (rhythmModulation.ts says how a step plays them): Preset's on the list's
 * row pointed at or lit.
 * Below it the Euclidean steppers, Hits, Length and Rotate, which redraw
 * the dots as E(hits, length) turned as soon as one changes, and at their
 * row's right end the button that saves the dots as a custom preset
 * (SavePreset); then the
 * voice's own pace (`pace`, the strip's control), and the edits that
 * reshape what is there. A footer says what the dots are, and how many of
 * them one step reaches (`reach`). Nothing has an Apply: each change lands
 * at once and is one undo, a held stepper's run one too. With some of the
 * voice's dots selected (#310), a preset and the edits act on those alone,
 * as a note at the top says; a press on the voice's dots, to select them,
 * leaves it open. While the voice's pattern is automated, a note says which
 * gears that turns off (usePatternAutomation). A press anywhere else, or
 * Escape, closes it; Escape gives the wand the focus.
 */
export const PresetsPanel: FC<{
  voiceIndex: VoiceIndex
  reach: number
  pace: ReactNode
  id?: string
  anchor: RefObject<HTMLElement | null>
  onClose: (refocus: boolean) => void
}> = ({ id, voiceIndex, reach, pace, anchor, onClose }) => {
  const editor = usePatchEditor()
  const localized = useLocalization()
  const format = useFormat()
  useFeatureOpen("rhythm_presets")
  const panel = useRef<HTMLDivElement>(null)
  // A press on the voice's dots, or anywhere in its lane but a control,
  // leaves it open: either may start a box selecting dots for it.
  useStripPanelDismiss(
    panel,
    onClose,
    (target) =>
      target.closest(`[data-dot-row="${voiceIndex}"]`) !== null ||
      (target.closest(`[data-lane="${voiceIndex}"]`) !== null &&
        canStartBox(target)),
  )
  const { reading, redraw } = useEuclid(voiceIndex)
  const shownPreset = useShownPreset(voiceIndex, reading)

  // Under the card's ring, or over it, from the wand, no wider than the
  // lanes leave room for; following them as the page scrolls. In the top
  // layer, over the lanes' stacking context and what comes after it (the
  // velocity tabs, the roll), as a combo box's list is, and still in the
  // strip's tree, for its theme and the presses it counts as its own.
  const [place, setPlace] = useState<CSSProperties>({})
  const list = useRef<HTMLDivElement>(null)
  const update = useRef(() => {})
  update.current = () => {
    const wand = anchor.current
    const box = panel.current
    if (!wand || !box) {
      return
    }
    const card = wand.closest("[data-lane]")
    const ring = card?.querySelector("[data-frame='ring']") ?? card ?? wand
    const lanes = wand.closest("section") ?? document.body
    const left = Math.round(wand.getBoundingClientRect().left)
    const maxWidth = Math.max(
      MIN_WIDTH,
      Math.round(lanes.getBoundingClientRect().right) - left,
    )
    // as tall as the panel would be with its list at its full height,
    // however short the room it has now squeezes the list (or the panel)
    const shown = list.current
    const need =
      box.scrollHeight +
      (box.offsetHeight - box.clientHeight) -
      (shown?.clientHeight ?? 0) +
      Math.min(shown?.scrollHeight ?? 0, PRESET_LIST_HEIGHT)
    const edges = ring.getBoundingClientRect()
    const placed = placePanel({
      cardTop: edges.top,
      cardBottom: edges.bottom,
      viewport: window.innerHeight,
      need,
    })
    const next: CSSProperties = {
      left,
      maxWidth,
      maxHeight: Math.round(placed.maxHeight),
      ...(placed.side === "below"
        ? { top: Math.round(placed.top) }
        : { bottom: Math.round(placed.bottom) }),
    }
    if (
      (["left", "maxWidth", "maxHeight", "top", "bottom"] as const).some(
        (key) => next[key] !== place[key],
      )
    ) {
      setPlace(next)
    }
  }
  // again after every edit, which may have the card's strip wrap
  useLayoutEffect(() => update.current())
  // A scroll or a resize moves it at once, before a gear's modulation
  // popover in it, listening after it, follows its gear.
  useLayoutEffect(() => {
    panel.current?.showPopover?.()
    const onScroll = (event: Event) => {
      if (!panel.current?.contains(event.target as Node)) {
        flushSync(() => update.current())
      }
    }
    const onResize = () => flushSync(() => update.current())
    window.addEventListener("scroll", onScroll, true)
    window.addEventListener("resize", onResize)
    return () => {
      window.removeEventListener("scroll", onScroll, true)
      window.removeEventListener("resize", onResize)
    }
  }, [])

  // The preset looked at in the list is shown on the card's dots until it
  // is chosen or looked away from, and not once the panel has gone; with
  // dots selected, on those alone, where choosing it puts it (#310).
  const [, setPreview] = usePresetPreview()
  const dots = useSelectedDotsOf(voiceIndex)
  const preview = (id: string | null) =>
    setPreview(id === null ? null : { voice: voiceIndex, id, dots })
  useEffect(() => () => setPreview(null), [setPreview])
  const presetLabel = useId()
  const { automated, noteId, blocks } = usePatternAutomation(voiceIndex)

  return (
    <GearBlocksContext.Provider value={blocks}>
      <div
        ref={panel}
        id={id}
        role="dialog"
        aria-label={format("sequencer-presets-of", { voice: voiceIndex + 1 })}
        data-presets-panel
        popover={POPOVER}
        className="ds-popover fixed inset-auto z-30 m-0 box-border flex w-max flex-col gap-strip overflow-y-auto border px-strip py-strip text-fg shadow-[0_1rem_3rem_var(--midiseq-shadow)] [&>*:not([data-presets-list])]:flex-none"
        style={place}
      >
        {/* The header and the list are one field, Preset, as a select is:
          while a playing step drives the preset both show the step's, in
          the envelopes' colour, and the voice's own again while either is
          pointed at. `contents`, so the two stay the panel's own rows and
          the list the one that shrinks. */}
        <div {...shownPreset.control} className="group/control contents">
          <div className="flex flex-none flex-wrap items-baseline justify-between gap-x-strip">
            <div aria-hidden className={cn(STRIP_LABEL, "font-semibold")}>
              {format("sequencer-presets-of", { voice: voiceIndex + 1 })}
            </div>
            {/* the rhythm the dots are, or Custom: what the list is named by */}
            <div className="flex items-baseline gap-group">
              <span id={presetLabel} className={STRIP_LABEL}>
                {localized["sequencer-preset"]}
              </span>
              <span
                data-preset-current
                data-live={shownPreset.live}
                className={cn(
                  "text-small",
                  shownPreset.live ? "text-envelope" : "text-fg-secondary",
                )}
              >
                {shownPreset.name}
              </span>
            </div>
          </div>
          <PresetsNotes
            voiceIndex={voiceIndex}
            automated={automated}
            noteId={noteId}
            part="selection"
          />
          {/* Preset's gear is on the list's rows, the one pointed at or lit */}
          <PresetList
            voiceIndex={voiceIndex}
            selected={shownPreset.selected}
            live={shownPreset.live}
            labelledBy={presetLabel}
            listRef={list}
            onPreview={preview}
            onChoose={(preset) =>
              editor.applyRhythmPreset(voiceIndex, preset, dots)
            }
          />
        </div>
        <PresetsNotes
          voiceIndex={voiceIndex}
          automated={automated}
          noteId={noteId}
          part="automation"
        />
        <div className="flex flex-wrap items-end gap-strip">
          <div className="flex items-end gap-strip">
            <EuclidSteppers
              voiceIndex={voiceIndex}
              reading={reading}
              redraw={redraw}
            />
          </div>
          {/* at the row's right end (SavePreset) */}
          <SavePreset voiceIndex={voiceIndex} />
        </div>
        <div className="flex flex-wrap items-end gap-strip">
          {pace}
          <StripRow label={localized["sequencer-pattern-edit"]}>
            <PatternEdits voiceIndex={voiceIndex} />
          </StripRow>
        </div>
        <PresetsFoot reading={reading} reach={reach} />
      </div>
    </GearBlocksContext.Provider>
  )
}
