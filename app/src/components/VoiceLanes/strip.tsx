import { ModulationTarget } from "@midiseq/core"
import { FC, ReactNode, useLayoutEffect, useRef, useState } from "react"
import { useCurrentLanguage } from "../../localize/useLocalization"
import {
  ModulatedControl,
  Shown,
  useShownModulation,
} from "../Modulation/ModulatedField"

// The pieces the open voice's strips are built from: the voice's own over
// its dots, and the selected dot's under them.

// a control's name over it, small and set apart, as the step editor's are,
// 0.75rem tall, which the open voice's name is set down by to sit level
// with the controls
export const LABEL =
  "whitespace-nowrap text-micro leading-3 uppercase tracking-[0.08em] text-fg-tertiary"
// a combobox as tall as the buttons beside it, border and all, at any
// density
export const COMPACT =
  "[&>input]:h-[calc(var(--midiseq-control-height,1.7rem)-2px)] [&>input]:py-0"

// In a phone's sheet, a control's name is beside it, at the size of the
// rest of the sheet's text.
export const SHEET_LABEL = "min-w-0 text-body text-fg-secondary"
export const SHEET_ROW =
  "grid min-h-12 grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-2"

/**
 * One of a strip's controls under its name; in a sheet, a row: the name,
 * then the control.
 */
export const StripRow: FC<{
  label: ReactNode
  sheet?: boolean
  className?: string
  children: ReactNode
}> = ({ label, sheet = false, className, children }) => (
  <div className={sheet ? SHEET_ROW : (className ?? "flex flex-col gap-[3px]")}>
    <span aria-hidden className={sheet ? SHEET_LABEL : LABEL}>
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
 * it. `value`, given what it shows, is set after its name, as a slider's
 * is.
 */
export const StripControl: FC<{
  label: string
  target: ModulationTarget
  sheet?: boolean
  className?: string
  value?: (shown: Shown) => ReactNode
  children: (shown: Shown) => ReactNode
}> = ({ label, target, sheet = false, className, value, children }) => {
  const { showing, control } = useShownModulation(target)
  const shown: Shown = (own) =>
    showing === undefined ? own : (showing.value as typeof own)
  return (
    <StripRow
      label={
        value === undefined ? (
          label
        ) : (
          <>
            {label} ·{" "}
            <b className="font-medium tracking-[0.04em] text-fg-secondary">
              {value(shown)}
            </b>
          </>
        )
      }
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
 * Whether a strip's far end fits in its row beside its other controls, or
 * goes behind ⋯: the strip's own width, not the window's, so a voice in a
 * narrow column folds it away. The far end is the strip's child marked
 * `data-strip-end`; what it holds when it fits, marked `data-strip-full`,
 * is measured while it shows, as it is first drawn and again in another
 * language, and the strip is measured again whenever it or one of its
 * controls resizes, or `again` changes (dot 13 of 16 is wider than dot 3
 * of 8). `off`, as in a phone's sheet, it never fits.
 */
export const useFitsInline = <T extends HTMLElement>(
  off: boolean,
  again?: unknown,
) => {
  const language = useCurrentLanguage()
  const strip = useRef<T>(null)
  const endWidth = useRef(0)
  const measuredIn = useRef(language)
  const [inline, setInline] = useState(true)
  // biome-ignore lint/correctness/useExhaustiveDependencies: `again` isn't read, but a new one is a new width to measure
  useLayoutEffect(() => {
    const element = strip.current
    if (off || element === null) {
      return
    }
    // in another language the far end is another width: show it to take it
    if (measuredIn.current !== language) {
      measuredIn.current = language
      if (!inline) {
        setInline(true)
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
      const full = element.querySelector(
        ":scope > [data-strip-end] > [data-strip-full]",
      )
      if (full !== null) {
        endWidth.current = width(full)
      }
      // everything else in the strip but its far end and what it opens
      const controls = [...element.children].filter(
        (child) =>
          !child.matches("[data-strip-end], [role='menu'], [role='dialog']"),
      )
      const style = getComputedStyle(element)
      const gap = Number.parseFloat(style.columnGap) || 0
      const room =
        width(element) -
        (Number.parseFloat(style.paddingLeft) || 0) -
        (Number.parseFloat(style.paddingRight) || 0)
      const needed = controls.reduce(
        (sum, control) => sum + width(control) + gap,
        endWidth.current,
      )
      setInline(needed <= room)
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
  }, [off, language, inline, again])
  return { strip, inline: !off && inline }
}
