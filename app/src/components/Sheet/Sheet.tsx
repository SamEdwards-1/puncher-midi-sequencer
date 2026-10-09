import { VoiceIndex } from "@midiseq/core"
import CloseIcon from "mdi-react/CloseIcon"
import { FC, HTMLAttributes, ReactNode, useEffect, useRef } from "react"
import {
  VoiceNumber,
  voiceStyle,
} from "../../design-system/SequencerPrimitives"
import { useLocalization } from "../../localize/useLocalization"
import { Button, IconButton } from "../ui/Button"

// What a sheet's own popups are — a list, a menu, a gear's popover — which
// Escape closes before the sheet.
const POPUP =
  "[role='listbox'], [role='menu'], [role='dialog']:not([data-sheet])"

/**
 * A phone's sheet, from the bottom of the screen over the rest dimmed: its
 * handle; its head, the `voice`'s number where it is one voice's, its
 * `title` with the `summary` under it, and a bare close button; its rows,
 * which scroll if they must; and Done. It takes the focus, and Tab goes
 * round it rather than out to what it covers. It closes on Done, on its
 * close button, on a press outside it, or on Escape when nothing of its own
 * is open; whoever opened it gives the focus back.
 */
export const Sheet: FC<
  Omit<HTMLAttributes<HTMLElement>, "title" | "className" | "style"> & {
    label: string
    voice?: VoiceIndex
    title: string
    summary: string
    closeLabel: string
    onClose: () => void
    children: ReactNode
  }
> = ({
  label,
  voice,
  title,
  summary,
  closeLabel,
  onClose,
  children,
  ...props
}) => {
  const localized = useLocalization()
  const panel = useRef<HTMLElement>(null)
  const close = useRef(onClose)
  close.current = onClose
  // whether the press now ending began on the backdrop
  const pressed = useRef(false)
  useEffect(() => {
    panel.current?.focus({ preventScroll: true })
    const onKeyDown = (event: KeyboardEvent) => {
      // a list, a menu or a gear's popover open in it closes first
      if (event.key === "Escape" && document.querySelector(POPUP) === null) {
        close.current()
      }
      // modal: Tab goes round the sheet rather than out to what it covers
      const sheet = panel.current
      if (event.key === "Tab" && sheet !== null) {
        const stops = [
          ...sheet.querySelectorAll<HTMLElement>(
            "button, input:not([type='hidden']), select, textarea, a[href], [tabindex]:not([tabindex='-1'])",
          ),
        ].filter((each) => !each.matches(":disabled") && each.tabIndex >= 0)
        const first = stops[0]
        const last = stops[stops.length - 1]
        const inside = sheet.contains(document.activeElement)
        if (first === undefined) {
          event.preventDefault()
        } else if (
          event.shiftKey &&
          (!inside ||
            document.activeElement === first ||
            document.activeElement === sheet)
        ) {
          event.preventDefault()
          last.focus()
        } else if (
          !event.shiftKey &&
          (!inside || document.activeElement === last)
        ) {
          event.preventDefault()
          first.focus()
        }
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])
  return (
    <div
      className="ds-dialog-backdrop fixed inset-0 z-50 flex flex-col justify-end"
      // closed by the click a press on it ends with, not the press: gone at
      // the press, it would leave that click to whatever is under it
      onPointerDown={(event) => {
        pressed.current = event.target === event.currentTarget
      }}
      onClick={(event) => {
        if (pressed.current && event.target === event.currentTarget) {
          onClose()
        }
        pressed.current = false
      }}
    >
      <section
        // what the sheet is of, given as data-sheet="dot", say, or not
        data-sheet
        {...props}
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className="sheet-rise flex max-h-[calc(100%-2rem)] flex-col rounded-t-[18px] bg-background-dark px-panel pt-strip pb-[max(var(--midiseq-space-panel),env(safe-area-inset-bottom))] shadow-[0_-12px_40px_var(--midiseq-shadow)] outline-none"
        style={voice === undefined ? undefined : voiceStyle(voice)}
      >
        <i
          aria-hidden
          className="mx-auto mb-group block h-1 w-9 flex-none rounded-full bg-step"
        />
        <div className="flex h-11 flex-none items-center gap-strip [&>[data-sheet-close]]:size-9">
          {voice !== undefined && (
            <VoiceNumber
              voice={voice}
              aria-hidden="true"
              className="h-[1.9rem] w-[1.9rem] basis-[1.9rem] text-[0.8rem]"
            />
          )}
          <div className="flex min-w-0 flex-1 flex-col">
            <b className="truncate text-title font-semibold text-fg">{title}</b>
            <small className="truncate font-mono text-tiny text-fg-tertiary">
              {summary}
            </small>
          </div>
          <IconButton
            bare
            aria-label={closeLabel}
            title={closeLabel}
            data-sheet-close
            onClick={onClose}
          >
            <CloseIcon size={18} aria-hidden="true" />
          </IconButton>
        </div>
        <div className="-mx-panel min-h-0 overflow-y-auto overscroll-contain px-panel py-label">
          {children}
        </div>
        <Button
          primary
          className="mt-strip h-12 flex-none justify-center rounded-[12px] font-semibold"
          onClick={onClose}
        >
          {localized["sequencer-sheet-done"]}
        </Button>
      </section>
    </div>
  )
}
