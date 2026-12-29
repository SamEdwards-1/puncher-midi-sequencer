import { FC, ReactNode, useEffect, useRef } from "react"
import { type Feature, useFeatureOpen } from "../../hooks/useFeatureOpen"
import { Button } from "./Button"
import { cn } from "./cn"
import { modalOver, popupIn, wrapTab } from "./modal"

// A window under 30rem tall: the panel scrolls as a whole, its body not
// held to what is left between the title and the buttons. Written out whole,
// as Tailwind finds a class only as a whole string.
const SHORT_SCROLLS = "[@media(max-height:30rem)]:overflow-y-auto"
const SHORT_GROWS = "[@media(max-height:30rem)]:flex-none"

/**
 * A modal panel over the app. It closes on Escape or on a click outside it,
 * so it never traps anyone, and takes the focus on opening so Escape reaches
 * it without a click first. Tab goes round it rather than out to what it
 * covers, and on closing the focus goes back to what had it before, the
 * menu title or button that opened it (WCAG 2.4.3). Escape a control inside
 * has used (a typed value undone, a list closed — it calls preventDefault),
 * or that closes one of its popups, leaves the dialog open. Its footer is a
 * close button, or the buttons given in its place; a narrow one suits a
 * handful of options.
 */
export const Dialog: FC<{
  feature: Feature
  title: string
  closeLabel: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  narrow?: boolean
  // between narrow and the full width: a few rows of wide controls
  medium?: boolean
  // most of the screen, for a dialog with a preview and long lists: four
  // fifths of the window's width and up to four fifths of its height past a
  // phone's width (sm), and on a phone the whole width and the height every
  // other dialog has
  large?: boolean
  // the whole window under the top bar (TopBar's h-12), which stays in view:
  // for a dialog that is a page of its own. No backdrop shows round it, so
  // only Escape and its buttons close it.
  fill?: boolean
  // as tall as it may be whatever it holds, so moving between pages of
  // settings doesn't resize it
  fixedHeight?: boolean
  // its children side by side past a phone's width (sm), one over the
  // other on a phone, where side by side would squeeze them (1.4.10)
  stacked?: boolean
}> = ({
  feature,
  title,
  closeLabel,
  onClose,
  children,
  footer,
  narrow = false,
  medium = false,
  large = false,
  fill = false,
  fixedHeight = false,
  stacked = false,
}) => {
  useFeatureOpen(feature)
  const panel = useRef<HTMLDivElement>(null)
  // the latest, so a parent's new function each render doesn't re-run the
  // effect, which would take the focus back to the panel
  const close = useRef(onClose)
  close.current = onClose

  useEffect(() => {
    const before = document.activeElement
    const own = panel.current
    own?.focus({ preventScroll: true })
    const onKeyDown = (event: KeyboardEvent) => {
      // a dialog opened over this one has the keys
      if (modalOver(panel.current)) {
        return
      }
      // modal: Tab goes round the dialog rather than out to what it covers
      if (panel.current !== null) {
        wrapTab(event, panel.current)
      }
      // a list, a menu or a popover open in it closes first
      if (popupIn(panel.current)) {
        return
      }
      if (event.key === "Escape" && !event.defaultPrevented) {
        // used: the toast (Toast.tsx) leaves an Escape that something took
        event.preventDefault()
        close.current()
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => {
      window.removeEventListener("keydown", onKeyDown)
      // unless the focus has already gone somewhere on purpose. It may
      // still be on a control of the dialog's, not yet taken off the page
      // as this runs (seen in Edge, inside the lazy dialogs' Suspense).
      const now = document.activeElement
      if (
        before instanceof HTMLElement &&
        before.isConnected &&
        (now === null ||
          now === document.body ||
          !now.isConnected ||
          own?.contains(now))
      ) {
        before.focus({ preventScroll: true })
      }
    }
  }, [])

  return (
    <div
      className={cn(
        "ds-dialog-backdrop fixed z-50 flex items-center justify-center",
        fill ? "inset-x-0 top-12 bottom-0" : "inset-0 p-4",
      )}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose()
        }
      }}
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        // focusable from script only, so Escape reaches it, never a Tab stop
        tabIndex={-1}
        className={cn(
          // of the height a phone's browser bars leave, so the footer is never
          // under them
          "ds-dialog flex flex-col border focus:outline-none",
          // In a window too short for the parts that scroll on their own to
          // have room (a phone on its side, 256 px), the whole panel scrolls
          // instead, title, body and buttons, the body as tall as it is
          // (WCAG 1.4.10): no part squeezed to nothing.
          SHORT_SCROLLS,
          fill
            ? "size-full rounded-none border-0"
            : large
              ? "max-h-[min(44rem,90dvh)] w-full sm:max-h-[80dvh] sm:w-[80vw]"
              : "max-h-[min(44rem,90dvh)]",
          narrow && "w-[min(26rem,100%)]",
          medium && "w-[min(36rem,100%)]",
          !narrow && !medium && !large && !fill && "w-[min(46rem,100%)]",
          fixedHeight && "h-[min(44rem,90dvh)]",
        )}
      >
        <h2 className="m-0 px-6 pt-5 pb-3 text-title font-semibold text-fg">
          {title}
        </h2>
        <div
          className={cn(
            "flex min-h-0 flex-1 px-6",
            stacked ? "flex-col gap-3 sm:flex-row sm:gap-6" : "gap-6",
            SHORT_GROWS,
          )}
        >
          {children}
        </div>
        <div className="flex justify-end gap-2 px-6 pt-4 pb-5">
          {footer ?? (
            <Button type="button" onClick={onClose}>
              {closeLabel}
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
