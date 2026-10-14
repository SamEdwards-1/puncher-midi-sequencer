import {
  FC,
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"
import { cn } from "./cn"
import { ChevronDownIcon } from "./mdi"

// a menu-bar title: flat rather than a pill, lit while it is open
const TITLE = "flex h-8 items-center gap-1 rounded-control text-body"
const TITLE_OPEN = "bg-background-secondary text-fg"
const TITLE_SHUT = "text-fg-secondary hover:bg-highlight hover:text-fg"

// the items that can be chosen, in order
const enabledItems = (menu: HTMLElement | null) =>
  Array.from(
    menu?.querySelectorAll<HTMLElement>(
      "[role='menuitem']:not(:disabled):not([aria-disabled='true'])",
    ) ?? [],
  )

/**
 * The arrow keys, Home and End move the focus between a menu's items, round
 * from the last to the first (the WAI-ARIA menu pattern).
 */
const moveInMenu = (
  event: ReactKeyboardEvent<HTMLElement>,
  menu: HTMLElement | null,
) => {
  const all = enabledItems(menu)
  const current = all.indexOf(document.activeElement as HTMLElement)
  const next =
    event.key === "ArrowDown"
      ? (current + 1) % all.length
      : event.key === "ArrowUp"
        ? (current - 1 + all.length) % all.length
        : event.key === "Home"
          ? 0
          : event.key === "End"
            ? all.length - 1
            : null
  if (next !== null) {
    event.preventDefault()
    all[next]?.focus()
  }
}

/**
 * A menu-bar title and the menu it opens, a WAI-ARIA menu button. Opened,
 * the focus goes to its first item (Up arrow on the title: its last), the
 * arrow keys, Home and End move between them, and Escape or choosing an item
 * gives the focus back to the title (WCAG 2.4.3, 4.1.2). Tab, a click
 * anywhere else, or the focus leaving it closes it where the focus went.
 * `children` gets a way to close it, for items that act. With an `icon`, as
 * on a phone, the title is the icon alone, named for screen readers, and a
 * menu taller than the window scrolls.
 */
export const MenuBarMenu: FC<{
  label: string
  icon?: ReactNode
  children: (close: () => void) => ReactNode
}> = ({ label, icon, children }) => {
  // where the focus goes as it opens: its first item or its last
  const [open, setOpen] = useState<"first" | "last" | null>(null)
  const menu = useRef<HTMLDivElement>(null)
  const title = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  // Closes it with the focus back on the title. It goes there before an
  // item acts, so a dialog the item opens gives the focus back to the title
  // in turn as it closes.
  const close = () => {
    setOpen(null)
    title.current?.focus({ preventScroll: true })
  }

  useEffect(() => {
    if (open === null) {
      return
    }
    const items = enabledItems(list.current)
    const first = open === "first" ? items[0] : items[items.length - 1]
    first?.focus({ preventScroll: true })
    // the title is inside too, so its own click still toggles
    const onPointerDown = (event: PointerEvent) => {
      if (!menu.current?.contains(event.target as Node)) {
        setOpen(null)
      }
    }
    // Escape with the focus outside it, as after a press that focused
    // nothing; from inside, the menu's own handler has taken it already
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) {
        setOpen(null)
      }
    }
    window.addEventListener("pointerdown", onPointerDown)
    window.addEventListener("keydown", onKeyDown)
    return () => {
      window.removeEventListener("pointerdown", onPointerDown)
      window.removeEventListener("keydown", onKeyDown)
    }
  }, [open])

  return (
    <div
      ref={menu}
      className="relative flex items-center"
      onBlur={(event) => {
        if (
          event.relatedTarget instanceof Node &&
          !event.currentTarget.contains(event.relatedTarget)
        ) {
          setOpen(null)
        }
      }}
      onKeyDown={(event) => {
        if (open !== null && event.key === "Escape") {
          event.preventDefault()
          close()
        } else if (open !== null && event.key === "Tab") {
          setOpen(null)
        }
      }}
    >
      <button
        ref={title}
        type="button"
        aria-expanded={open !== null}
        aria-haspopup="menu"
        aria-label={icon === undefined ? undefined : label}
        title={icon === undefined ? undefined : label}
        className={cn(
          TITLE,
          icon === undefined ? "pe-2 ps-3" : "w-8 justify-center",
          open !== null ? TITLE_OPEN : TITLE_SHUT,
        )}
        onClick={() => setOpen(open === null ? "first" : null)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault()
            setOpen(event.key === "ArrowDown" ? "first" : "last")
          }
        }}
      >
        {icon ?? (
          <>
            {label}
            <ChevronDownIcon size={16} />
          </>
        )}
      </button>
      {open !== null && (
        // as wide as its longest item, not the title it hangs from, so a
        // longer language's items don't wrap. Above the sticky toolbar,
        // without trapping the header's dialogs in a stacking context.
        <div
          ref={list}
          role="menu"
          aria-label={label}
          className={cn(
            "absolute top-[calc(100%+0.25rem)] start-0 z-30 w-max",
            icon !== undefined &&
              "max-h-[calc(100dvh-4rem)] max-w-[calc(100vw-1rem)] overflow-y-auto",
            LIST,
          )}
          onKeyDown={(event) => moveInMenu(event, list.current)}
        >
          {children(close)}
        </div>
      )}
    </div>
  )
}

