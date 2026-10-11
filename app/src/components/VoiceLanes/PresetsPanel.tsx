import { MAX_PATTERN_LENGTH, PatternTransform, VoiceIndex } from "@midiseq/core"
import AutoFixIcon from "mdi-react/AutoFixIcon"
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
import { usePatchSelector } from "../../hooks/usePatch"
import { usePresetPreview } from "../../hooks/useSequencerView"
import { useFormat, useLocalization } from "../../localize/useLocalization"
import { STRIP_LABEL, StripRow, useStripPanelDismiss } from "../Strip/Strip"
import { Button, ButtonGroup, IconButton } from "../ui/Button"
import { cn } from "../ui/cn"
import { Stepper } from "../ui/Stepper"
import { PRESET_LIST_HEIGHT, PresetList } from "./PresetList"
import { PatternReading, presetName, readPattern } from "./presets"
import { placePanel } from "./presetsPlacement"

// the transforms in the Edit bar, and the two that set every dot after them
const EDITS: readonly PatternTransform[] = [
  "reverse",
  "invert",
  "mirror",
  "double",
  "halve",
  "random",
]
const SWITCHES: readonly PatternTransform[] = ["clear", "fill"]

// a stepper of the panel's, as wide as the strip's Pattern
const STEPPER = "grid w-[5.5rem] min-w-0"

// the narrowest the panel gets
const MIN_WIDTH = 240

// The panel goes in the top layer where the browser has one; elsewhere, as
// in jsdom, a popover is only ever hidden.
const POPOVER =
  typeof HTMLElement !== "undefined" && "showPopover" in HTMLElement.prototype
    ? "manual"
    : undefined

/**
 * The wand that leads the open voice's strip, with no name drawn over it
 * (Presets is its tooltip and what it is read out as), and opens the
 * Presets panel; lit while it is open. A press on it while the panel is
 * open is the panel's to close, not a press elsewhere that closes
 * it only for the click to reopen it.
 */
export const PresetsWand: FC<{
  label: string
  /** the panel's id, while it is open */
  controls?: string
  open: boolean
  onToggle: () => void
}> = ({ label, open, controls, onToggle }) => (
  <IconButton
    data-presets-wand
    aria-label={label}
    title={label}
    aria-haspopup="dialog"
    aria-expanded={open}
    aria-controls={open ? controls : undefined}
    active={open}
    className={cn(
      "h-7 w-7",
      open ? "bg-voice text-on-surface" : "bg-background-secondary",
    )}
    onPointerDown={(event) => {
      if (open) event.stopPropagation()
    }}
    onClick={onToggle}
  >
    <AutoFixIcon size={16} aria-hidden="true" />
  </IconButton>
)

/**
 * The open voice's Presets panel: hung below its card, its left edge on the
 * wand (`anchor`), so the card's dots stay in view while it changes them;
 * standing on the card's top instead where it doesn't fit below and there
 * is more room above (see placePanel), its list scrolling where it fits on
 * neither side. At the top, the named rhythms under Percussion and Melody
 * (PresetList), the one the dots are checked and named beside Preset, or
 * Custom; the one looked at is drawn on the card's dots until it is chosen.
 * Below it the Euclidean steppers, Hits, Length and Rotate, which redraw
 * the dots as E(hits, length) turned as soon as one changes; then the
 * voice's own pace (`pace`, the strip's control), and the edits that
 * reshape what is there. A footer says what the dots are, and how many of
 * them one step reaches (`reach`). Nothing has an Apply: each change lands
 * at once and is one undo, a held stepper's run one too. A press outside,
 * or Escape, closes it; Escape gives the wand the focus.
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
  const panel = useRef<HTMLDivElement>(null)
  useStripPanelDismiss(panel, onClose)
  const { reading, redraw } = useEuclid(voiceIndex)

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
  // is chosen or looked away from, and not once the panel has gone.
  const [, setPreview] = usePresetPreview()
  const preview = (id: string | null) =>
    setPreview(id === null ? null : { voice: voiceIndex, id })
  useEffect(() => () => setPreview(null), [setPreview])
  const presetLabel = useId()

  return (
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
      <div className="flex flex-wrap items-baseline justify-between gap-x-strip">
        <div aria-hidden className={cn(STRIP_LABEL, "font-semibold")}>
          {format("sequencer-presets-of", { voice: voiceIndex + 1 })}
        </div>
        {/* the rhythm the dots are, or Custom: what the list is named by */}
        <div className="flex items-baseline gap-group">
          <span id={presetLabel} className={STRIP_LABEL}>
            {localized["sequencer-preset"]}
          </span>
          <span data-preset-current className="text-small text-fg-secondary">
            {reading.preset
              ? presetName(localized, reading.preset)
              : localized["sequencer-preset-custom"]}
          </span>
        </div>
      </div>
      <PresetList
        selected={reading.preset?.id}
        labelledBy={presetLabel}
        listRef={list}
        onPreview={preview}
        onChoose={(preset) => editor.applyRhythmPreset(voiceIndex, preset)}
      />
      <div className="flex flex-wrap items-end gap-strip">
        <div className="flex items-end gap-strip">
          <EuclidSteppers reading={reading} redraw={redraw} />
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-strip">
        {pace}
        <StripRow label={localized["sequencer-pattern-edit"]}>
          <PatternEdits voiceIndex={voiceIndex} />
        </StripRow>
      </div>
      <PresetsFoot reading={reading} reach={reach} />
    </div>
  )
}

type EuclidChange = { hits?: number; length?: number; rotate?: number }

