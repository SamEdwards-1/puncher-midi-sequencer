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
import { presetName, readPattern } from "./presets"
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
  const voice = usePatchSelector(
    (patch) => patch.voices[voiceIndex],
    [voiceIndex],
  )
  const editor = usePatchEditor()
  const localized = useLocalization()
  const format = useFormat()
  const panel = useRef<HTMLDivElement>(null)
  useStripPanelDismiss(panel, onClose)
  // the turn the steppers last drew, to keep counting on from
  const turned = useRef<number | undefined>(undefined)
  const reading = readPattern(voice, turned.current)
  const { hits, length, rotate } = reading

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

  const redraw = (
    change: "hits" | "length" | "rotate",
    next: { hits?: number; length?: number; rotate?: number },
  ) => {
    const size = next.length ?? length
    const turn = Math.min(next.rotate ?? rotate, Math.max(0, size - 1))
    turned.current = turn
    editor.setEuclidean(
      voiceIndex,
      Math.min(next.hits ?? hits, size),
      size,
      turn,
      `euclid-${change}-${voiceIndex}`,
    )
  }

  // The preset looked at in the list is shown on the card's dots until it
  // is chosen or looked away from, and not once the panel has gone.
  const [, setPreview] = usePresetPreview()
  const preview = (id: string | null) =>
    setPreview(id === null ? null : { voice: voiceIndex, id })
  useEffect(() => () => setPreview(null), [setPreview])
  const presetLabel = useId()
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
  const edit = (kind: PatternTransform) => (
    <Button
      key={kind}
      size="sm"
      className="justify-center"
      onClick={() => editor.transformPattern(voiceIndex, kind)}
    >
      {localized[`sequencer-pattern-${kind}`]}
    </Button>
  )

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
          <StripRow
            label={`${localized["sequencer-euclid"]} · ${localized["sequencer-euclid-hits"]}`}
          >
            <div className={STEPPER}>
              <Stepper
                label={localized["sequencer-euclid-hits"]}
                value={hits}
                min={0}
                max={length}
                onChange={(value) => redraw("hits", { hits: value })}
              />
            </div>
          </StripRow>
          <StripRow label={localized["sequencer-euclid-length"]}>
            <div className={STEPPER}>
              <Stepper
                label={localized["sequencer-euclid-length"]}
                value={length}
                min={1}
                max={MAX_PATTERN_LENGTH}
                onChange={(value) => redraw("length", { length: value })}
              />
            </div>
          </StripRow>
          <StripRow label={localized["sequencer-euclid-rotate"]}>
            <div className={STEPPER}>
              <Stepper
                label={localized["sequencer-euclid-rotate"]}
                value={rotate}
                min={0}
                max={Math.max(0, length - 1)}
                onChange={(value) => redraw("rotate", { rotate: value })}
              />
            </div>
          </StripRow>
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-strip">
        {pace}
        <StripRow label={localized["sequencer-pattern-edit"]}>
          <div className="flex flex-wrap gap-group">
            <ButtonGroup aria-label={localized["sequencer-pattern-edit"]}>
              {EDITS.map(edit)}
            </ButtonGroup>
            <ButtonGroup aria-label={localized["sequencer-pattern-switch"]}>
              {SWITCHES.map(edit)}
            </ButtonGroup>
          </div>
        </StripRow>
      </div>
      <div
        data-presets-foot
        className="flex flex-wrap justify-between gap-x-strip text-tiny text-fg-tertiary"
      >
        {/* what the dots are, read out as a stepper or an edit changes them */}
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
    </div>
  )
}
