/**
 * Dots selected together in the open voice (#310), and the gestures that
 * select them, for VoiceLanes: Shift and a click (or an arrow) through from
 * the dot whose options are open; a box dragged round some with the mouse
 * or a pen; a finger drawn across them after a long press. The selection
 * lives in useDotSelection, where the voice's Presets read it (a preset or
 * an edit there acts on those dots alone); it is only ever in the open
 * voice, and goes with it.
 *
 * The box is the step grid's (SequenceGrid), on one voice's row of dots:
 * past 4 px it is a box, the pointer held so it can leave the row, and the
 * click it ends with switches nothing. On a phone a stroke from a dot
 * paints (VoiceLanes), so a box starts between dots there, and a finger
 * selects only after a long press.
 */
import { VoiceIndex } from "@midiseq/core"
import {
  FC,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  RefObject,
  useEffect,
  useRef,
  useState,
} from "react"
import { useDotSelection } from "../../hooks/useSequencerView"
import { useFormat } from "../../localize/useLocalization"

interface Box {
  left: number
  top: number
  width: number
  height: number
}

// the dot index and voice a dot's element is for, from its data-dot-of
const dotOf = (element: Element | null | undefined) => {
  const [voice, dot] = (
    element?.closest<HTMLElement>("[data-dot-of]")?.dataset.dotOf ?? ""
  )
    .split(":")
    .map(Number)
  return dot === undefined || Number.isNaN(dot) ? null : { voice, dot }
}

