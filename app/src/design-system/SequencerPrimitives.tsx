import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from "react"
import { StepArcGraphic } from "../components/SequenceGrid/StepArcGraphic"
import { cn } from "../components/ui/cn"
import { CrosshairsGpsIcon } from "../components/ui/mdi"
import { RestIcon } from "../components/ui/RestIcon"
import type { TokenStyle } from "./tokens"

export type VoiceIndex = 0 | 1 | 2 | 3
/**
 * A voice's colour, and the text drawn on it, as --midiseq-voice and
 * --midiseq-voice-on for everything inside. A theme without voice-on-N
 * (every one made before them) keeps on-surface text, as it had.
 */
export const voiceStyle = (voice: VoiceIndex): TokenStyle => ({
  "--midiseq-voice": `var(--midiseq-voice-${voice})`,
  "--midiseq-voice-on": `var(--midiseq-voice-on-${voice}, var(--midiseq-on-surface))`,
})

export function VoiceNumber({
  voice,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { voice: VoiceIndex }) {
  return (
    <span
      {...props}
      className={cn("ds-voice-number", props.className)}
      style={{ ...voiceStyle(voice), ...props.style }}
    >
      <span>{voice + 1}</span>
    </span>
  )
}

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
      <VoiceNumber voice={voice} aria-hidden="true" />
      {children ?? `Voice ${voice + 1}`}
    </span>
  )
}

type JumpPhase = "pending" | "landed"

export interface StepPadProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  step: number
  avatar?: { path: string; color: number }
  jumpSourcePhase?: JumpPhase
  jumpDestinationPhases?: readonly (JumpPhase | undefined)[]
  state?: "note" | "normal" | "rest" | "skip"
  hasNotes?: boolean
  /**
   * Whether the pad is selected, among a grid of them. Left out, the pad is
   * a button that acts rather than one that is pressed or not.
   */
  selected?: boolean
  playing?: boolean
  recordingTarget?: boolean
  /** Matching jump colors, indexed by the app's jump palette (0–7). */
  jumpSource?: number
  /**
   * One color, or one for each jump that leads here: target icons in a row
   * along the bottom, right-justified, the first jump's at the right.
   */
  jumpDestination?: number | readonly number[]
  /**
   * A rest nobody set: the quarter rest stands where the number would, which
   * the step's name still gives.
   */
  autoRest?: boolean
  /** Progress from 0 to 1. Omit for the catalog's looping preview animation. */
  progress?: number
  /** Duration of one preview revolution in milliseconds. */
  durationMs?: number
  /** Supply the app's audio-clock arc; null suppresses the preview arc. */
  playbackIndicator?: ReactNode
  /**
   * The record target's indicator (#472): shown on a recordingTarget pad in
   * place of the playing arc, whether or not the step plays.
   */
  recordingIndicator?: ReactNode
  /** Fill a responsive grid cell rather than using the catalog size. */
  fluid?: boolean
  voices?: VoiceIndex[]
}

const MAX_DESTINATIONS = 4

// One letter per colour of the jump palette (0–7), drawn beside a jump's
// crosshairs and said in a step's name, so a source and its destination pair
// up without telling their colours apart (WCAG 1.4.1).
const JUMP_LETTERS = "ABCDEFGH"
export const jumpLetter = (color: number) =>
  JUMP_LETTERS[color % JUMP_LETTERS.length]

