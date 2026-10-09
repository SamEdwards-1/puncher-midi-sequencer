/**
 * Specimens for the pattern editor redesign (direction A, "Timeline"): the
 * dot vocabulary, a voice lane with its reach band, the open voice card with
 * the dot options strip, the lanes over the roll, and the phone layout.
 *
 * Everything here is presentational and derived from one set of pattern data,
 * so the lanes and the roll agree: `rollHits` plays each voice's dots through
 * the step the way the sequencer would. The production editor will replace
 * these piece by piece; the geometry and the states are the contract.
 */
import HeadphonesIcon from "mdi-react/HeadphonesIcon"
import VolumeMuteIcon from "mdi-react/VolumeMuteIcon"
import { type FC, type ReactNode, useState } from "react"
import { Button, ButtonGroup, IconToggleButton } from "../components/ui/Button"
import { cn } from "../components/ui/cn"
import { Select } from "../components/ui/Select"
import { Stepper } from "../components/ui/Stepper"
import { Toggle } from "../components/ui/Toggle"
import { patternJoins } from "../components/VoiceLanes/joins"
import { type DotSize, dotState, PatternDot } from "./PatternDot"
import { type VoiceIndex, VoiceNumber, voiceStyle } from "./SequencerPrimitives"

export const COLUMNS = 16

export type Articulation = "none" | "hold" | "tie"
export type Accent = "none" | "+" | "-"
export type Rule = "Up/Down" | "Lowest" | "Highest" | "Random"

export interface DotSpec {
  on: boolean
  articulation: Articulation
  accent: Accent
  ratchet: 1 | 2 | 3 | 4
  /** 10 … 100 */
  probability: number
  /** "3:3", "2x", "last" …; null for always */
  condition: string | null
  playing: boolean
  selected: boolean
}

export const dot = (spec: Partial<DotSpec> = {}): DotSpec => ({
  on: true,
  articulation: "none",
  accent: "none",
  ratchet: 1,
  probability: 100,
  condition: null,
  playing: false,
  selected: false,
  ...spec,
})

export interface VoiceSpec {
  voice: VoiceIndex
  name: string
  /** the pace's label, as the Voice card shows it */
  pace: string
  /** dots the voice gets through in one step at that pace */
  perStep: number
  /** the pattern's length, in dots */
  length: number
  rule: Rule
  /** the dot the voice is on when the step starts */
  start: number
  /** note length as a share of a dot, from the voice's Length */
  gate: number
  dots: DotSpec[]
}

const sixteen = (dots: DotSpec[]) =>
  Array.from({ length: COLUMNS }, (_, i) => dots[i] ?? dot({ on: i % 3 !== 1 }))

/** The four voices every specimen shows, on step 8 of an A minor sequence. */
export const specimenVoices: VoiceSpec[] = [
  {
    voice: 0,
    name: "Violin",
    pace: "1/16",
    perStep: 16,
    length: 6,
    rule: "Up/Down",
    start: 0,
    gate: 0.6,
    dots: sixteen([
      dot({ articulation: "hold" }),
      dot({ ratchet: 2, playing: true }),
      dot({ on: false }),
      dot({ accent: "+", condition: "3:3", selected: true }),
      dot({ probability: 50 }),
      dot({ accent: "-" }),
    ]),
  },
  {
    voice: 1,
    name: "Fingered Bass",
    pace: "1/8",
    perStep: 8,
    length: 8,
    rule: "Lowest",
    start: 0,
    gate: 0.95,
    dots: sixteen([
      dot(),
      dot({ on: false }),
      dot(),
      dot({ playing: true }),
      dot({ articulation: "tie" }),
      dot({ on: false }),
      dot({ ratchet: 3 }),
      dot({ on: false }),
    ]),
  },
  {
    voice: 2,
    name: "Pad 2 (warm)",
    pace: "1/4",
    perStep: 4,
    length: 16,
    rule: "Highest",
    start: 6,
    gate: 1,
    dots: sixteen([
      dot(),
      dot({ on: false }),
      dot(),
      dot(),
      dot({ on: false }),
      dot(),
      dot(),
      dot({ playing: true }),
      dot({ on: false }),
      dot({ accent: "+" }),
      dot(),
      dot({ on: false }),
      dot(),
      dot(),
      dot({ on: false }),
      dot(),
    ]),
  },
  {
    voice: 3,
    name: "Marimba",
    pace: "1/8T",
    perStep: 12,
    length: 12,
    rule: "Random",
    start: 0,
    gate: 0.5,
    dots: sixteen([
      dot(),
      dot({ on: false }),
      dot(),
      dot(),
      dot({ on: false }),
      dot({ accent: "+", playing: true }),
      dot(),
      dot({ on: false }),
      dot({ probability: 67 }),
      dot(),
      dot({ on: false }),
      dot({ condition: "2:2" }),
    ]),
  },
]

