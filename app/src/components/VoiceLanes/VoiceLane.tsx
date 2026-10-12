import { GM_PROGRAMS, VoiceIndex, VoiceJSON } from "@midiseq/core"
import ArrowCollapseHorizontalIcon from "mdi-react/ArrowCollapseHorizontalIcon"
import ArrowExpandHorizontalIcon from "mdi-react/ArrowExpandHorizontalIcon"
import CloseIcon from "mdi-react/CloseIcon"
import HeadphonesIcon from "mdi-react/HeadphonesIcon"
import VolumeOffIcon from "mdi-react/VolumeOffIcon"
import { CSSProperties, FC, MouseEvent, ReactNode } from "react"
import { DotSize } from "../../design-system/PatternDot"
import {
  VoiceNumber,
  voiceStyle,
} from "../../design-system/SequencerPrimitives"
import { useFormat, useLocalization } from "../../localize/useLocalization"
import { ROLL_AXIS, ROLL_KEYS } from "../StepEditor/rollGrid"
import { StripPart } from "../Strip/Strip"
import { IconButton, IconToggleButton } from "../ui/Button"
import { cn } from "../ui/cn"
import { patternJoins } from "./joins"
import { BRIDGE, MARKS, SLUR } from "./laneMarks"
import { Cycles } from "./reach"
import { TimelineRow } from "./TimelineRow"
import { Timeline } from "./timeline"

export const COLUMNS = 16

/**
 * A click on a closed lane anywhere but on a control of its own — a dot,
 * its name, mute or solo, which do their own thing — opens the voice.
 */
export const openOnLaneClick =
  (voiceIndex: VoiceIndex, onSelect: (voice: VoiceIndex) => void) =>
  (event: MouseEvent<HTMLElement>) => {
    if (
      event.target instanceof Element &&
      event.target.closest("button, input, select, a, [data-dot-of]") === null
    ) {
      onSelect(voiceIndex)
    }
  }

// A voice's header, its sixteen columns and the margin, shared with the
// lanes' own header so everything lines up; in a narrow column the header
// is only as wide as its number and buttons.
export const LANE_COLUMNS =
  "grid-cols-[auto_minmax(0,1fr)_2.25rem] @min-[36rem]:grid-cols-[184px_minmax(0,1fr)_36px]"

// The lanes, and the step editor over them, no wider than 1340 px, in the
// middle of a wider column, so the dots don't spread apart and the step's
// gutter stays over the lanes' headers.
export const LANES_WIDTH = "mx-auto w-full max-w-[1340px]"

// Laid out against the roll, a row of dots takes the roll's own columns —
// its keys', its plot's and its axis's — across the whole column, as the
// roll does, so each dot is over the notes it plays (see rollGrid). A closed
// lane's header shrinks to the keys' width, its number alone.
export const TIMELINE_COLUMNS: CSSProperties = {
  gridTemplateColumns: `${ROLL_KEYS}px minmax(0, 1fr) ${ROLL_AXIS}px`,
}

// The runs of next-door dots among `dots`, as [first, count], in order.
const runsOf = (dots: readonly number[]): [number, number][] =>
  [...dots]
    .sort((a, b) => a - b)
    .reduce<[number, number][]>((runs, dot) => {
      const last = runs[runs.length - 1]
      if (last !== undefined && last[0] + last[1] === dot) {
        last[1] += 1
      } else {
        runs.push([dot, 1])
      }
      return runs
    }, [])

/**
 * The reach band, and the holds' bridges and the ties' slurs, behind a row
 * of a voice's dots: all sixteen, or on a phone, the `columns` from `from`.
 * A band or a join the row's edge breaks is square there, or half the
 * arch, as where the pattern's end breaks one. A join sits from the middle
 * of its dot to the middle of the next. The dots `selected` together
 * (#310) are framed, a dashed box round each run of them, as a box dragged
 * round them draws it.
 */
