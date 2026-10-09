import { GM_PROGRAMS, VoiceIndex, VoiceJSON } from "@midiseq/core"
import CloseIcon from "mdi-react/CloseIcon"
import HeadphonesIcon from "mdi-react/HeadphonesIcon"
import VolumeOffIcon from "mdi-react/VolumeOffIcon"
import { FC, ReactNode } from "react"
import { DotSize } from "../../design-system/PatternDot"
import {
  VoiceNumber,
  voiceStyle,
} from "../../design-system/SequencerPrimitives"
import { useFormat, useLocalization } from "../../localize/useLocalization"
import { IconButton, IconToggleButton } from "../ui/Button"
import { cn } from "../ui/cn"
import { patternJoins } from "./joins"
import { BRIDGE, COLUMNS, MARKS, SLUR } from "./VoiceLane"

// The open voice's dots on a phone: two rows of eight.
export const PHONE_ROW = 8

// A 36 px dot's target, 44 px where its column has the room: 4 px round it,
// up to half the room between it and the next. Its row is the container.
export const BIG_TARGET =
  "before:absolute before:-inset-y-1 before:left-[calc(-1*clamp(0px,6.25cqw-18px,4px))] before:right-[calc(-1*clamp(0px,6.25cqw-18px,4px))] before:content-['']"
// A pip's: the height of its row, and the width of its column.
export const PIP_TARGET =
  "before:absolute before:-inset-y-[9px] before:left-[calc(-1*clamp(0px,3.125cqw-6px,8px))] before:right-[calc(-1*clamp(0px,3.125cqw-6px,8px))] before:content-['']"

/**
 * The reach band, and the holds' bridges and the ties' slurs, behind one
 * row of a voice's dots: the `columns` from `from`. A band or a join the
 * row's edge breaks is square there, or half the arch, as where the
 * pattern's end breaks one.
 */
