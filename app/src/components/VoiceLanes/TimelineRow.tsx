import { VoiceJSON } from "@midiseq/core"
import {
  CSSProperties,
  FC,
  memo,
  ReactNode,
  RefObject,
  useLayoutEffect,
} from "react"
import { DotSize } from "../../design-system/PatternDot"
import {
  useEnvelopeGrid,
  useRollView,
  useRollWidth,
} from "../../hooks/useSequencerView"
import { ROLL_PAD } from "../StepEditor/rollGrid"
import {
  MIN_LABEL_GAP,
  positionLabel,
  rollColumns,
  rulerMarks,
} from "../StepEditor/rulerView"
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
const TimelineGrid: FC<{ stepBeats: number; edged: boolean }> = memo(
  ({ stepBeats, edged }) => {
    const [view] = useRollView()
    const [width] = useRollWidth()
    const [gridBeats] = useEnvelopeGrid()
    // before the roll has measured itself, as wide as it starts out
    const { bands, lines } = rollColumns(
      view,
      stepBeats,
      gridBeats,
      width || 480,
    )
    // An open lane's bands stand on their own shading: no line rules their
    // edges, which would read as a light border down each side.
    const edges = new Set(bands.flatMap(({ from, to }) => [from, to]))
    const ruled = edged ? lines : lines.filter(({ time }) => !edges.has(time))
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
        {ruled.map(({ time, onBeat }) => (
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
  },
)

// The row's left and right edges cut dots off as the roll's cut notes, but
// clip-path rather than overflow-x: clip, whose clip margin Chromium ignores
// on one axis. A dot is centred on its note's start (see slotStyle), so the
// step's first reaches left of the plot by half its width less the pad; the
// edge is let out by the biggest dot's radius while the whole step shows
// (start 0, length 1), and is nothing once zoomed, where it cuts dots as it
// cuts notes. The top and bottom are let out far enough to clear any mark.
const ROW_CLIP: CSSProperties = {
  clipPath: `inset(-100vh 0 -100vh calc(-18px * max(0, 1 - 1000 * (var(${VIEW_START}, 0) + 1 - var(${VIEW_LENGTH}, 1)))))`,
}

// The strip under an open lane's dots, which the dots' own numbers give way
// to: tall enough for a tick and a label in the roll ruler's type, and set
// off from the dots by a gap. The row is that much taller than its dots'
// 76 px (VoiceLane's grid-rows-[auto_84px_auto] is 76 + RULER_GAP), and
// everything placed against the dots' middle sits RULER_GAP / 2 above the
// row's: the dots' slots, which stop RULER_GAP short of its bottom, and the
// joins between them.
const RULER_STRIP = 20
const RULER_GAP = 8
const gapBelow = (size: DotSize) => (size === "big" ? RULER_GAP : 0)

/**
 * The roll's ruler from below: under the dots, a tick at the time each is
 * come to and, as far as there is room, where it falls as the roll's ruler
 * says it (`1.1.3`), in place of the dot's number. A label is left out where
 * the one before it, at the roll's zoom, leaves less than the ruler's own
 * gap; its tick stays. Between them, as under the roll's ruler, the smaller
 * ticks of the roll's own grid at the zoom.
 */
const TimelineRuler: FC<{ timeline: Timeline; stepBeats: number }> = memo(
  ({ timeline, stepBeats }) => {
    const [view] = useRollView()
    const [width] = useRollWidth()
    const across = (width || 480) - 2 * ROLL_PAD
    const pixelsPerStep = across / (view.end - view.start)
    let labelled = -Infinity
    // the roll's own marks, with a smaller tick between each pair, as its ruler draws them
    const { every } = rulerMarks(view, stepBeats, across)
    const half = every / 2
    const grid: number[] = []
    for (
      let beat = Math.ceil((view.start * stepBeats) / half - 1e-9) * half;
      beat <= view.end * stepBeats + 1e-9;
      beat += half
    ) {
      grid.push(beat / stepBeats)
    }
    return (
      <span
        aria-hidden
        data-timeline-ruler
        className="pointer-events-none absolute inset-x-0 bottom-0 bg-[var(--midiseq-ruler-background)]"
        style={{ height: RULER_STRIP }}
      >
        {grid.map((time) => (
          <span
            key={`grid-${time}`}
            data-ruler-grid
            className="absolute top-0 h-1 w-px bg-[var(--midiseq-editor-grid)]"
            style={{ left: `calc${timeX(time)}` }}
          />
        ))}
        {timeline.slots.map((slot) => {
          const x = (slot.start - view.start) * pixelsPerStep
          const label = x - labelled >= MIN_LABEL_GAP
          if (label) {
            labelled = x
          }
          return (
            <span key={slot.slot} data-ruler-slot={slot.slot}>
              <span
                className="absolute top-0 z-[1] w-px bg-[var(--midiseq-fg-tertiary)]"
                style={{
                  left: `calc${timeX(slot.start)}`,
                  height: 9,
                }}
              />
              {label && (
                <span
                  className="absolute top-2.5 font-mono text-[10px] leading-none whitespace-nowrap text-[var(--midiseq-ruler-label)]"
                  style={{ left: `calc(${timeX(slot.start)} + 3px)` }}
                >
                  {positionLabel(slot.start * stepBeats)}
                </span>
              )}
            </span>
          )
        })}
      </span>
    )
  },
)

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
    const from = slotMiddle(slot)
    const to = next === undefined ? timeX(slot.end) : slotMiddle(next)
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
        style={{
          top: `calc(50% - ${gapBelow(size) / 2}px)`,
          left: `calc${from}`,
          width: `calc(${to} - ${from})`,
        }}
      />
    )
  }
  return (
    // As wide as the roll's plot, whose edges cut off what the zoom leaves
    // out, as the roll's do; marks above a dot still show (see ROW_CLIP).
    <div
      data-timeline-row
      className="relative min-w-0 self-stretch"
      style={ROW_CLIP}
    >
      <TimelineGrid stepBeats={stepBeats} edged={size !== "big"} />
      {size === "big" && (
        <TimelineRuler timeline={timeline} stepBeats={stepBeats} />
      )}
      {/* in the gap between a pass's last dot and the next's first, in
          the voice's colour */}
      {timeline.seams.map((slot) => (
        <span
          key={slot}
          aria-hidden
          data-timeline-seam
          className={cn(
            "pointer-events-none absolute z-[1] -ml-px w-0 border-l-2 border-dashed border-voice",
            // over the dots, not the ruler under them
            size === "big" ? "top-[8px] bottom-[28px]" : "inset-y-[3px]",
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
    style={{ ...slotStyle(slot, size), bottom: gapBelow(size) }}
  >
    {children}
  </span>
)
