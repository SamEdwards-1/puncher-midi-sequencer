import { VoiceJSON } from "@midiseq/core"
import { FC, memo, ReactNode, RefObject, useLayoutEffect } from "react"
import { DotSize } from "../../design-system/PatternDot"
import {
  useEnvelopeGrid,
  useRollView,
  useRollWidth,
} from "../../hooks/useSequencerView"
import { rollColumns } from "../StepEditor/rulerView"
import { cn } from "../ui/cn"
import { BRIDGE, MARKS, SLUR } from "./laneMarks"
import {
  gapBefore,
  slotMiddle,
  slotStyle,
  Timeline,
  TimelineSlot,
  timeWidth,
  timeX,
  VIEW_LENGTH,
  VIEW_START,
} from "./timeline"

/**
 * Hands the stretch of the step the roll is zoomed in on to the lanes laid
 * out against it, as custom properties on `target` that their rows place
 * everything by (see timeline.ts). Set on the element rather than rendered,
 * so a zoom or a scroll on the roll's ruler moves every dot without the
 * lanes drawing again.
 */
export const TimelineView: FC<{ target: RefObject<HTMLElement | null> }> = ({
  target,
}) => {
  const [view] = useRollView()
  useLayoutEffect(() => {
    const element = target.current
    if (element === null) {
      return
    }
    element.style.setProperty(VIEW_START, String(view.start))
    element.style.setProperty(VIEW_LENGTH, String(view.end - view.start))
    return () => {
      element.style.removeProperty(VIEW_START)
      element.style.removeProperty(VIEW_LENGTH)
    }
  }, [target, view])
  return null
}

/**
 * The roll's columns carried on up behind a lane's dots: its bands shaded in
 * turn and its lines ruled as the roll's are at its zoom, so a dot reads
 * against the beat as the notes under it do.
 */
const TimelineGrid: FC<{ stepBeats: number }> = memo(({ stepBeats }) => {
  const [view] = useRollView()
  const [width] = useRollWidth()
  const [gridBeats] = useEnvelopeGrid()
  // before the roll has measured itself, as wide as it starts out
  const { bands, lines } = rollColumns(view, stepBeats, gridBeats, width || 480)
  return (
    <span
      aria-hidden
      data-timeline-grid
      className="pointer-events-none absolute inset-0"
    >
      {bands.map(({ from, to }) => (
        <span
          key={from}
          className="absolute inset-y-0 bg-[var(--midiseq-roll-band)]"
          style={{
            left: `calc${timeX(from)}`,
            width: `calc${timeWidth(to - from)}`,
          }}
        />
      ))}
      {lines.map(({ time, onBeat }) => (
        <span
          key={time}
          className={cn(
            "absolute inset-y-0 w-px",
            onBeat ? "bg-editor-grid" : "bg-editor-grid-secondary",
          )}
          style={{ left: `calc${timeX(time)}` }}
        />
      ))}
    </span>
  )
})

/**
 * What a lane laid out against the roll draws behind its dots: the roll's
 * columns; a dashed line wherever the pattern comes round again; and a
 * hold's bridge or a tie's slur from a dot to the one the voice comes to
 * next, whole even where the pattern's end comes between them, as the voice
 * plays them. The last dot of the step joins on towards the next step's
 * first, off the step's end.
 *
 * Its `children` are the dots, each placed in its slot (see slotStyle).
 */
export const TimelineRow: FC<{
  voice: VoiceJSON
  timeline: Timeline
  stepBeats: number
  size: DotSize
  children: ReactNode
}> = ({ voice, timeline, stepBeats, size, children }) => {
  const marks = MARKS[size]
  const join = (slot: TimelineSlot) => {
    const { articulation } = voice.pattern[slot.dot] ?? { articulation: "none" }
    if (articulation === "none") {
      return null
    }
    const next = timeline.slots[slot.slot + 1]
    const half = next === undefined ? "end" : "whole"
    const from = slotMiddle(slot, size)
    const to = next === undefined ? timeX(slot.end) : slotMiddle(next, size)
    return (
      <span
        key={`join-${slot.slot}`}
        aria-hidden
        data-join={articulation}
        data-cut={half === "whole" ? undefined : half}
        className={cn(
          "pointer-events-none absolute top-1/2 z-[1] box-border",
          articulation === "hold"
            ? cn("bg-voice opacity-90", marks.bridge, BRIDGE[half])
            : cn("border-voice border-b-0", marks.slur, SLUR[half]),
        )}
        style={{ left: `calc${from}`, width: `calc(${to} - ${from})` }}
      />
    )
  }
  return (
    // As wide as the roll's plot, whose edges cut off what the zoom leaves
    // out, as the roll's do; marks above a dot still show.
    <div
      data-timeline-row
      className="relative min-w-0 self-stretch overflow-x-clip"
    >
      <TimelineGrid stepBeats={stepBeats} />
      {/* in the gap between a pass's last dot and the next's first, in
          the voice's colour */}
      {timeline.seams.map((slot) => (
        <span
          key={slot}
          aria-hidden
          data-timeline-seam
          className={cn(
            "pointer-events-none absolute z-[1] -ml-px w-0 border-l-2 border-dashed border-voice",
            size === "big" ? "inset-y-[8px]" : "inset-y-[3px]",
          )}
          style={{
            left: `calc${gapBefore(timeline.slots[slot - 1], timeline.slots[slot], size)}`,
          }}
        />
      ))}
      {timeline.slots.map(join)}
      {children}
    </div>
  )
}

/**
 * A dot's place in its slot: from the slot's time, as wide as it leaves
 * room for, the height of the row; the dot fills it. A later pass is drawn
 * under the first passes, so laid out afresh it slides out from under the
 * dot it repeats and beneath the others (see laneMotion); one focused is
 * over them all.
 */
export const TimelineSlotBox: FC<{
  slot: TimelineSlot
  size: DotSize
  children: ReactNode
}> = ({ slot, size, children }) => (
  <span
    data-slot={slot.slot}
    className={cn(
      "pointer-events-none absolute inset-y-0 flex items-center has-[:focus-visible]:z-[4] [&>*]:pointer-events-auto",
      slot.repeat ? "z-[2]" : "z-[3]",
    )}
    style={slotStyle(slot, size)}
  >
    {children}
  </span>
)
