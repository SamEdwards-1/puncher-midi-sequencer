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
          style={at}
          onMouseEnter={show}
          onMouseLeave={close}
        >
          {content}
        </span>
      )}
    </span>
  )
}
