import { VoiceIndex } from "@midiseq/core"
import CloseIcon from "mdi-react/CloseIcon"
import {
  FC,
  HTMLAttributes,
  ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"
import {
  VoiceNumber,
  voiceStyle,
} from "../../design-system/SequencerPrimitives"
import { useLocalization } from "../../localize/useLocalization"
import { Button, IconButton } from "../ui/Button"

// What a sheet's own popups are — a list, a menu, a gear's popover — which
// Escape closes before the sheet; not a list a sheet holds as its content.
const POPUP =
  "[role='listbox']:not([data-sheet-list]), [role='menu'], [role='dialog']:not([data-sheet])"

/**
 * A phone's sheet, from the bottom of the screen over the rest dimmed: its
 * handle; its head, the `voice`'s number where it is one voice's, its
 * `title` with the `summary` under it, and a bare close button; its rows,
 * which scroll if they must; and Done. It takes the focus, and Tab goes
 * round it rather than out to what it covers. It closes on Done, on its
 * close button, on a press outside it, or on Escape when nothing of its own
 * is open; whoever opened it gives the focus back. A sheet opened from
 * another, after it, stands over it and has the keys until it closes.
 *
 * Given what it changes (`below`, found as it opens), it reaches no higher
 * than that element's bottom edge, so it stays in view; its rows scroll
 * instead. It always keeps half the screen, wherever that element is.
 */
export const Sheet: FC<
  Omit<HTMLAttributes<HTMLElement>, "title" | "className" | "style"> & {
    label: string
    voice?: VoiceIndex
    title: string
    summary: string
    closeLabel: string
    onClose: () => void
    below?: () => Element | null | undefined
    children: ReactNode
  }
> = ({
  label,
  voice,
  title,
  summary,
  closeLabel,
  onClose,
  below,
  children,
  ...props
}) => {
  const localized = useLocalization()
  const panel = useRef<HTMLElement>(null)
  const backdrop = useRef<HTMLDivElement>(null)
  const [maxHeight, setMaxHeight] = useState<number | undefined>(undefined)
  const find = useRef(below)
  find.current = below
  useLayoutEffect(() => {
    const stayBelow = () => {
      const kept = find.current?.()
      const screen = backdrop.current?.getBoundingClientRect()
      if (!kept || !screen || screen.height === 0) {
        return
      }
      // a gap the size of the screen's edge between them
      const room = screen.bottom - kept.getBoundingClientRect().bottom - 8
      setMaxHeight(Math.round(Math.max(room, screen.height / 2)))
    }
    stayBelow()
    // and again as it changes size, as a card does with what it shows
    const kept = find.current?.()
    const observer =
      kept && typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(stayBelow)
        : undefined
    if (kept) observer?.observe(kept)
    window.addEventListener("resize", stayBelow)
    return () => {
      observer?.disconnect()
      window.removeEventListener("resize", stayBelow)
    }
  }, [])
  const close = useRef(onClose)
  close.current = onClose
  // whether the press now ending began on the backdrop
  const pressed = useRef(false)
  useEffect(() => {
    panel.current?.focus({ preventScroll: true })
    const onKeyDown = (event: KeyboardEvent) => {
      // a sheet opened from this one, over it, has the keys
      const sheets = document.querySelectorAll("[data-sheet]")
      if (sheets[sheets.length - 1] !== panel.current) {
        return
      }
      // a list, a menu or a gear's popover open in it closes first
      if (event.key === "Escape" && document.querySelector(POPUP) === null) {
        // used: the toast (Toast.tsx) leaves an Escape that something took
        event.preventDefault()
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
      ref={backdrop}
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
        style={{
          ...(voice === undefined ? {} : voiceStyle(voice)),
          // padding and all, and never past the class's own cap: with the
          // element scrolled up off the screen, the room under it is more
          // than the screen
          ...(maxHeight === undefined
            ? {}
            : {
                maxHeight: `min(${maxHeight}px, 100% - 2rem)`,
                boxSizing: "border-box",
              }),
        }}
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
            {/* the sheet's heading (1.3.1), drawn as its title */}
            <h2 className="m-0 truncate text-title font-semibold text-fg">
              {title}
            </h2>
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
