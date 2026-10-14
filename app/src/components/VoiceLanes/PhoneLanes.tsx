import { VoiceIndex, VoiceJSON } from "@midiseq/core"
import { FC, ReactNode } from "react"
import {
  VoiceNumber,
  voiceStyle,
} from "../../design-system/SequencerPrimitives"
import { instrumentName } from "../../localize/instrument"
import { useFormat, useLocalization } from "../../localize/useLocalization"
import { StripPart } from "../Strip/Strip"
import { IconButton, IconToggleButton } from "../ui/Button"
import { cn } from "../ui/cn"
import { focusAfter } from "../ui/focusAfter"
import {
  AutoFixIcon,
  CloseIcon,
  HeadphonesIcon,
  TuneVariantIcon,
  VolumeOffIcon,
} from "../ui/mdi"
import { openOnLaneClick, RowMarks } from "./VoiceLane"

// The open voice's dots on a phone: two rows of eight.
export const PHONE_ROW = 8

// A 36 px dot's target, 44 px where its column has the room: 4 px round it,
// up to half the room between it and the next. Its row is the container.
export const BIG_TARGET =
  "before:absolute before:-inset-y-1 before:left-[calc(-1*clamp(0px,6.25cqw-18px,4px))] before:right-[calc(-1*clamp(0px,6.25cqw-18px,4px))] before:content-['']"
// A pip's: the height of its row, and the width of its column.
//
// Kept under 24 px on purpose (WCAG 2.5.8, decided in #302): a closed
// voice's sixteen pips share a row of a phone's width, a 16 px pitch at
// 320 px, so no pip can be 24 px wide, and axe's target-size flags them.
// They pass by the criterion's Equivalent exception: a pip only opens its
// voice on that dot, never switches it, and the same is done with targets
// that meet the criterion, the voice's button beside the pips (96 x 30 px
// at 320 px), then the open voice's 36 px dots, 44 px targets. Give the
// pips a function the voice's button and the open voice don't have, and
// this no longer holds.
export const PIP_TARGET =
  "before:absolute before:-inset-y-[9px] before:left-[calc(-1*clamp(0px,3.125cqw-6px,8px))] before:right-[calc(-1*clamp(0px,3.125cqw-6px,8px))] before:content-['']"

interface PhoneVoiceProps {
  voiceIndex: VoiceIndex
  voice: VoiceJSON
  /** the voice selected, whose velocity lane the envelope editor shows */
  selected: boolean
  /** the dots it plays while the sequencer sits on the step */
  runs: [number, number][]
  /** the dot whose note is pointed at in the roll */
  pointedDot: number | null
  onSelect: (voice: VoiceIndex) => void
  /** the voice's sixteen dots, in order */
  children: ReactNode[]
}

/**
 * Its number and name, a button that opens or closes the voice. Opening or
 * closing swaps the lane for the card or back, this button with it, so the
 * focus goes on to the voice's button in its new place (WCAG 2.4.3).
 */
