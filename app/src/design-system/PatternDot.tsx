import type { Accent, PaceId } from "@midiseq/core"
import type { ButtonHTMLAttributes, CSSProperties, FC, ReactNode } from "react"
import { cn } from "../components/ui/cn"
import { ChevronDownIcon, MusicNoteIcon } from "../components/ui/mdi"
import { PaceIcon } from "../components/ui/PaceIcon"
import { type VoiceIndex, voiceStyle } from "./SequencerPrimitives"

/** What a pattern dot shows: its options, and what is happening to it. */
export interface DotState {
  on: boolean
  /** the chance it plays, 1 … 100 */
  probability: number
  accent: Accent
  /** how many hits it plays, 1 … 4 */
  ratchet: number
  /** whether a condition decides which passes it plays on */
  condition: boolean
  /** the dot its voice is on */
  playing: boolean
  /** the dot whose options are open */
  selected: boolean
  /** past the pattern's length, though it still toggles */
  beyond: boolean
  /** the dot that played the note pointed at in the piano roll */
  pointed: boolean
  /** a dot of a preset looked at, before it is chosen, drawn dashed */
  previewed: boolean
}

export const dotState = (state: Partial<DotState> = {}): DotState => ({
  on: true,
  probability: 100,
  accent: "none",
  ratchet: 1,
  condition: false,
  playing: false,
  selected: false,
  beyond: false,
  pointed: false,
  previewed: false,
  ...state,
})

/** A collision the dot is in: which, for its colour, and whether it bobs. */
export interface DotCollision {
  index: number
  bouncing?: boolean
}

// the colours collisions take in turn, as styles.css defines them
const COLLISION_COLORS = 6
export const collisionColor = (index: number) =>
  `var(--midiseq-collision-${index % COLLISION_COLORS})`

export type DotSize = "big" | "pip"

/**
 * The attributes the stylesheet draws a dot from, one per state, so every
 * option keeps a channel of its own and each can be read off the element.
 */
export const dotAttributes = (state: DotState, size: DotSize = "big") => ({
  "data-size": size,
  "data-on": state.on,
  "data-chance": state.probability < 100,
  "data-accent": state.accent,
  "data-ratchet": state.ratchet,
  "data-condition": state.condition,
  "data-selected": state.selected,
  "data-beyond": state.beyond,
  "data-pointed": state.pointed,
  "data-previewed": state.previewed,
  // past the pattern's end, though a step lengthening it may play it:
  // whole while its note is pointed at
  "data-dimmed": state.beyond && !state.pointed,
})

/**
 * The white line under the dot its voice is playing, which also lights the
 * dot up in the voice's colour: playing has no attribute of its own, the
 * line is the mark. A caller that watches the playing dot itself, rather
 * than drawing the whole row again as it moves, passes this in as a child;
 * otherwise `playing` draws it.
 */
export const PatternDotPlayhead: FC = () => (
  <span aria-hidden data-playhead className="ds-dot-playhead" />
)

export interface PatternDotProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  state: DotState
  /** the voice whose colour it takes; otherwise the one around it */
  voice?: VoiceIndex
  /** 36 px for the open voice, or a 12 px pip that keeps every state */
  size?: DotSize
  /** Played velocity, including the voice, accent and per-dot offset. */
  velocity?: number
  /** 0-based position in the pattern, numbered under a big dot */
  index?: number
  /** the collisions it is in, one mark above it each */
  collisions?: readonly DotCollision[]
  /**
   * the pace its voice plays it at, the note it shows while pointed: a
   * sixteenth for a sixteenth voice, a dotted eighth for a dotted eighth;
   * without one, a plain music note
   */
  pace?: PaceId
  children?: ReactNode
}

// the pace's note, in the PUNCHER Notes font, filling the dot as the plain
// note does, its ink in the middle
const NOTE_SIZE = { fontSize: "85cqmin" }

/**
 * One dot of a voice's pattern, every option on its own channel: fill for
 * on and a small grey pip for off, a wedge of the chance below 100%, size
 * for an accent, that many hits for a ratchet, a corner pip for a condition,
 * an underline and a glow while playing, a ring when its options are open,
 * a quarter of its opacity past the pattern's length, a dashed ring while
 * it shows a preset not yet chosen, and its voice's pace
 * as a note, with a pulse, while a note it played is pointed at in the roll.
 * A hold or a tie is the lane's to draw, between the dots.
 */
export const PatternDot: FC<PatternDotProps> = ({
  state,
  voice,
  size = "big",
  velocity,
  index,
  collisions = [],
  pace,
  className,
  style,
  children,
  ...props
}) => (
  <button
    type="button"
    {...props}
    {...dotAttributes(state, size)}
    data-velocity-band={
      velocity === undefined
        ? undefined
        : Math.min(6, Math.max(0, Math.floor(velocity / 20)))
    }
    // a quick bounce as its music note appears
    className={cn("ds-dot", state.pointed && "dot-pulse", className)}
    style={
      {
        ...(voice === undefined ? {} : voiceStyle(voice)),
        "--ds-dot-chance": `${state.probability}%`,
        "--ds-dot-hits": state.ratchet,
        "--ds-dot-velocity-scale":
          velocity === undefined
            ? undefined
            : [0.55, 0.65, 0.75, 0.85, 0.95, 1.05, 1.15][
                Math.min(6, Math.max(0, Math.floor(velocity / 20)))
              ],
        ...style,
      } as CSSProperties
    }
  >
    {/* the dot itself, which an accent scales, leaving the marks around
        it where they are on every dot */}
    <span aria-hidden className="ds-dot-body">
      <span className="ds-dot-fill" />
      {state.condition && <span className="ds-dot-condition" />}
      {state.pointed && (
        // over any ratchet's hits while it shows, in a colour that stands
        // out on the dot: the voice's text colour on a filled one, otherwise
        // the text's, the panel showing through round a wedge or a pip
        <span
          data-note-mark
          className={cn(
            "ds-dot-note",
            state.on && state.probability >= 100 ? "text-voice-on" : "text-fg",
          )}
        >
          {pace === undefined ? (
            <MusicNoteIcon size="85%" />
          ) : (
            <PaceIcon pace={pace} style={NOTE_SIZE} centred />
          )}
        </span>
      )}
    </span>
    {collisions.length > 0 && (
      // above the dot and clear of the band's line, one chevron per
      // collision it is in, each in that collision's colour
      <span aria-hidden data-collision-mark className="ds-dot-collisions">
        {collisions.map(({ index: collision, bouncing = false }) => (
          <span
            key={collision}
            data-collision={collision}
            data-bouncing={bouncing}
            className={cn("flex", bouncing && "collision-bounce")}
            style={{ color: collisionColor(collision) }}
          >
            {/* its number over its chevron on a big dot, so the dots of
                one collision pair up without their colour (1.4.1) */}
            {size === "big" && (
              <span data-collision-number className="ds-dot-collision-number">
                {collision + 1}
              </span>
            )}
            <ChevronDownIcon
              size={22}
              stroke="currentColor"
              strokeWidth={1.2}
              strokeLinejoin="round"
            />
          </span>
        ))}
      </span>
    )}
    {index !== undefined && (
      <span aria-hidden className="ds-dot-index">
        {index + 1}
      </span>
    )}
    {state.playing && <PatternDotPlayhead />}
    {children}
  </button>
)