/** Presentational pad: sequencing, keyboard shortcuts and playback stay with the caller. */
export function StepPad({
  step,
  avatar,
  jumpSourcePhase,
  jumpDestinationPhases,
  state = "note",
  hasNotes = true,
  selected,
  playing = false,
  recordingTarget = false,
  jumpSource,
  jumpDestination,
  autoRest = false,
  progress,
  durationMs = 2000,
  playbackIndicator,
  recordingIndicator,
  fluid = false,
  voices = [0],
  children,
  className,
  style,
  ...props
}: StepPadProps) {
  // as many as fit along the bottom, the first jump's at the right
  const destinations = (
    jumpDestination === undefined
      ? []
      : typeof jumpDestination === "number"
        ? [jumpDestination]
        : jumpDestination
  ).map((color, index) => ({ color, phase: jumpDestinationPhases?.[index] }))
  // A live route must remain visible even in a crowded destination.
  if (destinations.length > MAX_DESTINATIONS) {
    destinations.sort((a, b) => Number(!!b.phase) - Number(!!a.phase))
    destinations.length = MAX_DESTINATIONS
  }
  destinations.reverse()
  const active = playing && state !== "skip"
  const normal = state === "note" || state === "normal"
  const position =
    progress === undefined
      ? undefined
      : Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0))
  const name = `Step ${step}, ${normal && !hasNotes ? "empty" : state}${normal && hasNotes ? `, voices ${voices.map((voice) => voice + 1).join(", ")}` : ""}${active ? ", playing" : ""}${recordingTarget ? ", recording target" : ""}`
  return (
    <button
      type="button"
      aria-label={name}
      aria-pressed={selected}
      {...props}
      data-state={state}
      data-fluid={fluid || undefined}
      data-has-notes={hasNotes}
      data-playing={active}
      data-recording-target={recordingTarget}
      className={cn("ds-step", className)}
      style={
        {
          "--midiseq-step-duration": `${Math.max(1, Number.isFinite(durationMs) ? durationMs : 2000)}ms`,
          ...style,
        } as React.CSSProperties
      }
    >
      <span className="ds-step-surface" aria-hidden="true" />
      {avatar && (
        <svg
          className="ds-step-avatar"
          aria-hidden="true"
          viewBox="0 0 5 5"
          shapeRendering="crispEdges"
          fill={`var(--midiseq-jump-${avatar.color})`}
        >
          <path d={avatar.path} />
        </svg>
      )}
      <span className="ds-focus-arrival" aria-hidden="true" />
      <span className="ds-step-label">
        {autoRest ? (
          <RestIcon className="ds-step-rest" />
        ) : (
          <span className="ds-step-number">
            {String(step).padStart(2, "0")}
          </span>
        )}
        {!(recordingTarget && recordingIndicator !== undefined) &&
          active &&
          (playbackIndicator !== undefined ? (
            playbackIndicator
          ) : (
            <StepArcGraphic
              className="ds-step-progress"
              data-progress={position}
              data-animated={position === undefined}
              style={
                position === undefined
                  ? undefined
                  : { strokeDashoffset: 7.5 - position * 360 }
              }
            />
          ))}
      </span>
      {recordingTarget && recordingIndicator}
      {children}
      <span className="ds-step-notes" aria-hidden="true">
        {state === "rest" && !autoRest ? (
          <RestIcon className="ds-step-rest" />
        ) : state === "skip" ? (
          "\u00d7"
        ) : null}
      </span>
      {jumpSource !== undefined && (
        <span
          className="ds-step-jump-source"
          data-jump-phase={jumpSourcePhase}
          aria-hidden="true"
          style={{ color: `var(--midiseq-jump-${jumpSource})` }}
        >
          <span className="ds-step-jump-letter">{jumpLetter(jumpSource)}</span>
          <CrosshairsGpsIcon className="ds-step-jump" />
        </span>
      )}
      {destinations.length > 0 && (
        <span className="ds-step-jump-destinations" aria-hidden="true">
          {destinations.map(({ color, phase }, place) => (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: a place in the row is its identity
              key={place}
              className="ds-step-jump-tag"
              data-jump-phase={phase}
              style={{ color: `var(--midiseq-jump-${color})` }}
            >
              <span className="ds-step-jump-letter">{jumpLetter(color)}</span>
              <CrosshairsGpsIcon className="ds-step-jump ds-step-jump-destination" />
            </span>
          ))}
        </span>
      )}
    </button>
  )
}