/** Where the playhead is in the specimens, as a share of the step. */
export const PLAYHEAD = 0.445

/** The step's notes, as rows of the sixteen-key roll (C5 at the top). */
export const ROLL_KEYS = [
  "C5",
  "B4",
  "B♭4",
  "A4",
  "A♭4",
  "G4",
  "G♭4",
  "F4",
  "E4",
  "E♭4",
  "D4",
  "D♭4",
  "C4",
  "B3",
  "B♭3",
  "A3",
]
export const isBlackKey = (row: number) =>
  ROLL_KEYS[row]?.includes("♭") ?? false
const STEP_NOTE_ROWS = [15, 12, 8, 5] // A3 C4 E4 G4

/**
 * The dots a voice reaches during one step, as runs of columns: one run, or
 * two where the pattern's end cuts it and it carries on from the first dot.
 */
export function reachRuns(voice: VoiceSpec): [first: number, count: number][] {
  const count = Math.min(voice.perStep, voice.length)
  const left = voice.length - voice.start
  return count <= left
    ? [[voice.start, count]]
    : [
        [voice.start, left],
        [0, count - left],
      ]
}

export interface Hit {
  voice: VoiceIndex
  /** 1-based, as the indices under the dots */
  dot: number
  row: number
  /** share of the step, 0 … 1 */
  left: number
  width: number
  chance: boolean
  selected: boolean
  playing: boolean
  soft: boolean
}

/**
 * The notes a voice plays through one step: its dots in turn from `start`,
 * cycling at the pattern's length, each picking a pitch by the rule. As the
 * engine plays them, a hold joins its dot to the one before: it plays
 * nothing, and the note before sounds on through it. A tie carries the note
 * before into its own: that note sounds until this one starts, or on the
 * same key, on through it. A ratchet splits the dot into equal hits.
 */
export function rollHits(voice: VoiceSpec, playhead = PLAYHEAD): Hit[] {
  const cell = 1 / voice.perStep
  const hits: Hit[] = []
  const random = [2, 0, 3, 1, 2, 1, 0, 3, 2, 3, 0, 1]
  const walk = [0, 1, 2, 3, 2, 1]
  const at = (t: number) => voice.dots[(voice.start + t) % voice.length]
  let step = 0
  for (let t = 0; t < voice.perStep; t++) {
    const index = (voice.start + t) % voice.length
    const spec = voice.dots[index]
    if (spec === undefined || !spec.on || spec.articulation === "hold") continue
    const row =
      voice.rule === "Up/Down"
        ? STEP_NOTE_ROWS[walk[step++ % walk.length] ?? 0]
        : voice.rule === "Lowest"
          ? STEP_NOTE_ROWS[0]
          : voice.rule === "Highest"
            ? STEP_NOTE_ROWS[3]
            : STEP_NOTE_ROWS[random[t % random.length] ?? 0]
    const left = t * cell
    // the holds after it, each a dot more of its last hit's note
    let held = 0
    while (
      held < voice.length - 1 &&
      at(t + held + 1)?.articulation === "hold"
    ) {
      held++
    }
    const playing = spec.playing && playhead >= left && playhead < left + cell
    const hitCell = cell / spec.ratchet
    for (let k = 0; k < spec.ratchet; k++) {
      const hit: Hit = {
        voice: voice.voice,
        dot: index + 1,
        row: row ?? 0,
        left: left + k * hitCell,
        width:
          hitCell * voice.gate + (k === spec.ratchet - 1 ? held * cell : 0),
        chance: spec.probability < 100,
        selected: spec.selected,
        playing: playing && k === 0,
        soft: spec.accent === "-",
      }
      const previous = hits[hits.length - 1]
      if (k === 0 && spec.articulation === "tie" && previous !== undefined) {
        if (previous.row === hit.row) {
          // on the same key, the note before simply carries on
          previous.width = hit.left + hit.width - previous.left
          continue
        }
        previous.width = Math.max(previous.width, hit.left - previous.left)
      }
      hits.push(hit)
    }
  }
  return hits
}