export const useDotSelecting = ({
  lanes,
  phone,
  openVoice,
  anchorOf,
}: {
  lanes: RefObject<HTMLElement | null>
  phone: boolean
  /** the voice open for editing, the only one dots are selected in */
  openVoice: VoiceIndex | null
  /** where a range is selected from: the dot whose options are open */
  anchorOf: (voice: VoiceIndex) => number
}) => {
  const [selection, setSelection] = useDotSelection()
  const selectionVoice = selection?.voice
  useEffect(() => {
    if (selectionVoice !== undefined && selectionVoice !== openVoice) {
      setSelection(null)
    }
  }, [selectionVoice, openVoice, setSelection])

  /** The dots from `from` through `to`; none for one dot. */
  const selectRange = (voice: VoiceIndex, from: number, to: number) => {
    const first = Math.min(from, to)
    setSelection(
      from === to
        ? null
        : {
            voice,
            dots: Array.from(
              { length: Math.abs(to - from) + 1 },
              (_, index) => first + index,
            ),
          },
    )
  }
  /** Shift's range from the open dot, for a click or an arrow; false without Shift. */
  const shiftSelect = (
    event: { shiftKey: boolean },
    voice: VoiceIndex,
    dot: number,
  ) => {
    if (!event.shiftKey || voice !== openVoice) {
      return false
    }
    selectRange(voice, anchorOf(voice), dot)
    return true
  }

  // a finger held on a dot of the open voice, then drawn on
  const stroke = useRef<{
    voice: VoiceIndex
    from: number
    pointer: number
  } | null>(null)
  const pressed = useRef<number | null>(null)
  /** A long press landed on a dot: in the open voice, a stroke starts there. */
  const startStroke = (voice: VoiceIndex, dot: number) => {
    if (voice === openVoice && pressed.current !== null) {
      stroke.current = { voice, from: dot, pointer: pressed.current }
    }
  }

  const box = useRef<{
    x: number
    y: number
    voice: VoiceIndex
    pointer: number
    shown: boolean
    touched: string
  } | null>(null)
  // whether the press now ending drew a box, whose click is no click
  const boxed = useRef(false)
  const [block, setBlock] = useState<Box | null>(null)

  const onPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    pressed.current = event.pointerId
    // a box whose press was cancelled, not clicked, leaves no click to eat
    boxed.current = false
    const target = event.target instanceof Element ? event.target : null
    const row = target?.closest<HTMLElement>("[data-dot-row]")
    if (
      event.button !== 0 ||
      event.pointerType === "touch" ||
      event.shiftKey ||
      row == null ||
      openVoice === null ||
      Number(row.dataset.dotRow) !== openVoice ||
      (phone && dotOf(target) !== null)
    ) {
      return
    }
    box.current = {
      x: event.clientX,
      y: event.clientY,
      voice: openVoice,
      pointer: event.pointerId,
      shown: false,
      touched: "",
    }
  }

  const onPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const drawn = stroke.current
    if (drawn !== null && event.pointerId === drawn.pointer) {
      const under = dotOf(
        document.elementFromPoint(event.clientX, event.clientY),
      )
      if (under?.voice === drawn.voice) {
        selectRange(drawn.voice, drawn.from, under.dot)
      }
      return
    }
    const drag = box.current
    const frame = lanes.current
    if (drag === null || frame === null || event.pointerId !== drag.pointer) {
      return
    }
    const left = Math.min(drag.x, event.clientX)
    const top = Math.min(drag.y, event.clientY)
    const right = Math.max(drag.x, event.clientX)
    const bottom = Math.max(drag.y, event.clientY)
    if (!drag.shown) {
      if (right - left < 4 && bottom - top < 4) {
        return
      }
      drag.shown = true
      boxed.current = true
      frame.setPointerCapture?.(event.pointerId)
    }
    const edges = frame.getBoundingClientRect()
    setBlock({
      left: left - edges.left,
      top: top - edges.top,
      width: right - left,
      height: bottom - top,
    })
    const touched = Array.from(
      frame.querySelectorAll<HTMLElement>(
        `[data-dot-row="${drag.voice}"] [data-dot-of]`,
      ),
    ).flatMap((element) => {
      const dot = element.getBoundingClientRect()
      const at = dotOf(element)
      return at !== null &&
        dot.right >= left &&
        dot.left <= right &&
        dot.bottom >= top &&
        dot.top <= bottom
        ? [at.dot]
        : []
    })
    // only when it reaches another dot, so a drag over one never redraws
    const key = touched.join()
    if (key !== drag.touched) {
      drag.touched = key
      setSelection(
        touched.length === 0
          ? null
          : { voice: drag.voice, dots: [...touched].sort((a, b) => a - b) },
      )
    }
  }

  const onPointerEnd = () => {
    stroke.current = null
    box.current = null
    setBlock(null)
  }

  /** Swallows the click a box ends with; true if it did. */
  const swallowBoxClick = (event: ReactMouseEvent<HTMLElement>) => {
    if (!boxed.current) {
      return false
    }
    boxed.current = false
    event.preventDefault()
    event.stopPropagation()
    return true
  }

  return {
    selection,
    clearSelection: () => setSelection(null),
    /** a voice's selected dots, for its row to frame */
    selectionOf: (voice: VoiceIndex) =>
      selection?.voice === voice ? selection.dots : undefined,
    shiftSelect,
    startStroke,
    swallowBoxClick,
    block,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: onPointerEnd,
      onPointerCancel: onPointerEnd,
    },
  }
}

/**
 * The box being dragged, and what is selected, said as it changes for
 * those who can't see the frame round the dots.
 */
export const SelectionMarks: FC<{
  block: Box | null
  selection: { voice: VoiceIndex; dots: readonly number[] } | null
}> = ({ block, selection }) => {
  const format = useFormat()
  return (
    <>
      {block !== null && (
        <div
          aria-hidden
          data-dot-block
          className="pointer-events-none absolute z-20 rounded-sm border border-theme bg-theme/15"
          style={block}
        />
      )}
      <span aria-live="polite" className="sr-only">
        {selection === null
          ? ""
          : format("sequencer-dots-selected", {
              count: selection.dots.length,
              voice: selection.voice + 1,
            })}
      </span>
    </>
  )
}
