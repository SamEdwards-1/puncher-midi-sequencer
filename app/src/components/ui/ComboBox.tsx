import CheckIcon from "mdi-react/CheckIcon"
import ChevronDownIcon from "mdi-react/ChevronDownIcon"
import {
  CSSProperties,
  KeyboardEvent,
  MouseEvent as ReactMouseEvent,
  ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react"
import { useStores } from "../../hooks/useStores"
import { observeDrag } from "../StepEditor/observeDrag"
import { cn } from "./cn"
import { dragTravel } from "./dragSpeed"

export interface ComboOption<T> {
  value: T
  label: string
  // drawn before the label in the list, which alone is what is typed,
  // searched and read out
  icon?: ReactNode
  // drawn in a column of its own at the list's right, such as a rule's
  // cycle; the label still says it
  hint?: ReactNode
  // drawn after the label in a column of its own, lined up down the list,
  // such as a rhythm's dots; the label still says what it is. Not for a
  // list whose options have icons, which would take a column of their own
  detail?: ReactNode
  // options under the same heading sit together, one after another; one
  // with none after them is set apart by a line
  group?: string
}

// The list is never taller than this (or a tall one than TALL_HEIGHT), and
// is kept this far from the window's edges; it opens upwards where it has
// more room there.
const LIST_HEIGHT = 288
const TALL_HEIGHT = 480
const MARGIN = 8
// how wide a column of a list in two has to be able to get for there to be
// room for the second
const COLUMN_WIDTH = 400

/**
 * The shown options split into two columns at a heading, as near the middle
 * as one is, so no group is broken across them: the index in `shown` the
 * second column starts at, or `shown.length` where there is no heading to
 * split at.
 */
export const columnBreak = <T,>(shown: readonly ComboOption<T>[]): number => {
  const half = shown.length / 2
  let best = shown.length
  shown.forEach((option, index) => {
    if (
      index > 0 &&
      option.group !== undefined &&
      option.group !== shown[index - 1].group &&
      Math.abs(index - half) < Math.abs(best - half)
    ) {
      best = index
    }
  })
  return best
}

// The list goes in the top layer where the browser has one; elsewhere, as
// in jsdom, a popover is only ever hidden.
const POPOVER =
  typeof HTMLElement !== "undefined" && "showPopover" in HTMLElement.prototype
    ? "manual"
    : undefined

/**
 * The options whose labels hold what is typed, in their own order, or all of
 * them when nothing is.
 */
export const filterOptions = <T,>(
  options: readonly ComboOption<T>[],
  query: string | null,
): readonly ComboOption<T>[] => {
  const text = query?.trim().toLowerCase() ?? ""
  return text === ""
    ? options
    : options.filter((option) => option.label.toLowerCase().includes(text))
}

// the option to light first among those a typed text leaves: the first that
// starts with it, or else the first
const firstMatch = <T,>(options: readonly ComboOption<T>[], query: string) => {
  const text = query.trim().toLowerCase()
  return Math.max(
    0,
    options.findIndex((option) => option.label.toLowerCase().startsWith(text)),
  )
}

export interface ComboBoxProps<T> {
  value: T
  options: readonly ComboOption<T>[]
  onChange: (value: T) => void
  // its name, where no label around it gives it one
  "aria-label"?: string
  disabled?: boolean
  // the value's icon drawn before it in the field too, as a pace's note
  withIcon?: boolean
  className?: string
  // the list's groups in two columns where the window has room for them
  columns?: boolean
  // a list allowed taller than most, for one with many options to show
  tall?: boolean
  /**
   * the option being looked at in the open list — under the pointer, or
   * lit by the keys or by typing — before it is chosen, and null once none
   * is: the pointer leaves the list, or it closes
   */
  onHighlight?: (value: T | null) => void
}

/**
 * A select split in two: the value, which drags up and down the options as
 * a Stepper's number does and, clicked, takes typing that narrows the list
 * to the options it matches; and the arrow beside it, which opens the whole
 * list. Enter, or a click, picks the lit option; Escape leaves the value as
 * it was.
 */
export const ComboBox = <T,>({
  value,
  options,
  onChange,
  "aria-label": label,
  disabled = false,
  withIcon = false,
  className,
  columns = false,
  tall = false,
  onHighlight,
}: ComboBoxProps<T>): ReactNode => {
  const [open, setOpen] = useState(false)
  const [dragging, setDragging] = useState(false)
  // what has been typed, or null while the value shows as itself
  const [query, setQuery] = useState<string | null>(null)
  const [active, setActive] = useState(0)
  // whether the lit option is being looked at: pointed at, or lit by the
  // keys or by typing, rather than lit only as the list opened on the value
  const [looking, setLooking] = useState(false)
  const [place, setPlace] = useState<CSSProperties>({})
  const [twoColumns, setTwoColumns] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  // typing waits on Enter, a click or leaving the field to be settled; once
  // it is, leaving the field doesn't settle it again
  const typing = useRef(false)
  const id = useId()
  // outside the app's stores, as in a lone test, a drag just isn't one edit
  const history = useStores()?.history

  const selected = options.findIndex((option) => Object.is(option.value, value))
  const shown = filterOptions(options, query)
  const showing = open || dragging
  const optionId = (index: number) => `${id}-option-${index}`

  const openList = () => {
    setQuery(null)
    setActive(Math.max(0, selected))
    setLooking(false)
    setOpen(true)
  }

  const close = () => {
    typing.current = false
    setQuery(null)
    setLooking(false)
    setOpen(false)
  }

  // Tells the caller what is being looked at as it changes, and that nothing
  // is as the list closes or the box goes.
  const highlighted =
    open && looking && shown[active] !== undefined
      ? { value: shown[active].value }
      : null
  const highlight = useRef(onHighlight)
  highlight.current = onHighlight
  const told = useRef<{ value: T } | null>(null)
  useEffect(() => {
    if (!Object.is(told.current?.value, highlighted?.value)) {
      told.current = highlighted
      highlight.current?.(highlighted === null ? null : highlighted.value)
    }
  })
  useEffect(
    () => () => {
      if (told.current !== null) highlight.current?.(null)
    },
    [],
  )

  const pick = (option: ComboOption<T> | undefined) => {
    if (option !== undefined && !Object.is(option.value, value)) {
      onChange(option.value)
    }
    close()
  }

  // The list hangs under the box, or over it where there is more room, and
  // follows it as the page scrolls — but not as the list itself does.
  useLayoutEffect(() => {
    if (!showing) {
      return
    }
    const update = () => {
      const edges = box.current?.getBoundingClientRect()
      if (edges === undefined) {
        return
      }
      const height = tall ? TALL_HEIGHT : LIST_HEIGHT
      const below = window.innerHeight - edges.bottom - MARGIN
      const above = edges.top - MARGIN
      const up = below < height && above > below
      const room = window.innerWidth - edges.left - MARGIN
      setTwoColumns(columns && room >= COLUMN_WIDTH * 2)
      setPlace({
        left: edges.left,
        minWidth: edges.width,
        maxWidth: Math.max(edges.width, room),
        maxHeight: Math.min(height, up ? above : below),
        ...(up
          ? { bottom: window.innerHeight - edges.top + 2 }
          : { top: edges.bottom + 2 }),
      })
    }
    update()
    // In the top layer, over every stacking context the field is in — a
    // voice card's strip, a lane on the move — and so over what sits on top
    // of those, as the notices link does; and still in the field's tree,
    // for its theme and for the clicks a panel it is in counts as its own.
    list.current?.showPopover?.()
    const onScroll = (event: Event) => {
      if (!list.current?.contains(event.target as Node)) {
        update()
      }
    }
    window.addEventListener("scroll", onScroll, true)
    window.addEventListener("resize", update)
    return () => {
      window.removeEventListener("scroll", onScroll, true)
      window.removeEventListener("resize", update)
    }
  }, [showing, tall, columns])

  // the lit option stays in sight as it moves
  useEffect(() => {
    if (showing) {
      document.getElementById(optionId(active))?.scrollIntoView?.({
        block: "nearest",
      })
    }
  })

  // Pressed while not being typed in, the value drags through the options,
  // down the list as the mouse goes down, and the list shows where it is; a
  // press that never moves focuses it, and opens the list. Once focused, the
  // mouse selects text as usual.
  const onMouseDown = (event: ReactMouseEvent<HTMLInputElement>) => {
    const field = event.currentTarget
    if (event.button !== 0 || document.activeElement === field) {
      return
    }
    event.preventDefault()
    const from = Math.max(0, selected)
    const last = options.length - 1
    // a slow drag steps by one, a quick one sweeps the list
    const travel = dragTravel(last)
    let held = false
    let at = from
    observeDrag(event.nativeEvent, {
      onMove: (_, { y }) => {
        if (!held) {
          held = true
          history?.hold()
          // the mouse is hidden, and the page ignores it, until the drag ends
          document.documentElement.dataset.midiseqDragging = ""
          setQuery(null)
          setDragging(true)
        }
        // down the screen is down the list
        const travelled = from + Math.round(travel.move(-y))
        const next = Math.min(last, Math.max(0, travelled))
        // only a drag past either end is pulled back to it
        if (next !== travelled) {
          travel.set(next - from)
        }
        setActive(next)
        if (next !== at) {
          at = next
          onChange(options[next].value)
        }
      },
      onUp: () => {
        if (held) {
          history?.release()
          delete document.documentElement.dataset.midiseqDragging
          setDragging(false)
        }
      },
      onClick: () => {
        field.focus()
        openList()
      },
    })
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const field = event.currentTarget
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp":
        event.preventDefault()
        if (!open) {
          openList()
        } else if (shown.length > 0) {
          const by = event.key === "ArrowDown" ? 1 : -1
          setActive(Math.min(shown.length - 1, Math.max(0, active + by)))
          setLooking(true)
        }
        break
      case "Enter":
        event.preventDefault()
        if (open) {
          pick(shown[active])
        }
        field.blur()
        break
      case "Escape":
        // closes the list, and only the list, before it leaves the field
        if (open) {
          event.preventDefault()
          event.stopPropagation()
          close()
        } else {
          field.blur()
        }
        break
    }
  }

  // a column for hints, where any option has one, so they line up; and one
  // for details, which lines the labels' columns up too
  const hints = options.some((option) => option.hint !== undefined)
  const details = options.some((option) => option.detail !== undefined)
  // where the second column starts, if the list is in two
  const split = twoColumns ? columnBreak(shown) : shown.length

  // An option, under the heading it starts if it is the first of its group
  // in its column, or set apart by a line if it is the first with none.
  const optionAt = (option: ComboOption<T>, index: number) => {
    const before = index === split ? undefined : shown[index - 1]
    const heading =
      option.group !== before?.group || index === split
        ? option.group
        : undefined
    const apart = option.group === undefined && before?.group !== undefined
    const current = Object.is(option.value, value)
    return (
      <div key={optionId(index)} className="contents">
        {apart && (
          <hr className="col-span-full mx-0 my-1 h-0 border-0 border-t border-solid border-divider" />
        )}
        {heading !== undefined && (
          <span
            data-combobox-group
            className={cn(
              "col-span-full px-3 pt-[0.4rem] pb-[0.2rem] text-fg-tertiary",
              details ? "text-tiny uppercase tracking-[0.06em]" : "text-small",
            )}
          >
            {heading}
          </span>
        )}
        {/* biome-ignore lint/a11y/useFocusableInteractive: the field keeps the focus, and names the lit option as its active descendant */}
        <div
          id={optionId(index)}
          role="option"
          aria-selected={current}
          className={cn(
            "flex cursor-pointer items-center gap-[0.3rem] whitespace-nowrap py-[0.3rem] pr-3 pl-[0.4rem] text-body",
            // in the list's columns, which line every option's parts up
            details && "col-span-full grid grid-cols-subgrid",
            index === active ? "bg-theme text-on-surface" : "text-fg",
          )}
          onMouseMove={() => {
            if (index !== active) setActive(index)
            if (!looking) setLooking(true)
          }}
          onClick={() => {
            pick(option)
            input.current?.blur()
          }}
        >
          <CheckIcon
            size={14}
            className={cn("flex-none", !current && "invisible")}
          />
          {option.icon !== undefined && (
            <span
              aria-hidden="true"
              className="flex h-[1lh] flex-none items-center"
            >
              {option.icon}
            </span>
          )}
          <span data-option-label className="grow">
            {option.label}
          </span>
          {details && (
            <span aria-hidden="true" className="flex items-center pl-3">
              {option.detail}
            </span>
          )}
          {hints && (
            <span
              aria-hidden="true"
              className={cn(
                "flex min-w-[4.5rem] flex-none justify-end pl-4",
                index !== active && "text-fg-secondary",
              )}
            >
              {option.hint}
            </span>
          )}
        </div>
      </div>
    )
  }

  // a column of the list: options in a grid of their parts where they have
  // details, so those line up
  const column = (from: number, to: number) => (
    <div
      className={cn(
        "flex min-w-0 flex-col",
        details &&
          cn(
            "grid content-start",
            hints
              ? "grid-cols-[auto_auto_1fr_auto]"
              : "grid-cols-[auto_auto_1fr]",
          ),
      )}
    >
      {shown.slice(from, to).map((option, at) => optionAt(option, from + at))}
    </div>
  )

  return (
    <div
      ref={box}
      data-combobox
      data-disabled={disabled}
      className={cn("ds-combobox flex min-w-0 border text-body", className)}
    >
      {withIcon && options[selected]?.icon !== undefined && query === null && (
        <span
          aria-hidden="true"
          data-combobox-icon
          className="pointer-events-none flex flex-none items-center pl-[0.4rem] text-fg-secondary"
        >
          {options[selected].icon}
        </span>
      )}
      <input
        ref={input}
        role="combobox"
        aria-label={label}
        aria-expanded={showing}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={
          showing && shown.length > 0 ? optionId(active) : undefined
        }
        disabled={disabled}
        autoComplete="off"
        spellCheck={false}
        className="w-full min-w-0 grow cursor-ns-resize truncate bg-transparent pl-[0.4rem] font-normal outline-none focus:cursor-text disabled:cursor-default"
        value={query ?? options[selected]?.label ?? ""}
        onMouseDown={disabled ? undefined : onMouseDown}
        onFocus={(event) => {
          // A click places the caret after focus, so the select waits for
          // that to have happened, and only runs while the field still has
          // focus.
          const field = event.currentTarget
          requestAnimationFrame(() => {
            if (document.activeElement === field) {
              field.select()
            }
          })
        }}
        onChange={(event) => {
          const text = event.target.value
          typing.current = true
          setQuery(text)
          setActive(firstMatch(filterOptions(options, text), text))
          setLooking(text.trim() !== "")
          setOpen(true)
        }}
        // Leaving it after typing takes the lit option, as Enter would;
        // leaving it otherwise leaves the value as it is.
        onBlur={() => (typing.current ? pick(shown[active]) : close())}
        onKeyDown={onKeyDown}
      />
      {/* Not a button, which the field's label would name after itself; it
          keeps the focus in the field, which the keyboard opens the list
          from. */}
      <span
        aria-hidden
        data-combobox-arrow
        className={cn(
          "flex w-[1.4rem] flex-none items-center justify-center text-fg-secondary",
          !disabled && "cursor-pointer hover:text-fg",
        )}
        onClick={(event) => event.preventDefault()}
        onMouseDown={(event) => {
          event.preventDefault()
          if (disabled || event.button !== 0) {
            return
          }
          if (open) {
            close()
          } else {
            input.current?.focus()
            openList()
          }
        }}
      >
        <ChevronDownIcon size={16} />
      </span>
      {showing && (
        <div
          ref={list}
          id={`${id}-list`}
          role="listbox"
          popover={POPOVER}
          style={place}
          data-columns={split < shown.length ? 2 : 1}
          className={cn(
            "fixed inset-auto z-[60] m-0 overflow-y-auto ds-popover border px-0 py-1 text-fg shadow-[0_1rem_3rem_var(--midiseq-shadow)]",
            split < shown.length
              ? "grid grid-cols-2 divide-x divide-divider"
              : "flex flex-col",
          )}
          // a press on the list keeps the focus in the field
          onMouseDown={(event) => event.preventDefault()}
          // and the label around the field doesn't hand it the click
          onClick={(event) => event.preventDefault()}
          // an option is looked at only while the pointer is on it
          onMouseLeave={() => setLooking(false)}
        >
          {shown.length === 0 && (
            <span className="px-3 py-[0.3rem] text-body text-fg-tertiary">
              —
            </span>
          )}
          {split < shown.length ? (
            <>
              {column(0, split)}
              {column(split, shown.length)}
            </>
          ) : details ? (
            column(0, shown.length)
          ) : (
            shown.map(optionAt)
          )}
        </div>
      )}
    </div>
  )
}