export const RowMarks: FC<{
  voice: VoiceJSON
  runs: [number, number][]
  size: DotSize
  pointedDot: number | null
  selected?: readonly number[]
  from?: number
  columns?: number
}> = ({
  voice,
  runs,
  size,
  pointedDot,
  selected = [],
  from = 0,
  columns = COLUMNS,
}) => {
  const marks = MARKS[size]
  const to = from + columns
  const share = (count: number) => `${(count / columns) * 100}%`
  const inRow = (column: number) => column >= from && column < to
  return (
    <>
      {runsOf(selected).map(([first, count]) => {
        const a = Math.max(first, from)
        const b = Math.min(first + count, to)
        return b <= a ? null : (
          <span
            key={`selected-${first}`}
            aria-hidden
            data-selected-dots={`${a}-${b - 1}`}
            className={cn(
              "pointer-events-none absolute top-1/2 z-[1] box-border rounded-lg border-2 border-dashed border-fg/70 bg-fg/10",
              marks.band,
            )}
            style={{ left: share(a - from), width: share(b - a) }}
          />
        )
      })}
      {runs.map(([first, count], run) => {
        const a = Math.max(first, from)
        const b = Math.min(first + count, to)
        if (b <= a) {
          return null
        }
        const cut = runs.length === 1 ? undefined : run === 0 ? "end" : "start"
        const squareLeft = cut === "start" || first < from
        const squareRight = cut === "end" || first + count > to
        return (
          <span
            key={first}
            aria-hidden
            data-band
            data-cut={cut}
            className={cn(
              "pointer-events-none absolute top-1/2 box-border border border-theme/50 bg-theme/14",
              marks.band,
              squareLeft && squareRight
                ? "border-x-0"
                : squareLeft
                  ? "rounded-r-full border-l-0"
                  : squareRight
                    ? "rounded-l-full border-r-0"
                    : "rounded-full",
            )}
            style={{ left: share(a - from), width: share(b - a) }}
          />
        )
      })}
      {patternJoins(voice.pattern, voice.patternLength).flatMap(
        ({ dot, articulation, from: out, cut }) => {
          // the dot it comes into: the first, where the pattern's end cuts it
          const target = cut === "start" ? 0 : out + 1
          const half =
            cut === "end"
              ? inRow(out)
                ? "end"
                : null
              : cut === "start"
                ? inRow(0)
                  ? "start"
                  : null
                : inRow(out) && inRow(target)
                  ? "whole"
                  : inRow(out)
                    ? "end"
                    : inRow(target)
                      ? "start"
                      : null
          if (half === null) {
            return []
          }
          return [
            <span
              key={`join-${dot}-${cut ?? "whole"}`}
              aria-hidden
              data-join={articulation}
              data-cut={half === "whole" ? undefined : half}
              className={cn(
                "pointer-events-none absolute top-1/2 z-[1] box-border",
                articulation === "hold"
                  ? cn("bg-voice", marks.bridge, BRIDGE[half])
                  : cn("border-voice border-b-0", marks.slur, SLUR[half]),
                dot >= voice.patternLength && pointedDot !== dot
                  ? "opacity-25"
                  : articulation === "hold" && "opacity-90",
              )}
              style={
                half === "start"
                  ? { left: share(target - from), width: share(0.5) }
                  : {
                      left: share(out - from + 0.5),
                      width: share(half === "end" ? 0.5 : 1),
                    }
              }
            />,
          ]
        },
      )}
    </>
  )
}

/** What an open voice shows besides its big dots. */
export interface OpenLane {
  /** the voice's settings, in a strip over the dots */
  settings: ReactNode
  /** the selected dot's options, in a strip under the dots */
  options: ReactNode
  onClose: () => void
  /**
   * Whether the lanes are laid out against the roll, and the button beside
   * the close button that switches them, where there is one (not on a
   * phone, whose lanes are never laid out so).
   */
  expanded?: boolean
  onExpand?: () => void
}

/** A lane laid out against the roll: where its voice's dots fall in the step. */
export interface LaneTimeline {
  timeline: Timeline
  /** how long the step lasts, in beats, for the roll's columns behind them */
  stepBeats: number
}

