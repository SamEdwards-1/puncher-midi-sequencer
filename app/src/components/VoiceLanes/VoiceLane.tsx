import { GM_PROGRAMS, VoiceIndex, VoiceJSON } from "@midiseq/core"
import CloseIcon from "mdi-react/CloseIcon"
import HeadphonesIcon from "mdi-react/HeadphonesIcon"
import VolumeOffIcon from "mdi-react/VolumeOffIcon"
import { CSSProperties, FC, ReactNode } from "react"
import { DotSize } from "../../design-system/PatternDot"
import {
  VoiceNumber,
  voiceStyle,
} from "../../design-system/SequencerPrimitives"
import { useFormat, useLocalization } from "../../localize/useLocalization"
import { IconButton, IconToggleButton } from "../ui/Button"
import { cn } from "../ui/cn"
import { patternJoins } from "./joins"
import { Cycles } from "./reach"

export const COLUMNS = 16

// A voice's header, its sixteen columns and the margin, shared with the
// lanes' own header so everything lines up; in a narrow column the header
// is only as wide as its number and buttons.
export const LANE_COLUMNS =
  "grid-cols-[auto_minmax(0,1fr)_2.25rem] @min-[36rem]:grid-cols-[184px_minmax(0,1fr)_36px]"

// The marks behind a lane's dots at each size: a pip row, and an open voice's
// 36 px dots. The band reaches 5 px above and below the dots it wraps; a
// hold's bridge sits low and solid between two dots, and a tie's slur arches
// over them.
export const MARKS: Record<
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
    lane: "h-[70px]",
    band: "-mt-[26px] h-[52px]",
    bridge: "-mt-[3px] h-[7px]",
    slur: "-mt-[20px] h-[14px] border-2",
  },
}

// a join cut by the pattern's end is square, or half the arch, where it
// breaks off and where it carries on
export const BRIDGE = {
  whole: "rounded-full",
  end: "rounded-l-full",
  start: "rounded-r-full",
} as const
export const SLUR = {
  whole: "rounded-[50%_50%_0_0/100%_100%_0_0]",
  end: "rounded-tl-[100%] border-r-0",
  start: "rounded-tr-[100%] border-l-0",
} as const

// a share of the columns, as a length across them
const share = (columns: number) => `${(columns / COLUMNS) * 100}%`

/**
 * Where a join sits: from the middle of the dot before to the middle of its
 * own or, cut by the pattern's end, from the middle of the last dot to the
 * edge of its column, and in from the row's start to the middle of the first.
 */
const joinPlace = (from: number, cut?: "end" | "start"): CSSProperties =>
  cut === "start"
    ? { left: 0, width: share(0.5) }
    : { left: share(from + 0.5), width: share(cut === "end" ? 0.5 : 1) }

/** What an open voice shows besides its big dots. */
export interface OpenLane {
  /** pace · length · rule · cycles, under the voice's name */
  summary: string
  /** the selected dot's options, in a strip under the dots */
  options: ReactNode
  onClose: () => void
}