const pct = (share: number) => `${+(share * 100).toFixed(3)}%`

const describe = (spec: DotSpec, index: number, length: number) => {
  const parts: string[] = []
  if (!spec.on) parts.push("off")
  else if (spec.probability < 100) parts.push(`${spec.probability} percent`)
  if (spec.accent === "+") parts.push("accent")
  if (spec.accent === "-") parts.push("soft")
  if (spec.ratchet > 1) parts.push(`ratchet ${spec.ratchet}`)
  if (spec.articulation !== "none") parts.push(spec.articulation)
  if (spec.condition !== null) parts.push(`condition ${spec.condition}`)
  if (spec.playing) parts.push("playing")
  if (spec.selected) parts.push("selected")
  if (index >= length) parts.push("past the length")
  return `Dot ${index + 1}${parts.length > 0 ? `, ${parts.join(", ")}` : ""}`
}

export interface SpecimenDotProps {
  spec: DotSpec
  voice: VoiceIndex
  /** 0-based position in the pattern */
  index: number
  /** the pattern's length; dots past it dim */
  length?: number
  size?: DotSize
  /** the index under the dot, on the open voice */
  numbered?: boolean
  collision?: boolean
  onClick?: () => void
}

/** A specimen's dot, drawn by the production PatternDot. */
export const SpecimenDot: FC<SpecimenDotProps> = ({
  spec,
  voice,
  index,
  length = COLUMNS,
  size = "big",
  numbered = false,
  collision = false,
  onClick,
}) => (
  <PatternDot
    state={dotState({
      on: spec.on,
      probability: spec.probability,
      accent: spec.accent,
      ratchet: spec.ratchet,
      condition: spec.condition !== null,
      playing: spec.playing,
      selected: spec.selected,
      beyond: index >= length,
    })}
    voice={voice}
    size={size}
    index={numbered ? index : undefined}
    collisions={collision ? [{ index: 0 }] : []}
    aria-label={`Voice ${voice + 1} ${describe(spec, index, length).toLowerCase()}`}
    aria-pressed={spec.selected}
    onClick={onClick}
  />
)

/** The reach band and the hold bridges and tie slurs, behind a row of dots. */
const RowMarks: FC<{
  voice: VoiceSpec
  from?: number
  columns?: number
}> = ({ voice, from = 0, columns = COLUMNS }) => {
  const to = from + columns
  const centre = (column: number) => (column - from + 0.5) / columns
  const inRow = (column: number) => column >= from && column < to
  return (
    <>
      {reachRuns(voice).map(([first, count], run, runs) => {
        const a = Math.max(first, from)
        const b = Math.min(first + count, to)
        if (b <= a) return null
        return (
          <i
            key={first}
            className="pe-band"
            data-cut={
              runs.length === 1 ? undefined : run === 0 ? "end" : "start"
            }
            style={{
              left: pct((a - from) / columns),
              width: pct((b - a) / columns),
            }}
          />
        )
      })}
      {patternJoins(voice.dots, voice.length).flatMap(
        ({ dot: into, articulation, from: out, cut }) => {
          // the dot it comes into: the first, where the pattern's end cuts it
          const target = cut === "start" ? 0 : out + 1
          // A join this row breaks, out of its last dot or into its first,
          // is drawn in halves, as the pattern's end breaks one.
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
          if (half === null) return []
          return [
            <i
              key={`${into}-${cut ?? "whole"}`}
              className={articulation === "hold" ? "pe-bridge" : "pe-slur"}
              data-cut={half === "whole" ? undefined : half}
              style={
                half === "start"
                  ? {
                      left: pct(centre(target) - 0.5 / columns),
                      width: pct(0.5 / columns),
                    }
                  : {
                      left: pct(centre(out)),
                      width: pct((half === "end" ? 0.5 : 1) / columns),
                    }
              }
            />,
          ]
        },
      )}
    </>
  )
}