const RowMarks: FC<{
  voice: VoiceJSON
  runs: [number, number][]
  size: DotSize
  pointedDot: number | null
  from?: number
  columns?: number
}> = ({ voice, runs, size, pointedDot, from = 0, columns = COLUMNS }) => {
  const marks = MARKS[size]
  const to = from + columns
  const share = (count: number) => `${(count / columns) * 100}%`
  const inRow = (column: number) => column >= from && column < to
  return (
    <>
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

interface PhoneVoiceProps {
  voiceIndex: VoiceIndex
  voice: VoiceJSON
  /** the voice whose settings the Voices tab shows */
  selected: boolean
  /** the dots it plays while the sequencer sits on the step */
  runs: [number, number][]
  /** the dot whose note is pointed at in the roll */
  pointedDot: number | null
  onSelect: (voice: VoiceIndex) => void
  /** the voice's sixteen dots, in order */
  children: ReactNode[]
}

/** Its number and name, a button that opens or closes the voice. */
const VoiceButton: FC<{
  voiceIndex: VoiceIndex
  voice: VoiceJSON
  selected: boolean
  open: boolean
  summary?: string
  onSelect: (voice: VoiceIndex) => void
}> = ({ voiceIndex, voice, selected, open, summary, onSelect }) => {
  const format = useFormat()
  const instrument = GM_PROGRAMS[voice.program]
  return (
    <button
      type="button"
      aria-label={format("sequencer-voice-select", { voice: voiceIndex + 1 })}
      aria-pressed={selected}
      aria-expanded={open}
      title={instrument}
      className={cn(
        "flex h-full min-w-0 items-center gap-1.5 rounded px-1 text-left hover:bg-highlight",
        open ? "flex-1" : "text-tiny",
        selected ? "text-fg" : "text-fg-secondary",
        !voice.enabled && "opacity-55",
      )}
      onClick={() => onSelect(voiceIndex)}
    >
      <VoiceNumber voice={voiceIndex} aria-hidden="true" />
      <span className="flex min-w-0 flex-col">
        <span
          className={cn(
            "truncate",
            open ? "text-body font-semibold" : "font-medium",
          )}
        >
          {instrument}
        </span>
        {summary !== undefined && (
          <span
            data-summary
            className="truncate font-mono text-micro text-fg-tertiary"
          >
            {summary}
          </span>
        )}
      </span>
    </button>
  )
}

/**
 * The open voice on a phone: a card in its colour, its number, name and
 * summary over its sixteen 36 px dots in two rows of eight, each row with
 * its own reach band, an index under every dot, and a target of 44 px
 * wherever the window has the room.
 */
export const PhoneOpenVoice: FC<
  PhoneVoiceProps & {
    summary: string
    soloed: boolean
    onMute: (voice: VoiceIndex) => void
    onSolo: (voice: VoiceIndex) => void
    onClose: () => void
  }
> = ({
  voiceIndex,
  voice,
  selected,
  runs,
  pointedDot,
  summary,
  soloed,
  onSelect,
  onMute,
  onSolo,
  onClose,
  children,
}) => {
  const localized = useLocalization()
  const format = useFormat()
  const close = format("sequencer-voice-close", { voice: voiceIndex + 1 })
  return (
    <fieldset
      aria-label={format("sequencer-voice-pattern", { voice: voiceIndex + 1 })}
      aria-current={selected}
      data-enabled={voice.enabled}
      data-size="big"
      data-open
      data-phone-open-voice
      // the narrowest phones need every pixel for eight dots in a row
      className="relative mx-1 my-1 min-w-0 rounded-[12px] border border-voice bg-background-dark px-1 pt-1.5 pb-2 min-[400px]:mx-2 min-[400px]:px-2.5"
      style={voiceStyle(voiceIndex)}
    >
      <div className="flex h-8 min-w-0 items-center gap-1 [&>[data-head-button]]:size-7">
        <VoiceButton
          voiceIndex={voiceIndex}
          voice={voice}
          selected={selected}
          open
          summary={summary}
          onSelect={onSelect}
        />
        <IconToggleButton
          active={!voice.enabled}
          aria-label={format("sequencer-voice-mute-of", {
            voice: voiceIndex + 1,
          })}
          title={localized["sequencer-voice-mute"]}
          data-head-button
          onClick={() => onMute(voiceIndex)}
        >
          <VolumeOffIcon size={16} aria-hidden="true" />
        </IconToggleButton>
        <IconToggleButton
          active={soloed}
          aria-label={format("sequencer-voice-solo-of", {
            voice: voiceIndex + 1,
          })}
          title={localized["sequencer-voice-solo"]}
          data-head-button
          onClick={() => onSolo(voiceIndex)}
        >
          <HeadphonesIcon size={16} aria-hidden="true" />
        </IconToggleButton>
        <IconButton
          aria-label={close}
          title={close}
          data-head-button
          className="bg-background-secondary"
          onClick={onClose}
        >
          <CloseIcon size={16} aria-hidden="true" />
        </IconButton>
      </div>
      {[0, PHONE_ROW].map((from) => (
        // a finger dragged across them paints, so it never scrolls
        <div
          key={from}
          className={cn(
            "@container relative grid h-16 min-w-0 touch-none grid-cols-[repeat(8,minmax(0,1fr))] items-center",
            !voice.enabled && "opacity-55",
          )}
          data-phone-row={from / PHONE_ROW}
        >
          <RowMarks
            voice={voice}
            runs={runs}
            size="big"
            pointedDot={pointedDot}
            from={from}
            columns={PHONE_ROW}
          />
          {children.slice(from, from + PHONE_ROW)}
        </div>
      ))}
    </fieldset>
  )
}

/**
 * A voice that isn't open, on a phone: its number and name, and its sixteen
 * pips in the columns every voice shares, over its reach band.
 */
export const PhonePipRow: FC<PhoneVoiceProps> = ({
  voiceIndex,
  voice,
  selected,
  runs,
  pointedDot,
  onSelect,
  children,
}) => {
  const format = useFormat()
  return (
    <fieldset
      aria-label={format("sequencer-voice-pattern", { voice: voiceIndex + 1 })}
      aria-current={selected}
      data-enabled={voice.enabled}
      data-size="pip"
      data-open={false}
      className="m-0 grid h-[30px] min-w-0 grid-cols-[96px_minmax(0,1fr)] items-stretch border-x-0 border-t-0 border-b border-divider p-0 pr-2 pl-2"
      style={voiceStyle(voiceIndex)}
    >
      <VoiceButton
        voiceIndex={voiceIndex}
        voice={voice}
        selected={selected}
        open={false}
        onSelect={onSelect}
      />
      {/* a finger dragged along the row paints; up or down, it scrolls */}
      <div
        className={cn(
          "@container relative grid min-w-0 touch-pan-y grid-cols-[repeat(16,minmax(0,1fr))] items-center",
          !voice.enabled && "opacity-55",
        )}
      >
        <RowMarks
          voice={voice}
          runs={runs}
          size="pip"
          pointedDot={pointedDot}
        />
        {children}
      </div>
    </fieldset>
  )
}