/**
 * What a voice's dots are (readPattern), and how the Euclidean steppers
 * redraw them: as E(hits, length) turned, each change one undo, a held
 * stepper's run one too, the turn they last drew kept to count on from.
 */
export const useEuclid = (voiceIndex: VoiceIndex) => {
  const voice = usePatchSelector(
    (patch) => patch.voices[voiceIndex],
    [voiceIndex],
  )
  const editor = usePatchEditor()
  const turned = useRef<number | undefined>(undefined)
  const reading = readPattern(voice, turned.current)
  const redraw = (change: keyof EuclidChange, next: EuclidChange) => {
    const size = next.length ?? reading.length
    const turn = Math.min(next.rotate ?? reading.rotate, Math.max(0, size - 1))
    turned.current = turn
    editor.setEuclidean(
      voiceIndex,
      Math.min(next.hits ?? reading.hits, size),
      size,
      turn,
      `euclid-${change}-${voiceIndex}`,
    )
  }
  return { reading, redraw }
}

/**
 * Hits, Length and Rotate: under their names in the panel, or rows of a
 * phone's `sheet`, their buttons 44 px there.
 */
export const EuclidSteppers: FC<{
  reading: PatternReading
  redraw: ReturnType<typeof useEuclid>["redraw"]
  sheet?: boolean
}> = ({ reading, redraw, sheet = false }) => {
  const localized = useLocalization()
  const { hits, length, rotate } = reading
  const label = (name: string) =>
    // in the panel the first names the three
    !sheet && name === localized["sequencer-euclid-hits"]
      ? `${localized["sequencer-euclid"]} · ${name}`
      : name
  const stepper = (
    name: string,
    value: number,
    min: number,
    max: number,
    change: keyof EuclidChange,
  ) => (
    <StripRow key={change} label={label(name)} sheet={sheet}>
      <div className={sheet ? "grid w-44 min-w-0" : STEPPER}>
        <Stepper
          label={name}
          value={value}
          min={min}
          max={max}
          onChange={(next) => redraw(change, { [change]: next })}
        />
      </div>
    </StripRow>
  )
  return (
    <>
      {stepper(localized["sequencer-euclid-hits"], hits, 0, length, "hits")}
      {stepper(
        localized["sequencer-euclid-length"],
        length,
        1,
        MAX_PATTERN_LENGTH,
        "length",
      )}
      {stepper(
        localized["sequencer-euclid-rotate"],
        rotate,
        0,
        Math.max(0, length - 1),
        "rotate",
      )}
    </>
  )
}

/**
 * The edits that reshape what is there, each one undo: two bars in the
 * panel; in a phone's `sheet`, one bar that wraps, every button 44 px tall.
 */
export const PatternEdits: FC<{ voiceIndex: VoiceIndex; sheet?: boolean }> = ({
  voiceIndex,
  sheet = false,
}) => {
  const editor = usePatchEditor()
  const localized = useLocalization()
  const edit = (kind: PatternTransform) => (
    <Button
      key={kind}
      size="sm"
      className={cn(
        "justify-center",
        // four to a row on a 375 px phone
        sheet && "h-11 min-w-0 flex-[1_1_4.5rem] rounded-[10px] px-1",
      )}
      onClick={() => editor.transformPattern(voiceIndex, kind)}
    >
      {localized[`sequencer-pattern-${kind}`]}
    </Button>
  )
  if (sheet) {
    return (
      // biome-ignore lint/a11y/useSemanticElements: a fieldset would take the sheet's bar layout, which is one row
      <div
        role="group"
        aria-label={localized["sequencer-pattern-edit"]}
        data-pattern-edits
        className="flex flex-wrap gap-label"
      >
        {[...EDITS, ...SWITCHES].map(edit)}
      </div>
    )
  }
  return (
    <div className="flex flex-wrap gap-group">
      <ButtonGroup aria-label={localized["sequencer-pattern-edit"]}>
        {EDITS.map(edit)}
      </ButtonGroup>
      <ButtonGroup aria-label={localized["sequencer-pattern-switch"]}>
        {SWITCHES.map(edit)}
      </ButtonGroup>
    </div>
  )
}

/**
 * What the dots are, read out as a stepper or an edit changes them, and how
 * many of them one step reaches (`reach`).
 */
export const PresetsFoot: FC<{ reading: PatternReading; reach: number }> = ({
  reading,
  reach,
}) => {
  const localized = useLocalization()
  const format = useFormat()
  const { hits, length, rotate } = reading
  const dotsOn = format("sequencer-presets-dots-on", { on: hits, length })
  const euclid =
    rotate === 0
      ? format("sequencer-presets-euclid", { hits, length })
      : format("sequencer-presets-euclid-rotated", { hits, length, rotate })
  const named = reading.preset && (
    <b className="font-medium text-fg-secondary">
      {presetName(localized, reading.preset)}
    </b>
  )
  return (
    <div
      data-presets-foot
      className="flex flex-wrap justify-between gap-x-strip text-tiny text-fg-tertiary"
    >
      <span aria-live="polite">
        {reading.euclidean ? (
          <>
            {euclid}
            {named && <> · {named}</>}
          </>
        ) : named ? (
          <>
            {dotsOn} · {named}
          </>
        ) : (
          `${dotsOn} · ${localized["sequencer-presets-not-euclidean"]}`
        )}
      </span>
      <span>
        {reach >= length
          ? format("sequencer-presets-reach-all", { length })
          : format("sequencer-presets-reach", { reach, length })}
      </span>
    </div>
  )
}
