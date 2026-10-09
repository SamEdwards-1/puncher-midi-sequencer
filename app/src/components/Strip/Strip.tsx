import { ModulationTarget } from "@midiseq/core"
import { FC, ReactNode, useLayoutEffect, useRef, useState } from "react"
import { useCurrentLanguage } from "../../localize/useLocalization"
import {
  ModulatedControl,
  Shown,
  useShownModulation,
} from "../Modulation/ModulatedField"
import { Button, ButtonGroup } from "../ui/Button"

// The strips of controls under a name each: the open voice's settings over
// its dots and the selected dot's options under them, and the sequencer's
// settings over the grid.

// a control's name over it, small and set apart, as the step editor's are,
// 0.75rem tall, which the open voice's name is set down by to sit level
// with the controls
export const STRIP_LABEL =
  "whitespace-nowrap text-micro leading-3 uppercase tracking-[0.08em] text-fg-tertiary"
// a combobox as tall as the buttons beside it, border and all, at any
// density
export const COMPACT =
  "[&>input]:h-[calc(var(--midiseq-control-height,1.7rem)-2px)] [&>input]:py-0"

// In a phone's sheet, or a strip's panel of the controls it folded away, a
// control's name is beside it, at the size of the rest of the text.
const ROW_LABEL = "min-w-0 text-body text-fg-secondary"
export const STRIP_SHEET_ROW =
  "grid min-h-12 grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-2"
export const STRIP_SHEET_LABEL = ROW_LABEL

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
 * One of a strip's controls under its name; in a sheet, a row: the name,
 * then the control. `label` is what is drawn: a name the control has for
 * itself, as its aria-label, is what is read out.
 */
export const StripRow: FC<{
  label: ReactNode
  sheet?: boolean
  children: ReactNode
}> = ({ label, sheet = false, children }) => (
  <div className={sheet ? STRIP_SHEET_ROW : "flex flex-col gap-[3px]"}>
    <span aria-hidden className={sheet ? ROW_LABEL : STRIP_LABEL}>
      {label}
    </span>
    {children}
  </div>
)

/**
 * A control a CC can drive: with the gear for its setting at its corner
 * while it is hovered, showing the value a step's envelope has the setting
 * at, in the envelopes' colour. One of several under a name, or the one.
 */
export const StripPart: FC<{
  target: ModulationTarget
  className?: string
  children: (shown: Shown) => ReactNode
}> = ({ target, className, children }) => {
  const { showing, control } = useShownModulation(target)
  const shown: Shown = (own) =>
    showing === undefined ? own : (showing.value as typeof own)
  return (
    <ModulatedControl
      target={target}
      live={showing !== undefined}
      control={control}
      className={className}
    >
      {children(shown)}
    </ModulatedControl>
  )
}

/**
 * A control of a strip a CC can drive, under its name, as StripPart has
 * it. A `label` that names the value is given the value shown too.
 */
export const StripControl: FC<{
  label: ReactNode | ((shown: Shown) => ReactNode)
  target: ModulationTarget
  sheet?: boolean
  className?: string
  children: (shown: Shown) => ReactNode
}> = ({ label, target, sheet = false, className, children }) => {
  const { showing, control } = useShownModulation(target)
  const shown: Shown = (own) =>
    showing === undefined ? own : (showing.value as typeof own)
  return (
    <StripRow
      label={typeof label === "function" ? label(shown) : label}
      sheet={sheet}
    >
      <ModulatedControl
        target={target}
        live={showing !== undefined}
        control={control}
        className={className}
      >
        {children(shown)}
      </ModulatedControl>
    </StripRow>
  )
}

/**
 * Buttons in a bar, one of them lit: the value shown. An option with an
 * `icon` is drawn as it, its text its name and its tooltip.
 */
export const Choices = <T extends string | number>({
  label,
  value,
  options,
  onPick,
}: {
  label: string
  value: T
  options: readonly { value: T; text: string; icon?: ReactNode }[]
  onPick: (value: T) => void
}) => (
  <ButtonGroup aria-label={label}>
    {options.map((option) => (
      <Button
        key={option.value}
        size={option.icon === undefined ? "sm" : "icon"}
        active={option.value === value}
        aria-pressed={option.value === value}
        aria-label={option.icon === undefined ? undefined : option.text}
        title={option.icon === undefined ? undefined : option.text}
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
      // as laid out, not as drawn: the lanes' motion may have the card
      // scaled while it unfolds or folds away
      const drawn = element.getBoundingClientRect().width
      const scale = element.offsetWidth > 0 ? drawn / element.offsetWidth : 1
      const width = (each: Element) =>
        each.getBoundingClientRect().width / (scale || 1)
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
      const style = getComputedStyle(element)
      const gap = Number.parseFloat(style.columnGap) || 0
      const room =
        width(element) -
        (Number.parseFloat(style.paddingLeft) || 0) -
        (Number.parseFloat(style.paddingRight) || 0)
      const controlsWidth = controls.reduce(
        (sum, control) => sum + width(control) + gap,
        0,
      )
      const fitsNow = controlsWidth + inlineWidth.current <= room
      setFits(fitsNow)
      setWraps(!fitsNow && controlsWidth + foldedWidth.current > room)
    }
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
  }, [off, language, fits, remeasure, end, inline, folded])
  return { strip, inline: !off && fits, wraps: !off && !fits && wraps }
}
