import { ModulationTarget } from "@midiseq/core"
import {
  FC,
  ReactNode,
  RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"
import { useCurrentLanguage } from "../../localize/useLocalization"
import {
  ModulatedControl,
  Shown,
  targetKey,
  useShownModulation,
} from "../Modulation/ModulatedField"
import {
  GEAR_AFTER_NAME,
  ModulationButton,
  useModulatedColour,
} from "../Modulation/ModulationButton"
import { Button, ButtonGroup, IconButton } from "../ui/Button"
import { cn } from "../ui/cn"
import { DotsHorizontalIcon } from "../ui/mdi"

// The strips of controls under a name each: the open voice's settings over
// its dots and the selected dot's options under them, and the sequencer's
// settings over the grid.

// A control's name over it: 10px at the default root size, medium weight
// and secondary contrast so small capitals stay readable. The line remains
// 0.75rem tall, with the scale's label step over its control (STRIP_NAMED),
// which the open voice's name is set down by to sit level with the controls
export const STRIP_LABEL =
  "whitespace-nowrap text-[0.625rem] leading-3 font-medium uppercase tracking-[0.04em] text-fg-secondary"
// a combobox as tall as the buttons beside it, border and all, at any
// density
export const COMPACT =
  "[&>input]:h-[calc(var(--midiseq-control-height,1.7rem)-2px)] [&>input]:py-0"

// In a phone's sheet, or a strip's panel of the controls it folded away, a
// control's name is beside it, at the size of the rest of the text.
const ROW_LABEL = "min-w-0 text-body text-fg-secondary"
export const STRIP_SHEET_ROW =
  "ds-sheet-row grid min-h-12 grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-strip"
export const STRIP_SHEET_LABEL = ROW_LABEL

// a control under its name, the scale's label step apart
export const STRIP_NAMED = "flex flex-col gap-label"

// Controls that belong together, joined into one bar as a button group is:
// their fields side by side, each border shared with the next and square
// where they meet, each still under its own name (see ds-joined)
export const STRIP_JOINED = "ds-joined flex min-w-0 items-end"

// A strip laid out as a phone's sheet: a column of rows, every control 44 px
// tall, a bar's buttons sharing its width, a stepper's buttons as wide as
// they are tall, a slider's thumb as big as a fingertip, and the switch
// scaled up to suit. A gear, 24 px, after its control's name or at its
// control's left (GEAR_OFF_CONTROL), takes a press 28 by 32 px, reaching up,
// down and left, never right onto its control: 12 px off it, clear of a
// switch's own press, which reaches 11 px out (2.5.8).
export const STRIP_SHEET =
  "flex-col flex-nowrap items-stretch gap-label p-0 [--midiseq-control-height:2.75rem] [--midiseq-slider-thumb-size:1.5rem] [&_fieldset]:h-11 [&_fieldset]:w-full [&_fieldset>button]:flex-1 [&_.ds-stepper-button]:w-11 [&_.ds-stepper-value]:text-title [&_.slider]:h-11 [&_.ds-toggle]:origin-left [&_.ds-toggle]:scale-[1.4] [&_.ds-toggle_input]:-inset-2 [&_.ds-toggle_input]:size-auto [&_[data-modulated]]:before:absolute [&_[data-modulated]]:before:-inset-y-1 [&_[data-modulated]]:before:-left-1 [&_[data-modulated]]:before:right-0 [&_[data-modulated]]:before:content-['']"

/** A control's name, then what it is set to, a shade brighter. */
export const Named: FC<{ name: string; value: ReactNode }> = ({
  name,
  value,
}) => (
  <>
    {name} ·{" "}
    <b className="font-medium tracking-[0.04em] text-fg-secondary">{value}</b>
  </>
)

/**
 * A name a CC can drive the setting of: its gear in line after it, which
 * shows while the row is hovered, and it takes the gear's colour while the
 * setting is modulated. The gear is outside the name, which is hidden from a
 * screen reader. It is in the line's flow, so a name nearly as wide as its
 * control widens the column rather than have the gear cover what is next to
 * it (2.5.8).
 */
const ModulatedName: FC<{
  label: ReactNode
  target: ModulationTarget
  className: string
}> = ({ label, target, className }) => {
  const colour = useModulatedColour(target)
  return (
    <div className="flex min-w-0 items-center gap-0.5">
      <span
        aria-hidden
        className={className}
        style={colour === undefined ? undefined : { color: colour }}
      >
        {label}
      </span>
      {/* another voice's gear is another gear, so one left open doesn't
          carry over */}
      <ModulationButton
        key={targetKey(target)}
        target={target}
        ofControl
        className={GEAR_AFTER_NAME}
      />
    </div>
  )
}

/**
 * One of a strip's controls under its name; in a sheet, a row: the name,
 * then the control. `label` is what is drawn: a name the control has for
 * itself, as its aria-label, is what is read out. `className` is the row's.
 * `target` is the setting a CC can drive there, whose gear goes after the name.
 */
export const StripRow: FC<{
  label: ReactNode
  sheet?: boolean
  target?: ModulationTarget
  className?: string
  children: ReactNode
}> = ({ label, sheet = false, target, className, children }) => {
  const nameClass = sheet ? ROW_LABEL : STRIP_LABEL
  return (
    <div
      className={cn(
        sheet ? STRIP_SHEET_ROW : STRIP_NAMED,
        target !== undefined && "group/control",
        className,
      )}
    >
      {target === undefined ? (
        <span aria-hidden className={nameClass}>
          {label}
        </span>
      ) : (
        <ModulatedName label={label} target={target} className={nameClass} />
      )}
      {children}
    </div>
  )
}

/**
 * A control a CC can drive: with the gear for its setting off its box
 * while it is hovered, showing the value a step's envelope has the setting
 * at, in the envelopes' colour. One of several under a name, or the one.
 * `beside` and `gearInName` are ModulatedControl's.
 */
export const StripPart: FC<{
  target: ModulationTarget
  className?: string
  beside?: boolean
  gearInName?: boolean
  children: (shown: Shown) => ReactNode
}> = ({ target, className, beside, gearInName, children }) => {
  const { showing, control } = useShownModulation(target)
  const shown: Shown = (own) =>
    showing === undefined ? own : (showing.value as typeof own)
  return (
    <ModulatedControl
      target={target}
      live={showing !== undefined}
      control={control}
      className={className}
      beside={beside}
      gearInName={gearInName}
    >
      {children(shown)}
    </ModulatedControl>
  )
}

/**
 * A control of a strip a CC can drive, under its name, as StripPart has
 * it. A `label` that names the value is given the value shown too.
 * `className` is the control's, `rowClassName` its row's.
 */
export const StripControl: FC<{
  label: ReactNode | ((shown: Shown) => ReactNode)
  target: ModulationTarget
  sheet?: boolean
  className?: string
  rowClassName?: string
  children: (shown: Shown) => ReactNode
}> = ({ label, target, sheet = false, className, rowClassName, children }) => {
  const { showing, control } = useShownModulation(target)
  const shown: Shown = (own) =>
    showing === undefined ? own : (showing.value as typeof own)
  return (
    <StripRow
      label={typeof label === "function" ? label(shown) : label}
      sheet={sheet}
      target={target}
      className={rowClassName}
    >
      <ModulatedControl
        target={target}
        live={showing !== undefined}
        control={control}
        className={className}
        gearInName
      >
        {children(shown)}
      </ModulatedControl>
    </StripRow>
  )
}

/**
 * A control of a strip that no CC drives, under its name as StripControl has
 * it, without a gear or a step's value. `className` is the control's,
 * `rowClassName` its row's.
 */
export const StripPlain: FC<{
  label: ReactNode
  sheet?: boolean
  className?: string
  rowClassName?: string
  children: ReactNode
}> = ({ label, sheet = false, className, rowClassName, children }) => (
  <StripRow label={label} sheet={sheet} className={rowClassName}>
    <div className={cn("grid min-w-0", className)}>{children}</div>
  </StripRow>
)

/**
 * Buttons in a bar, one of them lit: the value shown. An option with an
 * `icon` is drawn as it, its text its name and its tooltip. One drawn as a
 * symbol or a bare number ("+", "3") gives a `name` in words, read out and
 * its tooltip (1.3.1). A `value` of null lights none, as for several dots
 * set differently, and any of them picked is a change.
 */
export const Choices = <T extends string | number>({
  label,
  value,
  options,
  onPick,
}: {
  label: string
  value: T | null
  options: readonly {
    value: T
    text: string
    icon?: ReactNode
    name?: string
  }[]
  onPick: (value: T) => void
}) => (
  <ButtonGroup aria-label={label}>
    {options.map((option) => (
      <Button
        key={option.value}
        size={option.icon === undefined ? "sm" : "icon"}
        active={option.value === value}
        aria-pressed={option.value === value}
        aria-label={
          option.name ?? (option.icon === undefined ? undefined : option.text)
        }
        title={
          option.name ?? (option.icon === undefined ? undefined : option.text)
        }
        className="justify-center"
        onClick={() => {
          if (option.value !== value) onPick(option.value)
        }}
      >
        {option.icon ?? option.text}
      </Button>
    ))}
  </ButtonGroup>
)

/**
 * The ⋯ a strip's far end is where it folded what is there away, lit while
 * its panel is open. A press on it while the panel is open is the panel's
 * to close, not a press elsewhere that closes it only for the click to
 * reopen it.
 */
export const StripMore: FC<{
  label: string
  open: boolean
  onToggle: () => void
}> = ({ label, open, onToggle }) => (
  <IconButton
    data-strip-more
    aria-label={label}
    title={label}
    aria-haspopup="dialog"
    aria-expanded={open}
    active={open}
    className={cn(
      "h-7 w-7",
      open ? "bg-theme text-on-surface" : "bg-background-secondary",
    )}
    onPointerDown={(event) => {
      if (open) event.stopPropagation()
    }}
    onClick={onToggle}
  >
    <DotsHorizontalIcon size={16} aria-hidden="true" />
  </IconButton>
)

/**
 * Closes a strip's panel on a press outside it, or on Escape — once a list
 * or popover opened from it has closed — saying whether the focus goes back
 * to what opened it: on Escape, not on a press elsewhere.
 */
export const useStripPanelDismiss = (
  panel: RefObject<HTMLElement | null>,
  onClose: (refocus: boolean) => void,
  // where else a press leaves it open: for the Presets panel, its voice's
  // dots, or a box started in its lane, which select dots for it (#310)
  keepFor?: (target: Element) => boolean,
) => {
  const close = useRef(onClose)
  close.current = onClose
  // a ref, so a predicate made each render doesn't re-subscribe the effect
  const keep = useRef(keepFor)
  keep.current = keepFor
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (
        !panel.current?.contains(target) &&
        !(target instanceof Element && keep.current?.(target))
      ) {
        close.current(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      // a list or a popover opened from the panel, a gear's, closes first
      // (a list that is always there, as the Presets panel's, isn't one)
      if (
        event.key === "Escape" &&
        !event.defaultPrevented &&
        panel.current?.querySelector(
          "[role='dialog'], [role='listbox']:not([data-presets-list]), [data-modulation-popover]",
        ) === null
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
  }, [panel])
}

/**
 * The controls a strip folded away, in a small panel hung under its ⋯ at
 * the strip's right (`className` places it): a row each, its name then its
 * control, as a sheet has them, gears and all. A press outside it, or
 * Escape, closes it; Escape gives the focus back to ⋯.
 */
export const StripPanel: FC<{
  label: string
  onClose: (refocus: boolean) => void
  className?: string
  children: ReactNode
}> = ({ label, onClose, className, children }) => {
  const panel = useRef<HTMLDivElement>(null)
  useStripPanelDismiss(panel, onClose)
  return (
    <div
      ref={panel}
      role="dialog"
      aria-label={label}
      className={cn(
        // a slider's track the page's ground, as on the popover's own
        // ground it would go unseen
        "ds-popover absolute top-full z-30 mt-label box-border flex flex-col border px-strip [--midiseq-slider-track:var(--midiseq-background)] py-label [&>div+div]:border-t [&>div+div]:border-divider [&>div+div]:border-solid [&>div]:min-h-[2.4rem] [&>div]:grid-cols-[minmax(0,1fr)_auto]",
        className,
      )}
    >
      {children}
    </div>
  )
}

/**
 * A strip's measures as laid out, not as drawn (the lanes' motion may have
 * the card scaled while it unfolds or folds away): a child's `width`, the
 * room it takes `across` with its margins (as a hairline's stand it clear
 * of its neighbours), the strip's `gap` and the `room` inside its padding.
 */
const stripMetrics = (element: HTMLElement) => {
  const drawn = element.getBoundingClientRect().width
  const scale = element.offsetWidth > 0 ? drawn / element.offsetWidth : 1
  const width = (each: Element) =>
    each.getBoundingClientRect().width / (scale || 1)
  const across = (each: Element) => {
    const { marginLeft, marginRight } = getComputedStyle(each)
    return (
      width(each) +
      (Number.parseFloat(marginLeft) || 0) +
      (Number.parseFloat(marginRight) || 0)
    )
  }
  const style = getComputedStyle(element)
  const gap = Number.parseFloat(style.columnGap) || 0
  const room =
    width(element) -
    (Number.parseFloat(style.paddingLeft) || 0) -
    (Number.parseFloat(style.paddingRight) || 0)
  return { width, across, gap, room }
}

/**
 * Measures a strip now, and again whenever it or one of its children
 * resizes, until what it gives back is called.
 */
const observeStrip = (element: HTMLElement, measure: () => void) => {
  measure()
  if (typeof ResizeObserver === "undefined") {
    return
  }
  const observer = new ResizeObserver(measure)
  observer.observe(element)
  for (const child of element.children) {
    observer.observe(child)
  }
  return () => observer.disconnect()
}

/**
 * Whether what a strip keeps at its far end fits in a row beside its
 * controls, or goes behind ⋯: on the strip's own width, not the window's, so
 * a strip in a narrow column folds it. The far end is the strip's child
 * matching `end`; inside it, `inline` while it shows in a row, and `folded`
 * while it is the ⋯ button. Each is measured while it shows, the row as it
 * is first drawn and again in another language, and the strip is measured
 * again whenever it or one of its children resizes, or `remeasure` changes
 * (a label over a control that grows, say).
 *
 * `wraps` is whether even folded the strip is more than one line, for the
 * hairlines between its groups to go, which would end and start lines: they
 * go unseen, keeping their room, so the strip measures the same either way.
 * Off (`off`, as in a phone's sheet), it is laid out as a sheet is: neither.
 */
export const useStripFold = <T extends HTMLElement = HTMLFieldSetElement>(
  off: boolean,
  remeasure: unknown,
  { end, inline, folded }: { end: string; inline: string; folded?: string },
) => {
  const language = useCurrentLanguage()
  const strip = useRef<T>(null)
  const inlineWidth = useRef(0)
  const foldedWidth = useRef(0)
  const measuredIn = useRef(language)
  const [fits, setFits] = useState(true)
  const [wraps, setWraps] = useState(false)
  // biome-ignore lint/correctness/useExhaustiveDependencies: `remeasure` isn't read, but a new one is a new width to measure
  useLayoutEffect(() => {
    const element = strip.current
    if (off || element === null) {
      return
    }
    // in another language the row is another width: show it to take it
    if (measuredIn.current !== language) {
      measuredIn.current = language
      if (!fits) {
        setFits(true)
        return
      }
    }
    const measure = () => {
      const { width, across, gap, room } = stripMetrics(element)
      const shownInline = element.querySelector(`:scope > ${end} > ${inline}`)
      if (shownInline !== null) {
        inlineWidth.current = width(shownInline)
      }
      const shownFolded =
        folded === undefined
          ? null
          : element.querySelector(`:scope > ${end} > ${folded}`)
      if (shownFolded !== null) {
        foldedWidth.current = width(shownFolded)
      }
      // everything else in the strip but its far end and its popups
      const controls = [...element.children].filter(
        (child) => !child.matches(`${end}, [role='menu'], [role='dialog']`),
      )
      const controlsWidth = controls.reduce(
        (sum, control) => sum + across(control) + gap,
        0,
      )
      const fitsNow = controlsWidth + inlineWidth.current <= room
      setFits(fitsNow)
      setWraps(!fitsNow && controlsWidth + foldedWidth.current > room)
    }
    return observeStrip(element, measure)
  }, [off, language, fits, remeasure, end, inline, folded])
  return { strip, inline: !off && fits, wraps: !off && !fits && wraps }
}

/**
 * How many of a strip's controls go behind ⋯, folding them one after
 * another as it narrows, the first in `order` first: as useStripFold does,
 * on the strip's own width. Each control that folds is a child of the strip
 * marked `data-fold` with its name in `order` — or a part of a joined group,
 * a child marked `data-fold-group`, which meets the parts beside it with no
 * gap, the group's other parts staying — and the ⋯, while it shows, a
 * child marked `data-fold-more`; each is measured while it shows, and all
 * of them again in another language. What else the strip holds stays,
 * a child marked `data-strip-tail` at its far end, after ⋯, counted by its
 * width alone, its margin the room left over. Folded as far as it goes, the
 * strip may still wrap.
 */
export const useStripFolds = <T extends HTMLElement = HTMLFieldSetElement>(
  off: boolean,
  remeasure: unknown,
  order: readonly string[],
) => {
  const language = useCurrentLanguage()
  const strip = useRef<T>(null)
  const widths = useRef(new Map<string, number>())
  // the parts of a joined group, which meet their neighbours with no gap
  const joined = useRef(new Set<string>())
  // the ⋯ button's, h-7 w-7, until it has shown
  const moreWidth = useRef(28)
  const measuredIn = useRef(language)
  const [folded, setFolded] = useState(0)
  // whether focus was on a control as it folded away, to go to ⋯ instead
  // of the page
  const refocus = useRef(false)
  useLayoutEffect(() => {
    if (folded > 0 && refocus.current) {
      refocus.current = false
      strip.current
        ?.querySelector<HTMLElement>("[data-fold-more] button")
        ?.focus()
    }
  }, [folded])
  // biome-ignore lint/correctness/useExhaustiveDependencies: `remeasure` isn't read, but a new one is a new width to measure
  useLayoutEffect(() => {
    const element = strip.current
    if (off || element === null) {
      return
    }
    // in another language each control is another width: show them all to
    // take them
    if (measuredIn.current !== language) {
      measuredIn.current = language
      if (folded > 0) {
        setFolded(0)
        return
      }
    }
    const measure = () => {
      const { width, across, gap, room } = stripMetrics(element)
      // what stays, with a gap between each two
      let kept = -gap
      for (const child of element.children) {
        const name = child.getAttribute("data-fold")
        if (name !== null) {
          widths.current.set(name, across(child))
        } else if (child.hasAttribute("data-fold-group")) {
          // what stays of the group, and each of its parts that folds
          let rest = across(child)
          for (const part of child.querySelectorAll(":scope > [data-fold]")) {
            const partName = part.getAttribute("data-fold") ?? ""
            const partWidth = across(part)
            widths.current.set(partName, partWidth)
            joined.current.add(partName)
            rest -= partWidth
          }
          kept += rest + gap
        } else if (child.hasAttribute("data-fold-more")) {
          // not its margin, which may be an auto one taking up the rest
          // of the line
          moreWidth.current = width(child)
        } else if (child.hasAttribute("data-strip-tail")) {
          // nor the far end's, which takes up the rest while ⋯ is away
          kept += width(child) + gap
        } else if (!child.matches("[role='menu'], [role='dialog']")) {
          kept += across(child) + gap
        }
      }
      // the fewest folded that leaves the rest in a row
      const needs = (count: number) =>
        order
          .slice(count)
          .reduce(
            (sum, name) =>
              sum +
              (widths.current.get(name) ?? 0) +
              (joined.current.has(name) ? 0 : gap),
            kept + (count > 0 ? moreWidth.current + gap : 0),
          )
      let count = 0
      while (count < order.length && needs(count) > room) {
        count++
      }
      const focused = document.activeElement
      refocus.current =
        focused !== null &&
        order
          .slice(folded, count)
          .some((name) =>
            element
              .querySelector(
                `:scope > [data-fold='${name}'], :scope > [data-fold-group] > [data-fold='${name}']`,
              )
              ?.contains(focused),
          )
      setFolded(count)
    }
    return observeStrip(element, measure)
  }, [off, language, folded, remeasure, order])
  return { strip, folded: off ? 0 : folded }
}