export interface VoiceLaneProps {
  voiceIndex: VoiceIndex
  voice: VoiceJSON
  /** the voice selected, whose velocity lane the envelope editor shows */
  selected: boolean
  /** how many dots the voice plays while the sequencer sits on the step */
  reach: number
  /** the dots it plays then, as [first, count] runs */
  runs: [number, number][]
  /** how many times its pattern comes round a step, as `2⅔×` */
  cycles: Cycles
  soloed: boolean
  /** the dot whose note is pointed at in the roll, which its join follows */
  pointedDot: number | null
  /** the dots selected together in it, framed (#310) */
  selectedDots?: readonly number[]
  /**
   * Open, the voice is a card in its colour, three rows on the lanes' own
   * columns: its settings, its name, mute and solo at their head; its 36 px
   * numbered dots in a 76 px row, room under them for their numbers clear of
   * the band, the cycles before them; and the dot's options. A close button
   * sits at its corner, and on a desktop the button laying the lanes out
   * against the roll beside it. Otherwise 12 px pips in a 28 px row.
   */
  open?: OpenLane | null
  /**
   * Laid out against the roll, the voice's dots in the roll's columns at the
   * times it comes to them, repeats and all (see TimelineRow), rather than in
   * the sixteen every voice shares; there is no reach band, as every dot
   * shown is reached. A closed lane's header is then its number alone. Null
   * in the sixteen columns.
   */
  timeline?: LaneTimeline | null
  onSelect: (voice: VoiceIndex) => void
  onMute: (voice: VoiceIndex) => void
  onSolo: (voice: VoiceIndex) => void
  /** the voice's dots, each placed in its column, or its slot in time */
  children: ReactNode
}

/**
 * One voice in the lanes under the step editor: a header with its number,
 * instrument, mute and solo; its sixteen dots in the columns every voice
 * shares, over the reach band and the holds and ties between them. Open, it
 * shows before its dots how many times its pattern comes round a step, and is
 * the card the voice's settings and a selected dot's options sit in.
 */
