import { type MouseEvent as ReactMouseEvent, useRef, useState } from "react"
import { observeDrag } from "../components/StepEditor/observeDrag"
import { dragTravel } from "../components/ui/dragSpeed"

export interface ScrubNumberProps {
  label: string
  value: number
  min: number
  max: number
  step: number
  format?: (value: number) => string
  // how typed text reads; the first number in it by default
  parse?: (text: string) => number | null
  onChange: (value: number) => void
  // a drag is one edit: it starts on the first move and ends on release
  onStart?: () => void
  onEnd?: () => void
}

const parseNumber = (text: string) => {
  const number = Number.parseFloat(text.replace(/[^0-9.-]/g, ""))
  return Number.isFinite(number) ? number : null
}

/**
 * A number that drags like the app's Stepper value: pressed and moved up or
 * down it changes, slowly by a step and quickly across the range; a press
 * that never moves lets it be typed in, and arrow keys step it.
 */
export function ScrubNumber(props: ScrubNumberProps) {
  const { label, value, min, max, step, format = String } = props
  const parse = props.parse ?? parseNumber
  // a drag outlives the render it began in, so it calls the latest handlers
  const latest = useRef(props)
  latest.current = props
  const [draft, setDraft] = useState<string | null>(null)
  // Escape leaves the field without committing what was typed
  const cancelled = useRef(false)
  // Focus displays rounded text; only typing makes that text a new value.
  const edited = useRef(false)
  const decimals = String(step).split(".")[1]?.length ?? 0
  const tidy = (number: number) =>
    Number(Math.min(max, Math.max(min, number)).toFixed(decimals))

  const dragFrom = (from: number) => {
    const travel = dragTravel((max - min) / step)
    let held = false
    // a drag taken over from typing starts at the typed value, not this one
    let last = value
    return {
      move: (y: number) => {
        if (!held) {
          held = true
          latest.current.onStart?.()
          // the mouse is hidden, and the page ignores it, until the drag ends
          document.documentElement.dataset.midiseqDragging = ""
        }
        const travelled = from + Math.round(travel.move(y)) * step
        const next = tidy(travelled)
        // only a drag past a limit is pulled back to it
        if (Math.abs(next - travelled) > step / 2) {
          travel.set(Math.round((next - from) / step))
        }
        if (next !== last) {
          last = next
          latest.current.onChange(next)
        }
      },
      end: () => {
        if (held) {
          latest.current.onEnd?.()
          delete document.documentElement.dataset.midiseqDragging
        }
      },
    }
  }

  // Pressed while not being typed in, the value drags; a press that never
  // moves focuses it. Once focused, the mouse selects text, unless it heads
  // up or down: then what was typed is kept, and the value drags on from it.
  const onMouseDown = (event: ReactMouseEvent<HTMLInputElement>) => {
    const input = event.currentTarget
    if (event.button !== 0) return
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

  const typed = () => (draft === null ? null : parse(draft))

  const takeOver = (input: HTMLInputElement) => {
    const from = typed()
    window.getSelection()?.removeAllRanges()
    cancelled.current = true
    input.blur()
    return dragFrom(from === null ? value : tidy(from))
  }

  const commit = () => {
    const parsed = cancelled.current || !edited.current ? null : typed()
    edited.current = false
    cancelled.current = false
    setDraft(null)
    if (parsed !== null && tidy(parsed) !== value) onChangeOnce(tidy(parsed))
  }

  const onChangeOnce = (next: number) => {
    latest.current.onStart?.()
    latest.current.onChange(next)
    latest.current.onEnd?.()
  }

  return (
    <input
      className="te-scrub"
      role="spinbutton"
      inputMode="decimal"
      spellCheck={false}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={format(value)}
      value={draft ?? format(value)}
      onMouseDown={onMouseDown}
      onFocus={(event) => {
        edited.current = false
        setDraft(format(value))
        // a click places the caret after focus, so the select waits for it
        const input = event.currentTarget
        requestAnimationFrame(() => {
          if (document.activeElement === input) input.select()
        })
      }}
      onChange={(event) => {
        edited.current = true
        setDraft(event.target.value)
      }}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.currentTarget.blur()
        } else if (event.key === "Escape") {
          cancelled.current = true
          event.currentTarget.blur()
        } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
          event.preventDefault()
          const by =
            (event.key === "ArrowUp" ? 1 : -1) * (event.shiftKey ? 10 : 1)
          const next = tidy((typed() ?? value) + by * step)
          setDraft(format(next))
          if (next !== value) onChangeOnce(next)
        }
      }}
    />
  )
}