const MuteSolo: FC<{ voice: VoiceIndex }> = ({ voice }) => (
  <span className="pe-ms">
    <IconToggleButton
      aria-label={`Mute voice ${voice + 1}`}
      aria-pressed={false}
    >
      <VolumeMuteIcon size={14} />
    </IconToggleButton>
    <IconToggleButton
      aria-label={`Solo voice ${voice + 1}`}
      aria-pressed={false}
    >
      <HeadphonesIcon size={14} />
    </IconToggleButton>
  </span>
)

const summary = (voice: VoiceSpec) => {
  const times = voice.perStep / voice.length
  const cycles =
    times === 1
      ? "1×"
      : Number.isInteger(times)
        ? `${times}×`
        : times < 1
          ? `${Math.round(times * 100) / 100}×`
          : `${Math.floor(times)}⅔×`.replace("⅔", times % 1 > 0.6 ? "⅔" : "⅓")
  return {
    line: `${voice.pace} · ${voice.length} dots · ${voice.rule}`,
    cycles,
  }
}

export interface VoiceLaneProps {
  voice: VoiceSpec
  /** the voice whose dot is selected: big dots, the options under them */
  open?: boolean
  children?: ReactNode
  onClose?: () => void
}

/**
 * A voice's sixteen dots in the shared columns, with its header and the
 * reach band. Open, it is a bordered card with 36 px numbered dots and
 * whatever is passed as children (the options strip) underneath; otherwise
 * a 28 px row of 12 px pips that keep every state.
 */
export const VoiceLane: FC<VoiceLaneProps> = ({
  voice,
  open = false,
  children,
  onClose,
}) => {
  const { line, cycles } = summary(voice)
  const lane = (
    <div className="pe-lane" data-open={open} style={voiceStyle(voice.voice)}>
      <div className="pe-lane-head">
        <VoiceNumber voice={voice.voice} aria-hidden="true" />
        <b>{voice.name}</b>
        <MuteSolo voice={voice.voice} />
        {open && (
          <small>
            {line} · {cycles} a step
          </small>
        )}
      </div>
      <div className="pe-columns">
        <RowMarks voice={voice} />
        {voice.dots.map((spec, i) => (
          <SpecimenDot
            // biome-ignore lint/suspicious/noArrayIndexKey: a dot's index is its position
            key={i}
            spec={spec}
            voice={voice.voice}
            index={i}
            length={voice.length}
            size={open ? "big" : "pip"}
            numbered={open}
            collision={open && i === 0 && voice.voice === 0}
          />
        ))}
      </div>
      <div className="pe-lane-aside">
        {open ? (
          <button
            type="button"
            className="pe-close"
            aria-label="Close the voice editor"
            onClick={onClose}
          >
            ×
          </button>
        ) : (
          cycles
        )}
      </div>
    </div>
  )
  return open ? (
    <section
      className="pe-card"
      aria-label={`Voice ${voice.voice + 1} editor`}
      style={voiceStyle(voice.voice)}
    >
      {lane}
      {children}
    </section>
  ) : (
    lane
  )
}

const PROBABILITIES = [100, 90, 80, 70, 60, 50, 40, 30, 20, 10]
const CONDITIONS = [
  "always",
  "2:2",
  "3:3",
  "4:4",
  "1x",
  "2x",
  "last",
  "not last",
]

