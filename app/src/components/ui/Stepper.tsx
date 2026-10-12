import MinusIcon from "mdi-react/MinusIcon"
import PlusIcon from "mdi-react/PlusIcon"
import {
  FC,
  MouseEvent as ReactMouseEvent,
  ReactNode,
  useRef,
  useState,
} from "react"
import { useStores } from "../../hooks/useStores"
import { observeDrag } from "../StepEditor/observeDrag"
import { cn } from "./cn"
import { dragTravel } from "./dragSpeed"

// The buttons and the value are one bordered field, the buttons inside it at
// either end: bare glyphs, lit only while hovered.
const STEP =
  "ds-stepper-button flex w-[1.6rem] flex-none items-center justify-center"

// The value fills the field between the buttons, centred. Hovered, the whole
// field is faintly lit, as something that can be pressed; typed in, its
// border takes the focus colour. A label around the stepper passes its hover
// on to the value, so a hovered button doesn't light the field too.
const VALUE =
  "ds-stepper-value order-2 box-border flex min-w-0 grow items-center justify-center bg-transparent text-center font-mono text-body outline-none"

// A marker drawn over the value's left end, just past the down button. It
// lets the mouse through to the value.
const MARKER =
  "pointer-events-none absolute top-1/2 left-[2.1rem] flex -translate-y-1/2 items-center"

// A plain number is typed as one: "3", "+3" and "3.2" all read as 3.
const parseWhole = (text: string) => {
  const number = Number.parseFloat(text.replace(/[^0-9.-]/g, ""))
  return Number.isFinite(number) ? Math.round(number) : null
}

export interface StepperProps {
  value: number
  min: number
  max: number
  step?: number
  label: string
  format?: (value: number) => string
  // how a typed value reads; a plain number, shown as it is, reads as a
  // whole number without one
  parse?: (text: string) => number | null
  // narrows what can be typed, character by character
  sanitize?: (text: string) => string
  // the value is shown in the error colour, as one that is wrong
  invalid?: boolean
  // shown over the value's left end
  marker?: ReactNode
  // a name for the value inside the field, just before it, where there is
  // no room for one above
  inlineLabel?: string
  onChange: (value: number) => void
}

