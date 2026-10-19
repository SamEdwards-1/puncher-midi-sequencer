import {
  FC,
  ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"
import { cn } from "./cn"
import { CloseIcon } from "./mdi"

export type ToastTone = "info" | "warning" | "error"

// Solid and dark whatever the theme, under white text, so a toast reads
// over anything and in any theme. Not theme colours: those are made from VS
// Code themes, which have nothing for this.
const TONES: Record<ToastTone, string> = {
  info: "border-[#3a5f9e] bg-[#1f3f73]",
  warning: "border-[#a8641c] bg-[#7a4210]",
  error: "border-[#b0402f] bg-[#8a2418]",
}

type Side = "bottom" | "top"

// What has a popup open, whose Escape closes it before a toast's. A list
// that is always there, the Presets panel's or a sheet's, isn't one.
const POPUP =
  "[role='menu'], [role='dialog'], [role='listbox']:not([data-presets-list]):not([data-sheet-list]), [data-modulation-popover]"

// Where Escape means something to the field itself (undo the typing).
const typing = (target: EventTarget | null) =>
  (target instanceof HTMLInputElement &&
    target.type !== "checkbox" &&
    target.type !== "radio") ||
  target instanceof HTMLTextAreaElement

type Box = { top: number; bottom: number; left: number; right: number }

// how much of two boxes overlap, in square pixels
const overlap = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))

/**
 * The corner a toast sits in to stay clear of the focused control (WCAG
 * 2.4.11): the bottom, unless that covers it and the top covers less. Worked
 * out from the toast's size and margin rather than where it is now, since
 * it may be mid-slide.
 */
const sideFor = (toast: HTMLElement, focused: Element): Side => {
  const margin = Number.parseFloat(getComputedStyle(toast).left) || 0
  const width = toast.offsetWidth
  const height = toast.offsetHeight
  const x = { left: margin, right: margin + width }
  const bottom = {
    ...x,
    top: window.innerHeight - margin - height,
    bottom: window.innerHeight - margin,
  }
  const top = { ...x, top: margin, bottom: margin + height }
  const control = focused.getBoundingClientRect()
  return overlap(control, bottom) > overlap(control, top) ? "top" : "bottom"
}

/**
 * A note in the bottom-left corner, over the app, until it's dismissed or
 * whatever it is about stops being true. It slides in from the edge of the
 * window and back out again, staying mounted while it's closed so it can;
 * closed, it's hidden from everything once it's out of sight. `action`
 * follows the message, a link's worth of way to fix it.
 *
 * Accessibility contract (#303):
 * - The message is spoken from live regions that stay mounted whether the
 *   toast is open or not, outside the box that is hidden while closed: a
 *   region that appears along with its text is often not read. An error
 *   goes in the `alert` one, anything else in the `status` one. The box's
 *   own copy of the message is hidden from screen readers so it isn't read
 *   twice; it also keeps the last message on screen while it slides away.
 * - It moves to the top while it would cover the focused control, and
 *   Escape dismisses it when the focus is in it, or when nothing else
 *   (a popup, the open voice, a sheet) used that Escape first.
 */