/** The selected dot's options, in a strip under its voice's dots. */
export const DotOptionsStrip: FC<{
  voice: VoiceSpec
  index: number
  spec: DotSpec
}> = ({ voice, index, spec: initial }) => {
  const [spec, setSpec] = useState(initial)
  const [velocity, setVelocity] = useState(109)
  const patch = (change: Partial<DotSpec>) => setSpec({ ...spec, ...change })
  const segment = <T extends string | number>(
    label: string,
    value: T,
    options: readonly { value: T; text: string }[],
    pick: (value: T) => void,
  ) => (
    <div className="pe-group">
      <span className="pe-group-label">{label}</span>
      <ButtonGroup aria-label={label}>
        {options.map((option) => (
          <Button
            key={option.value}
            size="sm"
            active={option.value === value}
            aria-pressed={option.value === value}
            onClick={() => pick(option.value)}
          >
            {option.text}
          </Button>
        ))}
      </ButtonGroup>
    </div>
  )
  return (
    <div className="pe-strip" style={voiceStyle(voice.voice)}>
      <div className="pe-group">
        <span className="pe-group-label">
          Dot {index + 1} · of {voice.length}
        </span>
        <Toggle
          checked={spec.on}
          label={`Dot ${index + 1} on`}
          onChange={(on) => patch({ on })}
        />
      </div>
      {segment<Articulation>(
        "Articulation",
        spec.articulation,
        [
          { value: "none", text: "None" },
          { value: "hold", text: "Hold" },
          { value: "tie", text: "Tie" },
        ],
        (articulation) => patch({ articulation }),
      )}
      {segment<Accent>(
        "Accent",
        spec.accent,
        [
          { value: "-", text: "−" },
          { value: "none", text: "None" },
          { value: "+", text: "+" },
        ],
        (accent) => patch({ accent }),
      )}
      <div className="pe-group">
        <span className="pe-group-label">Velocity</span>
        <Stepper
          value={velocity}
          min={1}
          max={127}
          label="Velocity"
          onChange={setVelocity}
        />
      </div>
      {segment<1 | 2 | 3 | 4>(
        "Ratchet",
        spec.ratchet,
        [1, 2, 3, 4].map((n) => ({ value: n as 1 | 2 | 3 | 4, text: `${n}` })),
        (ratchet) => patch({ ratchet }),
      )}
      <div className="pe-group">
        <span className="pe-group-label">Probability</span>
        <Select
          compact
          aria-label="Probability"
          value={spec.probability}
          onChange={(event) =>
            patch({ probability: Number(event.currentTarget.value) })
          }
        >
          {PROBABILITIES.map((p) => (
            <option key={p} value={p}>
              {p}%
            </option>
          ))}
        </Select>
      </div>
      <div className="pe-group">
        <span className="pe-group-label">Condition</span>
        <Select
          compact
          aria-label="Condition"
          value={spec.condition ?? "always"}
          onChange={(event) =>
            patch({
              condition:
                event.currentTarget.value === "always"
                  ? null
                  : event.currentTarget.value,
            })
          }
        >
          {CONDITIONS.map((c) => (
            <option key={c} value={c}>
              {c === "always" ? "Always" : c}
            </option>
          ))}
        </Select>
      </div>
      <button
        type="button"
        className="pe-more"
        aria-label="Copy, paste, shift, swap, insert, reset"
      >
        ⋯
      </button>
    </div>
  )
}

/** The notes every voice plays this step, over sixteen key rows. */
export const Roll: FC<{
  voices: VoiceSpec[]
  playhead?: number
  className?: string
  keyLabels?: boolean
  children?: ReactNode
}> = ({
  voices,
  playhead = PLAYHEAD,
  className,
  keyLabels = true,
  children,
}) => {
  const rowTop = (row: number) => `calc(${pct(row / ROLL_KEYS.length)} + 2px)`
  return (
    <div className={cn("pe-roll", className)}>
      <div className="pe-keys" aria-hidden="true">
        {ROLL_KEYS.map((key, row) => (
          <i
            key={key}
            data-black={isBlackKey(row)}
            style={{ top: pct(row / ROLL_KEYS.length) }}
          />
        ))}
        {keyLabels &&
          ROLL_KEYS.map((key, row) =>
            key.startsWith("C") ? (
              <b key={key} style={{ top: pct(row / ROLL_KEYS.length) }}>
                {key}
              </b>
            ) : null,
          )}
      </div>
      <div className="pe-plot">
        {ROLL_KEYS.map((key, row) => (
          <i
            key={key}
            className="pe-row"
            data-black={isBlackKey(row)}
            style={{ top: pct(row / ROLL_KEYS.length) }}
          />
        ))}
        <i className="pe-gridlines" aria-hidden="true" />
        {voices.flatMap((voice) =>
          rollHits(voice, playhead).map((hit, i) => (
            <b
              key={`${voice.voice}-${i}`}
              className="pe-note"
              data-chance={hit.chance}
              data-selected={hit.selected}
              data-playing={hit.playing}
              title={`Voice ${hit.voice + 1} dot ${hit.dot} · ${ROLL_KEYS[hit.row]}`}
              style={{
                ...voiceStyle(hit.voice),
                left: pct(hit.left),
                width: pct(hit.width),
                top: rowTop(hit.row),
                opacity: hit.soft ? 0.75 : undefined,
              }}
            />
          )),
        )}
        {children}
        <i className="pe-playhead" style={{ left: pct(playhead) }} />
      </div>
      <div className="pe-roll-aside" />
    </div>
  )
}