const LIST = "ds-popover flex min-w-[10rem] flex-col border py-1"

/** A menu-bar title that acts rather than opening a list. */
export const MenuBarButton: FC<{
  active?: boolean
  // what it opens, said before it is pressed (4.1.2)
  popup?: "dialog"
  onClick: () => void
  children: ReactNode
}> = ({ active = false, popup, onClick, children }) => (
  <button
    type="button"
    className={cn(TITLE, "px-3", active ? TITLE_OPEN : TITLE_SHUT)}
    aria-haspopup={popup}
    onClick={onClick}
  >
    {children}
  </button>
)

/** A menu-bar title that goes to another page, in a tab of its own. */
export const MenuBarLink: FC<{ href: string; children: ReactNode }> = ({
  href,
  children,
}) => (
  <a
    href={href}
    target="_blank"
    rel="noopener"
    className={cn(TITLE, "px-3 no-underline", TITLE_SHUT)}
  >
    {children}
  </a>
)

/** One item: it closes the menu and then acts. A shortcut shows on the right. */
export const MenuItem: FC<{
  onSelect: () => void | Promise<void>
  close: () => void
  shortcut?: string
  disabled?: boolean
  // the id of what describes it, such as a lane's "(off)"
  describedBy?: string
  children: ReactNode
}> = ({
  onSelect,
  close,
  shortcut,
  disabled = false,
  describedBy,
  children,
}) => (
  // focused by the menu's arrow keys, not by Tab, which leaves the menu
  <button
    type="button"
    role="menuitem"
    tabIndex={-1}
    aria-describedby={describedBy}
    disabled={disabled}
    className="ds-menu-item flex items-center gap-6 px-4 py-2 text-start text-body"
    onClick={() => {
      close()
      void onSelect()
    }}
  >
    <span className="grow">{children}</span>
    {shortcut !== undefined && (
      <span aria-hidden className="text-small text-fg-tertiary">
        {shortcut}
      </span>
    )}
  </button>
)

/** An item that goes to another page, in a tab of its own. */
export const MenuLinkItem: FC<{
  href: string
  close: () => void
  children: ReactNode
}> = ({ href, close, children }) => (
  <a
    href={href}
    target="_blank"
    rel="noopener"
    role="menuitem"
    tabIndex={-1}
    className="ds-menu-item flex items-center px-4 py-2 text-body no-underline hover:bg-highlight"
    onClick={close}
  >
    {children}
  </a>
)

export interface Point {
  x: number
  y: number
}

/**
 * Where a context menu opens: at the pointer for a right-click, or, opened
 * from the keyboard, where there is no pointer, at the middle of what has
 * the focus.
 */
export const menuPoint = (event: ReactMouseEvent<HTMLElement>): Point => {
  if (event.clientX !== 0 || event.clientY !== 0) {
    return { x: event.clientX, y: event.clientY }
  }
  const { left, top, width, height } =
    event.currentTarget.getBoundingClientRect()
  return { x: left + width / 2, y: top + height / 2 }
}

const MARGIN = 8

/**
 * A list of items opened at a point, by a right-click. It is nudged back
 * inside the window once its size is known, and takes the focus, which the
 * arrow keys move between its items. A click anywhere else, Escape, or
 * scrolling closes it, and the focus goes back where it was; Tab out of it
 * closes it too, the focus staying where Tab took it.
 */
// in jsdom, which has no top layer, a popover is only ever hidden
const POPOVER =
  typeof HTMLElement !== "undefined" && "showPopover" in HTMLElement.prototype
    ? "manual"
    : undefined

