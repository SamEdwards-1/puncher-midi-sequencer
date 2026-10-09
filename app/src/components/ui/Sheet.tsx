import CloseIcon from "mdi-react/CloseIcon"
import { CSSProperties, FC, ReactNode, useEffect, useRef } from "react"
import { Button, IconButton } from "./Button"

/**
 * A phone's sheet, from the bottom of the screen over the rest dimmed: a
 * handle, a header naming it — `lead` before its title, a summary under it
 * and the bare close button at its end — then `children`, scrolling where
 * they are taller than the screen leaves them, and Done. It closes on Done,
 * on its close button, on a press outside it, or on Escape when nothing of
 * its own is open; `onClose` gives the focus back to what opened it. Tab
 * goes round it rather than out to what it covers.
 */
export const Sheet: FC<{
  label: string
  title: ReactNode
  summary: ReactNode
  closeLabel: string
  doneLabel: string
  onClose: () => void
  lead?: ReactNode
  style?: CSSProperties
  // what the sheet is of, as its data-sheet says: "dot", say
  kind: string
  children: ReactNode
}> = ({
  label,
  title,
  summary,
  closeLabel,
  doneLabel,
  onClose,
  lead,
  style,
  kind,
  children,
}) => {
  const panel = useRef<HTMLElement>(null)
  const close = useRef(onClose)
  close.current = onClose
  // whether the press now ending began on the backdrop
  const pressed = useRef(false)
  useEffect(() => {
    panel.current?.focus({ preventScroll: true })
    const onKeyDown = (event: KeyboardEvent) => {
      // a list, a menu or a gear's popover open in it closes first
      if (
        event.key === "Escape" &&
        document.querySelector(
          "[role='listbox'], [role='menu'], [role='dialog']:not([data-sheet])",
        ) === null
      ) {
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
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        data-sheet={kind}
        className="sheet-rise flex max-h-[calc(100%-2rem)] flex-col rounded-t-[18px] bg-background-dark px-4 pt-2.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-[0_-12px_40px_var(--midiseq-shadow)] outline-none"
        style={style}
      >
        <i
          aria-hidden
          className="mx-auto mb-2 block h-1 w-9 flex-none rounded-full bg-step"
        />
        <div className="flex h-11 flex-none items-center gap-2.5 [&>[data-sheet-close]]:size-9">
          {lead}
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
        <div className="-mx-4 min-h-0 overflow-y-auto px-4 pt-1 pb-1">
          {children}
        </div>
        <Button
          primary
          className="mt-3 h-12 flex-none justify-center rounded-[12px] font-semibold"
          onClick={onClose}
        >
          {doneLabel}
        </Button>
      </section>
    </div>
  )
}
