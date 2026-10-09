import { GM_PROGRAMS, VoiceIndex, VoiceJSON } from "@midiseq/core"
import HeadphonesIcon from "mdi-react/HeadphonesIcon"
import VolumeOffIcon from "mdi-react/VolumeOffIcon"
import { CSSProperties, FC, ReactNode } from "react"
import { DotSize } from "../../design-system/PatternDot"
import {
  VoiceNumber,
  voiceStyle,
} from "../../design-system/SequencerPrimitives"
import { useFormat, useLocalization } from "../../localize/useLocalization"
import { IconToggleButton } from "../ui/Button"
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
// 36 px dots (#170). The band reaches 5 px above and below the dots it
// wraps; a hold's bridge sits low and solid between two dots, and a tie's
// slur arches over them.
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
    lane: "h-[70px]",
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
  /** 12 px pips in a 28 px row, or 36 px dots */
  size?: DotSize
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
 * the margin, how many times its pattern comes round in a step.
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
  size = "pip",
  onSelect,
  onMute,
  onSolo,
  children,
}) => {
  const localized = useLocalization()
  const format = useFormat()
  const marks = MARKS[size]
  const instrument = GM_PROGRAMS[voice.program]
  return (
    <fieldset
      aria-label={format("sequencer-voice-pattern", { voice: voiceIndex + 1 })}
      aria-current={selected}
      data-enabled={voice.enabled}
      data-reach={reach}
      data-size={size}
      className={cn(
        "m-0 grid min-w-0 border-x-0 border-t-0 border-b border-divider p-0",
        LANE_COLUMNS,
        marks.lane,
      )}
      style={voiceStyle(voiceIndex)}
    >
      <div className="flex min-w-0 items-center gap-1 border-r border-divider pr-1.5 pl-2">
        <button
          type="button"
          aria-label={format("sequencer-voice-select", {
            voice: voiceIndex + 1,
          })}
          aria-pressed={selected}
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
            the band and behind the dots: a bridge for a hold, a slur for a
            tie */}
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

      <div
        className="flex items-center justify-center font-mono text-micro text-fg-tertiary"
        title={format("sequencer-voice-cycles", { cycles: cycles.exact })}
      >
        {cycles.shown}
      </div>
    </fieldset>
  )
}