const Ruler: FC<{ playhead?: number; corner?: ReactNode }> = ({
  playhead = PLAYHEAD,
  corner,
}) => (
  <div className="pe-ruler">
    <div className="pe-ruler-corner">{corner}</div>
    <div className="pe-ruler-marks">
      {["1", "1.2", "1.3", "1.4"].map((mark, i) => (
        <i key={mark} style={{ left: pct(i / 4) }}>
          {mark}
        </i>
      ))}
      {[1, 3, 5, 7].map((tick) => (
        <em key={tick} style={{ left: pct(tick / 8) }} />
      ))}
      <s style={{ left: pct(playhead) }} />
    </div>
    <div />
  </div>
)

/**
 * The lanes above the roll, as the desktop centre column shows them: the
 * selected dot's voice open with its options, the others as pip rows, then
 * the lane tabs, the ruler and the roll taking the rest of the height.
 */
export const TimelinePreview: FC<{ voices?: VoiceSpec[] }> = ({
  voices = specimenVoices,
}) => {
  const [open, setOpen] = useState<VoiceIndex | null>(0)
  const selected = (voice: VoiceSpec) =>
    voice.dots.findIndex((spec) => spec.selected)
  return (
    <div className="pe-timeline">
      <div className="pe-lanes">
        {voices.map((voice) => {
          const index = selected(voice)
          const isOpen = open === voice.voice
          return (
            <VoiceLane
              key={voice.voice}
              voice={voice}
              open={isOpen}
              onClose={() => setOpen(null)}
            >
              {isOpen && index >= 0 && voice.dots[index] !== undefined && (
                <DotOptionsStrip
                  voice={voice}
                  index={index}
                  spec={voice.dots[index]}
                />
              )}
            </VoiceLane>
          )
        })}
      </div>
      <div className="pe-tabs" role="tablist" aria-label="Lanes">
        {voices.map((voice) => (
          <button
            key={voice.voice}
            type="button"
            role="tab"
            aria-selected={false}
            style={voiceStyle(voice.voice)}
          >
            <i aria-hidden="true" />
            Velocity {voice.voice + 1}
          </button>
        ))}
        <button type="button" role="tab" aria-selected={true} data-envelope>
          CC 74
        </button>
        <button type="button" aria-label="Add a lane">
          +
        </button>
      </div>
      <Ruler />
      <Roll voices={voices} className="pe-roll-desktop" />
    </div>
  )
}

/** Two rows of eight 36 px dots: the open voice on a 390 px phone. */
const PhoneOpenVoice: FC<{ voice: VoiceSpec }> = ({ voice }) => {
  const { line, cycles } = summary(voice)
  return (
    <section
      className="pe-phone-open"
      aria-label={`Voice ${voice.voice + 1} editor`}
      style={voiceStyle(voice.voice)}
    >
      <div className="pe-phone-open-head">
        <VoiceNumber voice={voice.voice} aria-hidden="true" />
        <b>
          {voice.name}
          <small>
            {line} · {cycles} a step
          </small>
        </b>
        <MuteSolo voice={voice.voice} />
        <button
          type="button"
          className="pe-close"
          aria-label="Close the voice editor"
        >
          ×
        </button>
      </div>
      {[0, 8].map((from) => (
        <div key={from} className="pe-phone-row">
          <RowMarks voice={voice} from={from} columns={8} />
          {voice.dots.slice(from, from + 8).map((spec, k) => (
            <SpecimenDot
              // biome-ignore lint/suspicious/noArrayIndexKey: a dot's index is its position
              key={k}
              spec={spec}
              voice={voice.voice}
              index={from + k}
              length={voice.length}
              numbered
              collision={from + k === 0 && voice.voice === 0}
            />
          ))}
        </div>
      ))}
    </section>
  )
}

