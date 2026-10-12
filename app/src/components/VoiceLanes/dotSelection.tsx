/**
 * Dots selected together in the open voice (#310), and the gestures that
 * select them, for VoiceLanes: Shift and a click (or an arrow) through from
 * the dot whose options are open; a box dragged across some with the mouse
 * or a pen, in any voice; a finger drawn across them after a long press.
 * The selection lives in useDotSelection, where the voice's Presets read it
 * (a preset or an edit there acts on those dots alone); it is only ever in
 * the open voice, and goes with it. Selecting a dot for its options lets
 * go of it (VoiceLanes selectDot), so a plain click on any dot ends it.
 *
 * The box is the step grid's (SequenceGrid) drag, on one voice's dots: a
 * plain press and drag, from a dot or between them, in the voice open or
 * any other. Past 4 px it is a box, the pointer held so it can leave the
 * row, and the click it ends with switches nothing — but a press on a dot
 * stays a click on that dot until the box reaches another one, so a click
 * that wobbles still switches its dot. It selects the dots of the voice it
 * began in that it reaches across, row by row, whatever else it passes
 * over. A closed voice opens on the first of them as the box is let go, not
 * as it starts, so its dots stay under the pointer while it is dragged; the
 * pips are framed meanwhile. On a phone a stroke from a dot paints
 * (VoiceLanes), so a box starts between dots there, and a finger selects
 * only after a long press.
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
  onOpen,
}: {
  lanes: RefObject<HTMLElement | null>
  phone: boolean
  /** the voice open for editing, the only one dots are selected in */
  openVoice: VoiceIndex | null
  /** where a range is selected from: the dot whose options are open */
  anchorOf: (voice: VoiceIndex) => number
  /** opens a voice on a dot, as a box let go of in a closed voice does */
  onOpen: (voice: VoiceIndex, dot: number) => void
}) => {
  const [selection, setSelection] = useDotSelection()

  const box = useRef<{
    x: number
    y: number
    voice: VoiceIndex
    pointer: number
    // the dot the press began on, which the box leaves a click on until it
    // reaches another
    from: number | null
    shown: boolean
    touched: number[]
  } | null>(null)

  // A selection is only ever in the open voice — but for a box still being
  // dragged in a closed one, which opens it once let go.
  const selectionVoice = selection?.voice
  useEffect(() => {
    if (
      selectionVoice !== undefined &&
      selectionVoice !== openVoice &&
      box.current?.voice !== selectionVoice
    ) {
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

  // whether the press now ending drew a box, whose click is no click
  const boxed = useRef(false)
  const [block, setBlock] = useState<Box | null>(null)

  const onPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    pressed.current = event.pointerId
    // a box whose press was cancelled, not clicked, leaves no click to eat
    boxed.current = false
    const target = event.target instanceof Element ? event.target : null
    const row = target?.closest<HTMLElement>("[data-dot-row]")
    const on = dotOf(target)
    if (
      event.button !== 0 ||
      event.pointerType === "touch" ||
      event.shiftKey ||
      row == null ||
      (phone && on !== null)
    ) {
      return
    }
    box.current = {
      x: event.clientX,
      y: event.clientY,
      voice: Number(row.dataset.dotRow) as VoiceIndex,
      pointer: event.pointerId,
      from: on?.dot ?? null,
      shown: false,
      touched: [],
    }
  }

  // The voice's dots a box reaches: across its x, in a row of the voice's
  // that it reaches down or up into (a phone's open voice has two). Only the
  // voice the box began in, whatever other rows it crosses.
  const reached = (
    frame: HTMLElement,
    voice: VoiceIndex,
    { left, top, right, bottom }: Record<string, number>,
  ) =>
    Array.from(
      frame.querySelectorAll<HTMLElement>(`[data-dot-row="${voice}"]`),
    ).flatMap((row) => {
      const edges = row.getBoundingClientRect()
      if (edges.bottom < top || edges.top > bottom) {
        return []
      }
      return Array.from(
        row.querySelectorAll<HTMLElement>("[data-dot-of]"),
      ).flatMap((element) => {
        const dot = element.getBoundingClientRect()
        const at = dotOf(element)
        return at !== null && dot.right >= left && dot.left <= right
          ? [at.dot]
          : []
      })
    })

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
    const edges = {
      left: Math.min(drag.x, event.clientX),
      top: Math.min(drag.y, event.clientY),
      right: Math.max(drag.x, event.clientX),
      bottom: Math.max(drag.y, event.clientY),
    }
    const { left, top, right, bottom } = edges
    if (!drag.shown && right - left < 4 && bottom - top < 4) {
      return
    }
    const touched = [...new Set(reached(frame, drag.voice, edges))].sort(
      (a, b) => a - b,
    )
    if (!drag.shown) {
      // a press on a dot is still a click on it while it reaches no other
      if (drag.from !== null && touched.every((dot) => dot === drag.from)) {
        return
      }
      drag.shown = true
      boxed.current = true
      frame.setPointerCapture?.(event.pointerId)
    }
    const at = frame.getBoundingClientRect()
    setBlock({
      left: left - at.left,
      top: top - at.top,
      width: right - left,
      height: bottom - top,
    })
    // only when it reaches another dot, so a drag over one never redraws
    if (touched.join() !== drag.touched.join()) {
      drag.touched = touched
      setSelection(
        touched.length === 0 ? null : { voice: drag.voice, dots: touched },
      )
    }
  }

  const end = () => {
    stroke.current = null
    box.current = null
    setBlock(null)
  }
  // Let go of, a box in a closed voice opens it on the first dot it
  // selected, the selection kept; one in the open voice leaves the dot open
  // as it was.
  const onPointerUp = () => {
    const drag = box.current
    end()
    if (drag?.shown && drag.voice !== openVoice && drag.touched.length > 0) {
      onOpen(drag.voice, drag.touched[0])
      setSelection({ voice: drag.voice, dots: drag.touched })
    }
  }
  // Cancelled, a box in a closed voice selects nothing.
  const onPointerCancel = () => {
    const drag = box.current
    end()
    if (drag?.shown && drag.voice !== openVoice) {
      setSelection(null)
    }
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
      onPointerUp,
      onPointerCancel,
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