const VoiceButton: FC<{
  voiceIndex: VoiceIndex
  voice: VoiceJSON
  selected: boolean
  open: boolean
  summary?: string
  onSelect: (voice: VoiceIndex) => void
}> = ({ voiceIndex, voice, selected, open, summary, onSelect }) => {
  const format = useFormat()
  const localized = useLocalization()
  const instrument = instrumentName(localized, voice.program)
  return (
    <button
      type="button"
      // its visible "1 Violin" first, so a voice user can say it (2.5.3)
      aria-label={format("sequencer-voice-select", {
        voice: voiceIndex + 1,
        instrument,
      })}
      aria-pressed={selected}
      aria-expanded={open}
      // closed, the voice's head is this alone; open, its whole top row
      data-lane-head={open ? undefined : ""}
      title={instrument}
      className={cn(
        "flex h-full min-w-0 items-center gap-group rounded px-label text-start hover:bg-highlight",
        open ? "flex-1" : "text-tiny",
        selected ? "text-fg" : "text-fg-secondary",
        !voice.enabled && "opacity-55",
      )}
      data-voice-button={voiceIndex}
      onClick={() => {
        onSelect(voiceIndex)
        focusAfter(() =>
          document.querySelector(`[data-voice-button="${voiceIndex}"]`),
        )
      }}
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
 * summary, then the wand that opens its Presets in a sheet and the button
 * that opens its settings in another, mute and
 * solo, over its sixteen 36 px dots in two rows of eight, each row with
 * its own reach band, an index under every dot, and a target of 44 px
 * wherever the window has the room.
 */
export const PhoneOpenVoice: FC<
  PhoneVoiceProps & {
    summary: string
    soloed: boolean
    /** whether its settings' sheet is open */
    settingsOpen: boolean
    /** whether its Presets sheet is open */
    presetsOpen: boolean
    onSettings: (voice: VoiceIndex) => void
    onPresets: (voice: VoiceIndex) => void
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
  settingsOpen,
  presetsOpen,
  onSelect,
  onSettings,
  onPresets,
  onMute,
  onSolo,
  onClose,
  children,
}) => {
  const localized = useLocalization()
  const format = useFormat()
  const close = format("sequencer-voice-close", { voice: voiceIndex + 1 })
  const settings = format("sequencer-voice-settings-of", {
    voice: voiceIndex + 1,
  })
  const presets = format("sequencer-presets-of", { voice: voiceIndex + 1 })
  return (
    <fieldset
      aria-label={format("sequencer-voice-pattern", { voice: voiceIndex + 1 })}
      // a pattern plays left to right, whichever way the text runs
      dir="ltr"
      aria-current={selected}
      data-lane={voiceIndex}
      data-enabled={voice.enabled}
      data-size="big"
      data-open
      data-phone-open-voice
      // the card, which a stand-in draws while it moves
      data-frame="card"
      // the narrowest phones need every pixel for eight dots in a row
      className="relative m-label min-w-0 rounded-[12px] border border-voice bg-background-dark px-label pt-group pb-group min-[400px]:mx-group min-[400px]:px-strip"
      style={voiceStyle(voiceIndex)}
    >
      <div
        data-lane-head
        className={cn(
          "flex h-8 min-w-0 items-center gap-label [&_[data-head-button]]:size-7",
          // driven by a CC, the mute shows the step's value in the
          // envelopes' colour
          "[&_[data-live=true]]:[--midiseq-icon-toggle-active:var(--midiseq-envelope)] [&_[data-live=true]]:[--midiseq-icon-toggle-fg:var(--midiseq-envelope)]",
        )}
      >
        <VoiceButton
          voiceIndex={voiceIndex}
          voice={voice}
          selected={selected}
          open
          summary={summary}
          onSelect={onSelect}
        />
        {/* the wand, its Presets in a sheet, beside its settings */}
        <IconButton
          active={presetsOpen}
          aria-label={presets}
          title={presets}
          aria-haspopup="dialog"
          aria-expanded={presetsOpen}
          data-head-button
          data-voice-presets={voiceIndex}
          className={cn(!presetsOpen && "bg-background")}
          onClick={() => onPresets(voiceIndex)}
        >
          <AutoFixIcon size={16} aria-hidden="true" />
        </IconButton>
        {/* its settings, in a sheet; the summary beside it, at a glance */}
        <IconButton
          active={settingsOpen}
          aria-label={settings}
          title={settings}
          aria-haspopup="dialog"
          aria-expanded={settingsOpen}
          data-head-button
          data-voice-settings={voiceIndex}
          className={cn("me-label", !settingsOpen && "bg-background")}
          onClick={() => onSettings(voiceIndex)}
        >
          <TuneVariantIcon size={16} aria-hidden="true" />
        </IconButton>
        {/* Mute is the voice's Enable, switched off, with the gear that
            lets a CC drive it after it, always there on a touch screen:
            in the row, not at mute's corner, where it covered mute and
            solo (2.5.8), nor over it, where the card has no room. */}
        <StripPart
          target={{ kind: "voice", voice: voiceIndex, setting: "enabled" }}
          className="me-label flex-none"
          beside
        >
          {(shown) => (
            <IconToggleButton
              active={!shown(voice.enabled)}
              aria-label={format("sequencer-voice-mute-of", {
                voice: voiceIndex + 1,
              })}
              title={localized["sequencer-voice-mute"]}
              data-head-button
              onClick={() => onMute(voiceIndex)}
            >
              <VolumeOffIcon size={16} aria-hidden="true" />
            </IconToggleButton>
          )}
        </StripPart>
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
          bare
          aria-label={close}
          title={close}
          data-head-button
          data-lane-close
          onClick={onClose}
        >
          <CloseIcon size={16} aria-hidden="true" />
        </IconButton>
      </div>
      {[0, PHONE_ROW].map((from) => (
        // a finger dragged across them paints, or after a long press
        // selects them (#310); up or down, it scrolls, as on a pip row, so
        // scrolling past the voice never paints it
        <div
          key={from}
          className={cn(
            "@container relative grid h-16 min-w-0 touch-pan-y grid-cols-[repeat(8,minmax(0,1fr))] items-center",
            !voice.enabled && "opacity-55",
          )}
          data-phone-row={from / PHONE_ROW}
          data-dot-row={voiceIndex}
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
      // a pattern plays left to right, whichever way the text runs
      dir="ltr"
      aria-current={selected}
      data-lane={voiceIndex}
      data-enabled={voice.enabled}
      data-size="pip"
      data-open={false}
      className="m-0 grid h-[30px] min-w-0 cursor-pointer grid-cols-[96px_minmax(0,1fr)] items-stretch border-x-0 border-t-0 border-b border-divider py-0 px-strip min-[400px]:px-panel"
      style={voiceStyle(voiceIndex)}
      onClick={openOnLaneClick(voiceIndex, onSelect)}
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