export const VoiceLane: FC<VoiceLaneProps> = ({
  voiceIndex,
  voice,
  selected,
  reach,
  runs,
  cycles,
  soloed,
  pointedDot,
  selectedDots,
  open = null,
  timeline = null,
  onSelect,
  onMute,
  onSolo,
  children,
}) => {
  const localized = useLocalization()
  const format = useFormat()
  const size: DotSize = open === null ? "pip" : "big"
  const marks = MARKS[size]
  const instrument = GM_PROGRAMS[voice.program]
  const close = format("sequencer-voice-close", { voice: voiceIndex + 1 })
  const expand = format(
    open?.expanded ? "sequencer-voice-collapse" : "sequencer-voice-expand",
    { voice: voiceIndex + 1 },
  )
  // a closed lane against the roll: its header its number alone
  const headless = timeline !== null && open === null
  const mute = (enabled: boolean) => (
    <IconToggleButton
      active={!enabled}
      aria-label={format("sequencer-voice-mute-of", {
        voice: voiceIndex + 1,
      })}
      title={localized["sequencer-voice-mute"]}
      // gone from a closed lane's header against the roll, which the lanes'
      // motion fades out and back in
      data-head-extra
      onClick={() => onMute(voiceIndex)}
    >
      <VolumeOffIcon size={14} aria-hidden="true" />
    </IconToggleButton>
  )
  return (
    // Open, a card: a darker ground, and a rounded border in the voice's
    // colour drawn a group step inside its edges, over everything and in the
    // way of nothing, what is in it a strip step further in, so it starts a
    // panel step in, where a closed lane's name does. Either way the lane
    // keeps the shared columns, so its dots stay over the other voices'.
    <fieldset
      aria-label={format("sequencer-voice-pattern", { voice: voiceIndex + 1 })}
      aria-current={selected}
      data-lane={voiceIndex}
      data-enabled={voice.enabled}
      data-reach={reach}
      data-size={size}
      data-open={open !== null}
      // the card's pieces, which stand-ins draw while it moves
      data-frame={open === null ? undefined : "ground"}
      className={cn(
        "relative m-0 min-w-0 border-x-0 border-t-0 border-b border-divider p-0",
        // closed, a lane lights under the mouse, as it opens on a click,
        // over the dots behind the lanes
        open === null
          ? "cursor-pointer bg-background hover:bg-[linear-gradient(var(--midiseq-highlight),var(--midiseq-highlight))]"
          : "bg-background-dark",
      )}
      style={voiceStyle(voiceIndex)}
      onClick={
        open === null ? openOnLaneClick(voiceIndex, onSelect) : undefined
      }
    >
      <div
        className={cn(
          "grid min-w-0",
          LANE_COLUMNS,
          open === null
            ? marks.lane
            : // the voice's settings, its dots, the dot's options
              "grid-rows-[auto_76px_auto]",
        )}
        // a closed lane against the roll takes the roll's columns; an open
        // one keeps its own for its settings and options, and lays its row
        // of dots across the roll's below
        style={headless ? TIMELINE_COLUMNS : undefined}
      >
        <div
          // its line, which waits while the lanes change width
          data-lane-gutter={open === null || undefined}
          className={
            // The head stays the one element as the voice opens, so the
            // lanes' motion moves it up into the card. Open, it and the
            // pattern's length are placed in the card's rows themselves.
            open === null
              ? "flex min-w-0 flex-col justify-center border-r border-divider pr-group pl-panel"
              : "contents"
          }
        >
          <div
            data-lane-head
            className={cn(
              "flex min-w-0 items-center gap-label",
              open !== null &&
                cn(
                  // beside the settings' first row, level with their
                  // controls under their names, as far in as a closed
                  // lane's
                  "col-start-1 row-start-1 mt-[calc(var(--midiseq-space-panel)+0.75rem+var(--midiseq-space-label))] h-[var(--midiseq-control-height,1.7rem)] self-start pr-group pl-panel",
                  // driven by a CC, the mute shows the step's value in the
                  // envelopes' colour
                  "[&_[data-live=true]]:[--midiseq-icon-toggle-active:var(--midiseq-envelope)] [&_[data-live=true]]:[--midiseq-icon-toggle-fg:var(--midiseq-envelope)]",
                ),
            )}
          >
            {/* selects the voice, and opens it, or closes it again: its
                number at the lane's inset, its hover reaching round it.
                Against the roll a closed lane's is its number alone, its
                name the tooltip, and mute and solo wait for it to open or
                the lanes to come back to their columns. */}
            <button
              type="button"
              aria-label={format("sequencer-voice-select", {
                voice: voiceIndex + 1,
              })}
              aria-pressed={selected}
              aria-expanded={open !== null}
              title={instrument}
              className={cn(
                "-ml-label flex h-[1.4rem] min-w-0 flex-1 items-center gap-group rounded px-label text-left text-small hover:bg-highlight",
                selected ? "font-semibold text-fg" : "text-fg-secondary",
                !voice.enabled && "opacity-55",
              )}
              onClick={() => onSelect(voiceIndex)}
            >
              <VoiceNumber voice={voiceIndex} aria-hidden="true" />
              {!headless && (
                <span
                  data-head-extra
                  className="hidden min-w-0 truncate @min-[36rem]:block"
                >
                  {instrument}
                </span>
              )}
            </button>
            {/* Mute is the voice's Enable, switched off: in the card, with
                the gear that lets a CC drive it. */}
            {headless ? null : open === null ? (
              mute(voice.enabled)
            ) : (
              <StripPart
                target={{
                  kind: "voice",
                  voice: voiceIndex,
                  setting: "enabled",
                }}
                className="flex-none"
              >
                {(shown) => mute(shown(voice.enabled))}
              </StripPart>
            )}
            {!headless && (
              <IconToggleButton
                active={soloed}
                aria-label={format("sequencer-voice-solo-of", {
                  voice: voiceIndex + 1,
                })}
                title={localized["sequencer-voice-solo"]}
                data-head-extra
                onClick={() => onSolo(voiceIndex)}
              >
                <HeadphonesIcon size={14} aria-hidden="true" />
              </IconToggleButton>
            )}
          </div>
        </div>

        {/* the voice's settings, over its dots, from their first column,
            clear of the buttons at the card's corner */}
        {open !== null && (
          <div
            className={cn(
              "col-start-2 row-start-1 grid min-w-0 pt-panel",
              open.onExpand !== undefined &&
                "pr-[calc(1.6rem+var(--midiseq-space-bar)+var(--midiseq-space-group))]",
            )}
          >
            {open.settings}
          </div>
        )}

        {/* The row of dots: in a closed lane, in the lane's own columns; in
            the card, across all three, keeping the card's (a subgrid), or
            against the roll taking the roll's. One element whichever, so
            its dots stay the same ones as the lane changes. */}
        <div
          data-lane-row
          className={
            open === null
              ? "contents"
              : "col-span-3 col-start-1 row-start-2 grid min-w-0"
          }
          style={
            open === null
              ? undefined
              : timeline !== null
                ? TIMELINE_COLUMNS
                : { gridTemplateColumns: "subgrid" }
          }
        >
          {/* how many times the pattern comes round a step, just before its
              first dot, while the voice is open */}
          {open !== null && (
            <div
              data-lane-cycles
              className="col-start-1 row-start-1 flex items-center justify-end pr-group pl-panel font-mono text-tiny tracking-tight whitespace-nowrap text-fg"
              title={format("sequencer-voice-cycles", {
                cycles: cycles.exact,
              })}
            >
              {cycles.shown}
            </div>
          )}

          {/* a muted voice's dots, with their marks, dimmed as its name is;
              where a box dragged selects some of them, open or not (a closed
              voice's pips framed until the box, let go, opens it) */}
          <div
            data-lane-dots
            data-dot-row={voiceIndex}
            className={cn(
              "relative grid min-w-0 items-center",
              timeline === null && "grid-cols-[repeat(16,minmax(0,1fr))]",
              open !== null && "col-start-2 row-start-1",
              !voice.enabled && "opacity-55",
            )}
          >
            {timeline === null ? (
              <>
                {/* the reach band, and the holds and ties between the dots */}
                <RowMarks
                  voice={voice}
                  runs={runs}
                  size={size}
                  pointedDot={pointedDot}
                  selected={selectedDots}
                />
                {children}
              </>
            ) : (
              <TimelineRow
                voice={voice}
                timeline={timeline.timeline}
                stepBeats={timeline.stepBeats}
                size={size}
              >
                {children}
              </TimelineRow>
            )}
          </div>
        </div>

        {/* the dot's options, under its dots and from their first column;
            where the name column is only as wide as its buttons, from the
            card's edge */}
        {open !== null && (
          <div className="col-span-2 col-start-1 row-start-3 grid min-w-0 pb-panel pl-panel @min-[36rem]:col-span-1 @min-[36rem]:col-start-2 @min-[36rem]:pl-0">
            {open.options}
          </div>
        )}
      </div>
      {open !== null && (
        <>
          {/* Beside the close button, the lanes laid out against the roll
              and back: arrows pointing out, or in again. */}
          {open.onExpand !== undefined && (
            <IconButton
              bare
              aria-label={expand}
              title={expand}
              aria-pressed={open.expanded ?? false}
              data-lane-expand
              className="absolute top-strip right-[calc(var(--midiseq-space-strip)+1.6rem+var(--midiseq-space-bar))] z-[7]"
              onClick={open.onExpand}
            >
              {open.expanded ? (
                <ArrowCollapseHorizontalIcon size={16} aria-hidden="true" />
              ) : (
                <ArrowExpandHorizontalIcon size={16} aria-hidden="true" />
              )}
            </IconButton>
          )}
          {/* at the card's corner, as a dialog's, just inside its ring */}
          <IconButton
            bare
            aria-label={close}
            title={close}
            data-lane-close
            className="absolute top-strip right-strip z-[7]"
            onClick={open.onClose}
          >
            <CloseIcon size={16} aria-hidden="true" />
          </IconButton>
          <span
            aria-hidden
            data-frame="ring"
            className="pointer-events-none absolute inset-group z-[6] rounded-[10px] border border-voice"
          />
        </>
      )}
    </fieldset>
  )
}