export interface VoiceLaneProps {
  voiceIndex: VoiceIndex
  voice: VoiceJSON
  /** the voice whose settings the Voices panel shows */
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
  /**
   * Open, the voice is a card in its colour: 36 px numbered dots in a 70 px
   * row, a summary under its name, a close button in the margin and the
   * dot's options under it all. Otherwise 12 px pips in a 28 px row.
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
 * shares, over the reach band and the holds and ties between them; and in
 * the margin, how many times its pattern comes round in a step. Open, it is
 * the card a selected dot's options sit in.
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
  return (
    // Open, a card: a darker ground, and a rounded border in the voice's
    // colour drawn just inside its edges, over everything and in the way of
    // nothing. Either way the lane keeps the shared columns, so its dots
    // stay over the other voices'.
    <fieldset
      aria-label={format("sequencer-voice-pattern", { voice: voiceIndex + 1 })}
      aria-current={selected}
      data-enabled={voice.enabled}
      data-reach={reach}
      data-size={size}
      data-open={open !== null}
      className={cn(
        "relative m-0 min-w-0 border-x-0 border-t-0 border-b border-divider p-0",
        open !== null &&
          "bg-background-dark before:pointer-events-none before:absolute before:inset-[3px_2px_4px_6px] before:z-[6] before:rounded-[12px] before:border before:border-voice before:content-['']",
      )}
      style={voiceStyle(voiceIndex)}
    >
      <div className={cn("grid min-w-0", LANE_COLUMNS, marks.lane)}>
        <div
          className={cn(
            // As wide open as closed where the column fits its content, so
            // the dots stay over the pip rows': the same padding and border,
            // the border unseen in the card.
            "flex min-w-0 flex-col border-r pr-1.5 pl-2",
            open === null
              ? "justify-center border-divider"
              : "justify-start gap-0.5 border-transparent pt-3 @min-[36rem]:pl-3",
          )}
        >
          <div className="flex min-w-0 items-center gap-1">
            {/* selects the voice for the Voices panel, and opens it */}
            <button
              type="button"
              aria-label={format("sequencer-voice-select", {
                voice: voiceIndex + 1,
              })}
              aria-pressed={selected}
              aria-expanded={open !== null}
              title={instrument}
              className={cn(
                "flex h-[1.4rem] min-w-0 flex-1 items-center gap-2 rounded px-1 text-left text-small hover:bg-highlight",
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
            <IconToggleButton
              active={!voice.enabled}
              aria-label={format("sequencer-voice-mute-of", {
                voice: voiceIndex + 1,
              })}
              title={localized["sequencer-voice-mute"]}
              onClick={() => onMute(voiceIndex)}
            >
              <VolumeOffIcon size={14} aria-hidden="true" />
            </IconToggleButton>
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
          {/* on two lines where one is too short for it */}
          {open !== null && (
            <span
              data-summary
              title={open.summary}
              className="hidden min-w-0 pl-1 font-mono text-micro leading-snug text-fg-tertiary @min-[36rem]:line-clamp-2"
            >
              {open.summary}
            </span>
          )}
        </div>

        {/* a muted voice's dots, with their marks, dimmed as its name is */}
        <div
          className={cn(
            "relative grid min-w-0 grid-cols-[repeat(16,minmax(0,1fr))] items-center",
            !voice.enabled && "opacity-55",
          )}
        >
          {/* a band the pattern's end cuts in two is square where it breaks
              off and where it carries on, round at its ends */}
          {runs.map(([first, count], run) => {
            const cut =
              runs.length === 1 ? undefined : run === 0 ? "end" : "start"
            return (
              <span
                key={first}
                aria-hidden
                data-band
                data-cut={cut}
                className={cn(
                  "pointer-events-none absolute top-1/2 box-border border border-theme/50 bg-theme/14",
                  marks.band,
                  cut === undefined
                    ? "rounded-full"
                    : cut === "end"
                      ? "rounded-l-full border-r-0"
                      : "rounded-r-full border-l-0",
                )}
                style={{ left: share(first), width: share(count) }}
              />
            )
          })}
          {/* a hold or a tie, drawn into its dot from the one before, over
              the band and behind the dots: a bridge for a hold, a slur for
              a tie */}
          {patternJoins(voice.pattern, voice.patternLength).map(
            ({ dot, articulation, from, cut }) => (
              <span
                key={`join-${dot}-${cut ?? "whole"}`}
                aria-hidden
                data-join={articulation}
                data-cut={cut}
                className={cn(
                  "pointer-events-none absolute top-1/2 z-[1] box-border",
                  articulation === "hold"
                    ? cn("bg-voice", marks.bridge, BRIDGE[cut ?? "whole"])
                    : cn(
                        "border-voice border-b-0",
                        marks.slur,
                        SLUR[cut ?? "whole"],
                      ),
                  // dimmed with its dot
                  dot >= voice.patternLength && pointedDot !== dot
                    ? "opacity-25"
                    : articulation === "hold" && "opacity-90",
                )}
                style={joinPlace(from, cut)}
              />
            ),
          )}
          {children}
        </div>

        {open === null ? (
          <div
            className="flex items-center justify-center font-mono text-micro text-fg-tertiary"
            title={format("sequencer-voice-cycles", { cycles: cycles.exact })}
          >
            {cycles.shown}
          </div>
        ) : (
          // at the card's corner, over its border
          <div className="relative z-[7] flex items-start justify-center pt-2">
            <IconButton
              aria-label={close}
              title={close}
              className="bg-background-secondary"
              onClick={open.onClose}
            >
              <CloseIcon size={16} aria-hidden="true" />
            </IconButton>
          </div>
        )}
      </div>
      {open?.options}
    </fieldset>
  )
}