export const Stepper: FC<StepperProps> = ({
  value,
  min,
  max,
  step = 1,
  label,
  format,
  parse: given,
  sanitize,
  invalid = false,
  marker,
  inlineLabel,
  onChange,
}) => {
  const parse = given ?? (format === undefined ? parseWhole : undefined)
  const tone = invalid ? "text-error" : undefined
  const clamp = (next: number) => Math.min(max, Math.max(min, next))
  const [draft, setDraft] = useState<string | null>(null)
  // outside the app's stores, as in a lone test, a drag just isn't one edit
  const history = useStores()?.history
  // the value a drag last set, so a move that lands on it again stays quiet
  const dragged = useRef(value)

  // Drags the value up or down from `from`, a slow drag stepping by one and
  // a quick one sweeping the range. `move` takes how far the mouse is from
  // where it went down.
  const dragFrom = (from: number) => {
    const travel = dragTravel((max - min) / step)
    let held = false
    dragged.current = from
    return {
      move: (y: number) => {
        if (!held) {
          held = true
          history?.hold()
          // the mouse is hidden, and the page ignores it, until the drag ends
          document.documentElement.dataset.midiseqDragging = ""
        }
        const travelled = from + Math.round(travel.move(y)) * step
        const next = clamp(travelled)
        // Only a drag past a limit is pulled back to it. One that merely
        // starts at a limit moves off it, however small its first moves.
        if (next !== travelled) {
          travel.set((next - from) / step)
        }
        if (next !== dragged.current) {
          dragged.current = next
          onChange(next)
        }
      },
      end: () => {
        if (held) {
          history?.release()
          delete document.documentElement.dataset.midiseqDragging
        }
      },
    }
  }

  // Pressed while not being typed in, the value drags rather than focusing;
  // a press that never moves focuses it after all, if it can be typed in.
  // Once focused, the mouse selects text as usual, unless it heads up or
  // down: then what was typed is kept, and the value drags on from it.
  const onMouseDown = (event: ReactMouseEvent<HTMLElement>) => {
    const input = event.currentTarget
    if (event.button !== 0) {
      return
    }
    if (document.activeElement !== input) {
      event.preventDefault()
      const drag = dragFrom(value)
      observeDrag(event.nativeEvent, {
        onMove: (_, { y }) => drag.move(y),
        onUp: drag.end,
        onClick: () => input.focus(),
      })
      return
    }
    // undecided until the mouse first moves, then a drag or null for text
    let drag: ReturnType<typeof dragFrom> | null | undefined
    observeDrag(event.nativeEvent, {
      onMove: (_, { x, y }) => {
        if (drag === undefined) {
          drag = Math.abs(y) > Math.abs(x) ? takeOver(input) : null
        }
        drag?.move(y)
      },
      onUp: () => drag?.end(),
    })
  }

  // A focused value given over to a drag: the typing is committed, the
  // field shows the value live as it is dragged, and the drag starts from
  // what the typing came to. The field keeps the focus (never blur(): the
  // focus would fall to the page, WCAG 2.4.3), and takes typing again,
  // all selected, once the drag ends.
  const takeOver = (input: HTMLElement) => {
    const typed = draft === null ? null : (parse?.(draft) ?? null)
    const from = typed === null ? value : clamp(typed)
    if (typed !== null && from !== value) {
      onChange(from)
    }
    setDraft(null)
    window.getSelection()?.removeAllRanges()
    const drag = dragFrom(from)
    return {
      move: drag.move,
      end: () => {
        drag.end()
        if (input instanceof HTMLInputElement) {
          requestAnimationFrame(() => input.select())
        }
      },
    }
  }

  // Settles what was typed, the field keeping the focus with the value it
  // came to shown as itself (formatted, draft null) and all selected, so
  // more typing replaces it.
  const settle = (input: HTMLInputElement) => {
    const parsed = draft === null ? null : (parse?.(draft) ?? null)
    const next = parsed === null ? value : clamp(parsed)
    if (next !== value) {
      onChange(next)
    }
    setDraft(null)
    requestAnimationFrame(() => input.select())
  }

  const commit = () => {
    if (draft === null) {
      return
    }
    const parsed = parse?.(draft) ?? null
    setDraft(null)
    if (parsed !== null) {
      onChange(clamp(parsed))
    }
  }

  return (
    // The value comes first, the buttons placed either side of it: a label
    // around the stepper names its first control, which would otherwise be
    // the down button, pressed by a click on the label.
    <div className="ds-stepper relative box-border flex items-stretch border">
      {inlineLabel !== undefined && (
        <span
          aria-hidden
          className="pointer-events-none order-2 flex flex-none items-center pl-1 text-small text-fg-tertiary"
        >
          {inlineLabel}
        </span>
      )}
      {parse === undefined ? (
        <span
          className={cn(VALUE, tone, "cursor-ns-resize select-none")}
          onMouseDown={onMouseDown}
        >
          {format === undefined ? value : format(value)}
        </span>
      ) : (
        // Looks exactly like the plain value until it is focused, when it
        // becomes an ordinary text field.
        <input
          aria-label={label}
          aria-invalid={invalid || undefined}
          className={cn(
            VALUE,
            "w-full cursor-ns-resize focus:cursor-text",
            tone,
          )}
          value={
            draft ?? (format === undefined ? String(value) : format(value))
          }
          onMouseDown={onMouseDown}
          onFocus={(event) => {
            setDraft(String(value))
            // A click places the caret after focus, so the select waits for
            // that to have happened. select() focuses on its own, so it only
            // runs while the field still has focus.
            const input = event.currentTarget
            requestAnimationFrame(() => {
              if (document.activeElement === input) {
                input.select()
              }
            })
          }}
          onChange={(event) =>
            setDraft(sanitize?.(event.target.value) ?? event.target.value)
          }
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              settle(event.currentTarget)
            } else if (
              event.key === "Escape" &&
              draft !== null &&
              draft !== String(value)
            ) {
              // undoes the typing, and only that: preventDefault tells the
              // dialog or sheet around it to stay open. With nothing typed
              // to undo, Escape is the dialog's.
              event.preventDefault()
              setDraft(null)
              const input = event.currentTarget
              requestAnimationFrame(() => input.select())
            }
          }}
        />
      )}
      <button
        type="button"
        className={cn(STEP, "order-1")}
        aria-label={`${label} down`}
        disabled={value <= min}
        onClick={() => onChange(clamp(value - step))}
      >
        <MinusIcon size={14} />
      </button>
      <button
        type="button"
        className={cn(STEP, "order-3")}
        aria-label={`${label} up`}
        disabled={value >= max}
        onClick={() => onChange(clamp(value + step))}
      >
        <PlusIcon size={14} />
      </button>
      {marker !== undefined && <span className={MARKER}>{marker}</span>}
    </div>
  )
}