export const Toast: FC<{
  open: boolean
  tone: ToastTone
  loading?: boolean
  children: ReactNode
  action?: ReactNode
  title?: string
  dismissLabel: string
  onDismiss: () => void
}> = ({
  open,
  tone,
  loading = false,
  children,
  action,
  title,
  dismissLabel,
  onDismiss,
}) => {
  const box = useRef<HTMLDivElement>(null)
  const [side, setSide] = useState<Side>("bottom")

  // out of the focused control's way, when it opens and as focus moves
  useLayoutEffect(() => {
    if (!open) {
      return
    }
    const place = () => {
      const focused = document.activeElement
      if (
        box.current === null ||
        focused === null ||
        focused === document.body ||
        box.current.contains(focused)
      ) {
        return
      }
      setSide(sideFor(box.current, focused))
    }
    place()
    document.addEventListener("focusin", place)
    return () => document.removeEventListener("focusin", place)
  }, [open])

  const dismiss = useRef(onDismiss)
  dismiss.current = onDismiss
  useEffect(() => {
    if (!open) {
      return
    }
    // Escape closes the innermost thing first: the step options or open
    // voice (VoiceLanes), a sheet, a popup. The toast takes it only when
    // the focus is in the toast, or when nothing else did. A handler that
    // uses an Escape calls preventDefault, which is how the toast tells.
    //
    // Ordering guard: the window's bubble listeners run in the order they
    // were added, and the toast may open before or after the lanes add
    // theirs. So the capture listener adds a one-off bubble listener for
    // this very event; added during dispatch, it runs after every other
    // bubble listener on window (DOM spec: the list is cloned per phase).
    // Dismissing in capture instead swallows the lanes' Escape (#307
    // regressed six tests that way); a plain bubble listener races them.
    let pending: Event | null = null
    const late = (event: KeyboardEvent) => {
      window.removeEventListener("keydown", late)
      // stopped before reaching the window: a stale one-off, not this event
      if (event !== pending) {
        return
      }
      pending = null
      if (
        event.defaultPrevented ||
        typing(event.target) ||
        document.querySelector(POPUP) !== null
      ) {
        return
      }
      event.preventDefault()
      dismiss.current()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) {
        return
      }
      // focus on the toast's own buttons: it is the innermost thing
      if (event.target instanceof Node && box.current?.contains(event.target)) {
        event.preventDefault()
        dismiss.current()
        return
      }
      pending = event
      window.removeEventListener("keydown", late)
      window.addEventListener("keydown", late)
    }
    window.addEventListener("keydown", onKeyDown, true)
    return () => {
      window.removeEventListener("keydown", onKeyDown, true)
      window.removeEventListener("keydown", late)
    }
  }, [open])

  const spoken = open ? children : null
  return (
    <>
      {/* an output is a status region already */}
      <output className="sr-only">{tone === "error" ? null : spoken}</output>
      <div className="sr-only" role="alert">
        {tone === "error" ? spoken : null}
      </div>
      <div
        ref={box}
        data-tone={tone}
        data-side={side}
        aria-hidden={!open}
        inert={!open}
        className={cn(
          "fixed start-4 z-40 flex max-w-[min(24rem,calc(100vw-2rem))] items-start gap-3 rounded-lg border py-2 ps-4 pe-2 text-small leading-5 text-white shadow-[0_1rem_3rem_var(--midiseq-shadow)]",
          side === "bottom" ? "bottom-4" : "top-4",
          // A phone's sheet can live inside a lower stacking layer. Keep
          // the toast behind its backdrop while a modal is open.
          "[.midiseq:has([aria-modal=true])_&]:z-0",
          // visibility flips at the end of the slide out, the start of in
          "motion-safe:transition-[translate,visibility] motion-safe:duration-200 motion-safe:ease-out",
          // starting from beyond the window's edge when it first appears
          open
            ? side === "bottom"
              ? "visible [translate:0_0] starting:[translate:0_calc(100%+2rem)]"
              : "visible [translate:0_0] starting:[translate:0_calc(-100%-2rem)]"
            : side === "bottom"
              ? "invisible [translate:0_calc(100%+2rem)]"
              : "invisible [translate:0_calc(-100%-2rem)]",
          TONES[tone],
        )}
      >
        {open && loading && (
          <span
            aria-hidden="true"
            data-toast-loading
            className="mt-0.5 size-4 flex-none rounded-full border-2 border-white/35 border-t-white motion-safe:animate-spin"
          />
        )}
        {/* overflow-wrap:anywhere so a long URL in a message breaks inside the toast */}
        <div className="min-w-0 [overflow-wrap:anywhere]">
          {/* read out from the live regions above, not here */}
          <span aria-hidden title={title}>
            {children}
          </span>
          {action !== undefined && <> {action}</>}
        </div>
        {/* one line tall, so the cross sits level with the message's first line */}
        <div className="flex h-[1lh] flex-none items-center">
          {/* an IconButton's size, in white for the toast's dark ground */}
          <button
            type="button"
            aria-label={dismissLabel}
            title={dismissLabel}
            className="ds-round-ring flex h-[1.6rem] w-[1.6rem] items-center justify-center rounded-control text-white/80 hover:bg-white/15 hover:text-white"
            onClick={onDismiss}
          >
            <CloseIcon size={16} />
          </button>
        </div>
      </div>
    </>
  )
}

/** A toast's action: a link, though it does something here rather than go. */
export const ToastAction: FC<{ children: ReactNode; onClick: () => void }> = ({
  children,
  onClick,
}) => (
  <button
    type="button"
    className="whitespace-nowrap font-semibold text-white underline underline-offset-2 hover:text-white/80"
    onClick={onClick}
  >
    {children}
  </button>
)

/** A toast's action that goes somewhere else: a page in a new tab. */
export const ToastLink: FC<{ children: ReactNode; href: string }> = ({
  children,
  href,
}) => (
  <a
    href={href}
    target="_blank"
    rel="noreferrer"
    className="whitespace-nowrap font-semibold text-white underline underline-offset-2 hover:text-white/80"
  >
    {children}
  </a>
)
