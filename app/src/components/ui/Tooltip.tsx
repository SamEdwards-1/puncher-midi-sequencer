import {
  cloneElement,
  type ReactElement,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

// The tooltip goes in the top layer where the browser has one, over every
// stacking context its control is in, such as the sticky sequence row; in
// jsdom, which has none, it stays where it is.
const POPOVER =
  typeof HTMLElement !== "undefined" && "showPopover" in HTMLElement.prototype
    ? "manual"
    : undefined

/** Non-interactive help for a focusable control; remains in its theme scope. */
export function Tooltip({
  children,
  content,
  delay = 350,
}: {
  children: ReactElement<{ "aria-describedby"?: string; title?: string }>
  content: ReactNode
  delay?: number
}) {
  const id = useId()
  const anchor = useRef<HTMLSpanElement>(null)
  const popup = useRef<HTMLSpanElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState({ left: 0, top: 0 })
  const clear = () => clearTimeout(timer.current)
  const close = () => {
    clear()
    setOpen(false)
  }
  const show = () => {
    clear()
    setOpen(true)
  }
  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => {
    if (!open) return
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        clearTimeout(timer.current)
        setOpen(false)
      }
    }
    const reposition = () => setOpen(false)
    window.addEventListener("keydown", dismiss)
    window.addEventListener("scroll", reposition, true)
    window.addEventListener("resize", reposition)
    return () => {
      window.removeEventListener("keydown", dismiss)
      window.removeEventListener("scroll", reposition, true)
      window.removeEventListener("resize", reposition)
    }
  }, [open])
  // Content changes can resize the box without changing whether it is open.
  // biome-ignore lint/correctness/useExhaustiveDependencies: remeasure changed tooltip content
  useLayoutEffect(() => {
    if (!open || !anchor.current || !popup.current) return
    if (POPOVER && !popup.current.matches(":popover-open")) {
      popup.current.showPopover?.()
    }
    const a = anchor.current.getBoundingClientRect()
    const p = popup.current.getBoundingClientRect()
    setAt({
      left: Math.max(
        8,
        Math.min(
          a.left + (a.width - p.width) / 2,
          window.innerWidth - p.width - 8,
        ),
      ),
      top:
        a.top - p.height - 8 >= 8
          ? a.top - p.height - 8
          : Math.min(a.bottom + 8, window.innerHeight - p.height - 8),
    })
  }, [open, content])
  return (
    <span
      ref={anchor}
      className="ds-tooltip-anchor"
      onMouseEnter={() => {
        clear()
        timer.current = setTimeout(show, delay)
      }}
      onMouseLeave={() => {
        clear()
        timer.current = setTimeout(() => setOpen(false), 120)
      }}
      onFocus={show}
      onBlur={close}
      // Escape on the control dismisses the tooltip alone (WCAG 1.4.13):
      // preventDefault tells a dialog or sheet around it to stay open. React
      // runs this before any window listener, a dialog's included.
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.preventDefault()
          close()
        }
      }}
    >
      {cloneElement(children, {
        title: undefined,
        "aria-describedby":
          [children.props["aria-describedby"], open ? id : undefined]
            .filter(Boolean)
            .join(" ") || undefined,
      })}
      {open && (
        <span
          ref={popup}
          id={id}
          role="tooltip"
          className="ds-tooltip"
          popover={POPOVER}
          // a popover's own placement is centred in the window
          style={{ ...at, right: "auto", bottom: "auto", margin: 0 }}
          onMouseEnter={show}
          onMouseLeave={close}
        >
          {content}
        </span>
      )}
    </span>
  )
}