/** The Step tab on a phone: the open voice big, the others as pip rows, the roll below, the options one tap away. */
export const PhonePreview: FC<{ voices?: VoiceSpec[]; sheet?: boolean }> = ({
  voices = specimenVoices,
  sheet = false,
}) => {
  const [openVoice, ...others] = voices
  if (openVoice === undefined) return null
  const index = openVoice.dots.findIndex((spec) => spec.selected)
  return (
    <div className="pe-phone">
      <nav className="pe-phone-tabs" aria-label="Sections">
        {["Grid", "Step", "Voices", "Setup"].map((tab) => (
          <button key={tab} type="button" aria-current={tab === "Step"}>
            {tab}
          </button>
        ))}
      </nav>
      <div className="pe-phone-step">
        <h2>Step 08</h2>
        <small>A minor · 1 bar</small>
        <button
          type="button"
          aria-label="Expand the step editor"
          aria-expanded={false}
        >
          ›
        </button>
      </div>
      <PhoneOpenVoice voice={openVoice} />
      {others.map((voice) => (
        <div
          key={voice.voice}
          className="pe-phone-voice"
          style={voiceStyle(voice.voice)}
        >
          <div className="pe-phone-voice-head">
            <VoiceNumber voice={voice.voice} aria-hidden="true" />
            <b>{voice.name}</b>
          </div>
          <div className="pe-columns">
            <RowMarks voice={voice} />
            {voice.dots.map((spec, i) => (
              <SpecimenDot
                // biome-ignore lint/suspicious/noArrayIndexKey: a dot's index is its position
                key={i}
                spec={spec}
                voice={voice.voice}
                index={i}
                length={voice.length}
                size="pip"
              />
            ))}
          </div>
        </div>
      ))}
      <Ruler corner={<span className="pe-bar-label">Bar</span>} />
      <Roll voices={voices} className="pe-roll-phone" />
      <div className="pe-phone-bar" style={voiceStyle(openVoice.voice)}>
        <VoiceNumber voice={openVoice.voice} aria-hidden="true" />
        <div>
          <b>
            Dot {index + 1} · {openVoice.name}
          </b>
          <small>accent + · 109 · 3:3 · plays 3× this step</small>
        </div>
        <Button primary>Options ▴</Button>
      </div>
      {sheet && (
        <>
          <div className="pe-phone-dim" />
          <section className="pe-phone-sheet" aria-label="Dot options">
            <i className="pe-phone-handle" aria-hidden="true" />
            <div className="pe-phone-sheet-head">
              <VoiceNumber voice={openVoice.voice} aria-hidden="true" />
              <b>
                Dot {index + 1} · {openVoice.name}
                <small>of {openVoice.length} · plays 3× this step</small>
              </b>
              <button type="button" className="pe-close" aria-label="Close">
                ×
              </button>
            </div>
            {index >= 0 && openVoice.dots[index] !== undefined && (
              <DotOptionsStrip
                voice={openVoice}
                index={index}
                spec={openVoice.dots[index]}
              />
            )}
            <div className="pe-phone-sheet-actions">
              {[
                "Copy",
                "Paste",
                "◂ Shift",
                "Shift ▸",
                "◂ Swap",
                "Swap ▸",
                "+ Before",
                "Reset",
              ].map((action) => (
                <Button key={action}>{action}</Button>
              ))}
            </div>
            <Button primary className="pe-phone-done">
              Done
            </Button>
          </section>
        </>
      )}
    </div>
  )
}
