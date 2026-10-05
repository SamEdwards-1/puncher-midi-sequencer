import type { ButtonHTMLAttributes, HTMLAttributes } from "react"
import { PLAYING_SCALE } from "../components/SequenceGrid/gridFit"
import { StepArcGraphic } from "../components/SequenceGrid/StepArcGraphic"
import { cn } from "../components/ui/cn"
import { RestIcon } from "../components/ui/RestIcon"
import type { TokenStyle } from "./tokens"

export type VoiceIndex = 0 | 1 | 2 | 3
export const voiceStyle = (voice: VoiceIndex): TokenStyle => ({
  "--midiseq-voice": `var(--midiseq-voice-${voice})`,
})

export function VoiceBadge({
  voice,
  children,
  className,
  style,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { voice: VoiceIndex }) {
  return (
    <span
      {...props}
      className={cn("ds-voice-badge", className)}
      style={{ ...voiceStyle(voice), ...style }}
    >
      <span className="ds-voice-number" aria-hidden="true">
        <span>{voice + 1}</span>
      </span>
      {children ?? `Voice ${voice + 1}`}
    </span>
  )
}

export interface StepPadProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  step: number
  state?: "note" | "rest" | "skip"
  hasNotes?: boolean
  selected?: boolean
  playing?: boolean
  recordingTarget?: boolean
  /** Progress from 0 to 1. Omit for the catalog's looping preview animation. */
  progress?: number
  /** Duration of one preview revolution in milliseconds. */
  durationMs?: number
  voices?: VoiceIndex[]
}

/** Presentational pad: sequencing, keyboard shortcuts and playback stay with the caller. */
export function StepPad({
  step,
  state = "note",
  hasNotes = true,
  selected = false,
  playing = false,
  recordingTarget = false,
  progress,
  durationMs = 2000,
  voices = [0],
  className,
  style,
  ...props
}: StepPadProps) {
  const active = playing && state !== "skip"
  const position =
    progress === undefined
      ? undefined
      : Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0))
  const name = `Step ${step}, ${state === "note" && !hasNotes ? "empty" : state}${state === "note" && hasNotes ? `, voices ${voices.map((voice) => voice + 1).join(", ")}` : ""}${active ? ", playing" : ""}${recordingTarget ? ", recording target" : ""}`
  return (
    <button
      type="button"
      aria-label={name}
      aria-pressed={selected}
      {...props}
      data-state={state}
      data-has-notes={hasNotes}
      data-playing={active}
      data-recording-target={recordingTarget}
      className={cn("ds-step", active && "step-playing", className)}
      style={
        {
          "--step-playing-scale": PLAYING_SCALE,
          "--midiseq-step-duration": `${Math.max(1, Number.isFinite(durationMs) ? durationMs : 2000)}ms`,
          ...style,
        } as React.CSSProperties
      }
    >
      {state === "rest" ? (
        <RestIcon size={20} aria-hidden="true" />
      ) : (
        <span className="ds-step-number">{step}</span>
      )}
      {active && (
        <StepArcGraphic
          className="ds-step-progress"
          data-progress={position}
          data-animated={position === undefined}
          style={
            position === undefined
              ? undefined
              : { transform: `rotate(${position * 360}deg)` }
          }
        />
      )}
    </button>
  )
}