export const ContextMenu: FC<{
  label: string
  at: Point
  onClose: () => void
  children: (close: () => void) => ReactNode
}> = ({ label, at: requestedAt, onClose, children }) => {
  const menu = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState(requestedAt)
  // the latest, so a parent's new function doesn't reopen the listeners
  const close = useRef(onClose)
  close.current = onClose
  // whether the focus goes back where it was as the menu closes: not once
  // it has gone somewhere else on purpose
  const restore = useRef(true)
  // set while the focus is being put back, so that blur is not taken for Tab
  const restoring = useRef(false)

  useLayoutEffect(() => {
    const element = menu.current
    if (element === null) {
      return
    }
    // above everything, where a parent's stacking would let what comes
    // after it paint over the menu
    if (!element.matches(":popover-open")) element.showPopover?.()
    const { width, height } = element.getBoundingClientRect()
    setAt({
      x: Math.min(
        Math.max(MARGIN, requestedAt.x),
        window.innerWidth - width - MARGIN,
      ),
      y: Math.min(
        Math.max(MARGIN, requestedAt.y),
        window.innerHeight - height - MARGIN,
      ),
    })
  }, [requestedAt])

  useEffect(() => {
    const before = document.activeElement
    enabledItems(menu.current)[0]?.focus()
    const onPointerDown = (event: PointerEvent) => {
      if (!menu.current?.contains(event.target as Node)) {
        close.current()
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        close.current()
      }
    }
    const onScroll = (event: Event) => {
      if (!menu.current?.contains(event.target as Node)) {
        close.current()
      }
    }
    const onBlur = () => close.current()
    window.addEventListener("pointerdown", onPointerDown)
    window.addEventListener("keydown", onKeyDown)
    // capturing, to hear a scroll anywhere on the page
    window.addEventListener("scroll", onScroll, true)
    window.addEventListener("resize", onBlur)
    window.addEventListener("blur", onBlur)
    return () => {
      window.removeEventListener("pointerdown", onPointerDown)
      window.removeEventListener("keydown", onKeyDown)
      window.removeEventListener("scroll", onScroll, true)
      window.removeEventListener("resize", onBlur)
      window.removeEventListener("blur", onBlur)
      if (before instanceof HTMLElement && restore.current) {
        // Our own move, not the user's: the blur it fires must not close
        // the menu. StrictMode (App.tsx) runs this cleanup and the effect
        // again on mount with the menu still there, and without the flag
        // a right-click with the focus on something closed it at once.
        restoring.current = true
        before.focus({ preventScroll: true })
        restoring.current = false
      }
    }
  }, [])

  // Fixed to the window, but kept within the app, whose styles it needs:
  // render it outside anything transformed, which would move it. It goes in
  // the top layer where the browser has one, as a combo box's list does.
  return (
    <div
      ref={menu}
      role="menu"
      aria-label={label}
      popover={POPOVER}
      className={cn("fixed inset-auto z-30 m-0 px-0", LIST)}
      style={{ left: at.x, top: at.y }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          // the menu's alone, not the dialog's or sheet's around it
          event.preventDefault()
          close.current()
        } else {
          moveInMenu(event, menu.current)
        }
      }}
      // Tab, or a click on something focusable, takes the focus out: the
      // menu closes rather than stay open over the page, and the focus is
      // left where it went (WCAG 2.4.11)
      onBlur={(event) => {
        if (
          !restoring.current &&
          event.relatedTarget instanceof Node &&
          !event.currentTarget.contains(event.relatedTarget)
        ) {
          restore.current = false
          close.current()
        }
      }}
      // a right-click on the menu is not another page's menu
      onContextMenu={(event) => event.preventDefault()}
    >
      {children(() => close.current())}
    </div>
  )
}

/** Items that go together, under a heading of their own. */
export const MenuGroup: FC<{ label: string; children: ReactNode }> = ({
  label,
  children,
}) => (
  // biome-ignore lint/a11y/useSemanticElements: a fieldset is for form controls, not menu items
  <div role="group" aria-label={label} className="flex flex-col">
    <div
      aria-hidden
      className="px-4 pt-1 pb-0.5 text-small text-fg-tertiary select-none"
    >
      {label}
    </div>
    {children}
  </div>
)

/** A line between groups of items. */
export const MenuDivider: FC = () => (
  <hr className="mx-0 my-1 h-0 border-0 border-t border-solid border-divider" />
)
