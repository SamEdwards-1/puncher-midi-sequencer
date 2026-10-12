import { GM_PROGRAMS, VoiceIndex, VoiceJSON } from "@midiseq/core"
import { FC, MouseEvent, ReactNode } from "react"
import { DotSize } from "../../design-system/PatternDot"
import {
  VoiceNumber,
  voiceStyle,
} from "../../design-system/SequencerPrimitives"
import { useFormat, useLocalization } from "../../localize/useLocalization"
import { StripPart } from "../Strip/Strip"
import { IconButton, IconToggleButton } from "../ui/Button"
import { cn } from "../ui/cn"
import { CloseIcon, HeadphonesIcon, VolumeOffIcon } from "../ui/mdi"
import { patternJoins } from "./joins"
import { Cycles } from "./reach"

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

// The marks behind a lane's dots at each size: a pip row, and an open voice's
// 36 px dots. The band reaches 5 px above and below the dots it wraps; a
// hold's bridge sits low and solid between two dots, and a tie's slur arches
// over them.
const MARKS: Record<
  DotSize,
  { lane: string; band: string; bridge: string; slur: string }
> = {
  pip: {
    lane: "h-7",
    band: "-mt-[11px] h-[22px]",
    bridge: "-mt-px h-[3px]",
    slur: "-mt-[10px] h-2 border-[1.5px]",
  },
  big: {
    lane: "h-[76px]",
    band: "-mt-[26px] h-[52px]",
    bridge: "-mt-[3px] h-[7px]",
    slur: "-mt-[20px] h-[14px] border-2",
  },
}

// a join cut by the pattern's end is square, or half the arch, where it
// breaks off and where it carries on
const BRIDGE = {
  whole: "rounded-full",
  end: "rounded-l-full",
  start: "rounded-r-full",
} as const
const SLUR = {
  whole: "rounded-[50%_50%_0_0/100%_100%_0_0]",
  end: "rounded-tl-[100%] border-r-0",
  start: "rounded-tr-[100%] border-l-0",
} as const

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
   * numbered dots in a 76 px row, room under them for their numbers clear of the band, the cycles before them; and the dot's options. A close button sits at
   * its corner. Otherwise 12 px pips in a 28 px row.
   */
  open?: OpenLane | null
  onSelect: (voice: VoiceIndex) => void
  onMute: (voice: VoiceIndex) => void
  onSolo: (voice: VoiceIndex) => void
  /** the voice's dots, each placed in its column */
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
  const mute = (enabled: boolean) => (
    <IconToggleButton
      active={!enabled}
      aria-label={format("sequencer-voice-mute-of", {
        voice: voiceIndex + 1,
      })}
      title={localized["sequencer-voice-mute"]}
      onClick={() => onMute(voiceIndex)}
    >
      <VolumeOffIcon size={14} aria-hidden="true" />
    </IconToggleButton>
  )
  return (
    // Open, a card: a darker ground, rounded as its border is, so nothing
    // outside the border is painted, and a rounded border in the voice's
    // colour drawn at the lane's edges, flush with the closed lanes' sides,
    // over everything and in the way of nothing; what is in it starts a panel
    // step in, where a closed lane's name does. Either way the lane keeps the
    // shared columns, so its dots stay over the other voices'.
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
        "relative m-0 min-w-0 border-x-0 border-t-0 p-0",
        // the ring is the card's bottom edge, so it has no divider of its own
        open === null ? "border-b border-divider" : "rounded-[10px] border-b-0",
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
      >
        <div
          className={
            // The head stays the one element as the voice opens, so the
            // lanes' motion moves it up into the card. Open, it and the
            // pattern's length are placed in the card's rows themselves.
            open === null
              ? "flex min-w-0 flex-col justify-center pr-group pl-panel"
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
                number at the lane's inset, its hover reaching round it */}
            <button
              type="button"
              // its visible "1 Violin" first, so a voice user can say it (2.5.3)
              aria-label={format("sequencer-voice-select", {
                voice: voiceIndex + 1,
                instrument,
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
              <span className="hidden min-w-0 truncate @min-[36rem]:block">
                {instrument}
              </span>
            </button>
            {/* Mute is the voice's Enable, switched off: in the card, with
                the gear that lets a CC drive it. */}
            {open === null ? (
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
            <IconToggleButton
              active={soloed}
              aria-label={format("sequencer-voice-solo-of", {
                voice: voiceIndex + 1,
              })}
              title={localized["sequencer-voice-solo"]}
              onClick={() => onSolo(voiceIndex)}
            >
              <HeadphonesIcon size={14} aria-hidden="true" />
            </IconToggleButton>
          </div>
        </div>

        {/* the voice's settings, over its dots, from their first column */}
        {open !== null && (
          <div className="col-start-2 row-start-1 grid min-w-0 pt-panel">
            {open.settings}
          </div>
        )}

        {/* a muted voice's dots, with their marks, dimmed as its name is;
            where a box dragged selects some of them, open or not (a closed
            voice's pips framed until the box, let go, opens it) */}
        <div
          className={cn(
            "relative grid min-w-0 grid-cols-[repeat(16,minmax(0,1fr))] items-center",
            open !== null && "col-start-2 row-start-2",
            !voice.enabled && "opacity-55",
          )}
          data-dot-row={voiceIndex}
        >
          {/* the reach band, and the holds and ties between the dots */}
          <RowMarks
            voice={voice}
            runs={runs}
            size={size}
            pointedDot={pointedDot}
            selected={selectedDots}
          />
          {children}
        </div>

        {/* how many times the pattern comes round a step, just before its
            first dot, while the voice is open */}
        {open !== null && (
          <div
            data-lane-cycles
            className="col-start-1 row-start-2 flex items-center justify-end pr-group pl-panel font-mono text-tiny tracking-tight whitespace-nowrap text-fg"
            title={format("sequencer-voice-cycles", { cycles: cycles.exact })}
          >
            {cycles.shown}
          </div>
        )}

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
            className="pointer-events-none absolute inset-0 z-[6] rounded-[10px] border border-voice"
          />
        </>
      )}
    </fieldset>
  )
}
