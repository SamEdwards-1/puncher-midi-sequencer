import {
  addEnvelope,
  ENVELOPE_MAX_VALUE,
  EnvelopeJSON,
  EnvelopePointJSON,
  EnvelopeShape,
  envelopeShape,
  erasePoint,
  gridTimes,
  inModulationRange,
  insertPoint,
  insertPointOnLine,
  ModulationJSON,
  modulatedVoice,
  modulationCC,
  modulationForCC,
  modulationStops,
  modulationValueAt,
  movePoint,
  moveSegment,
  nextEnvelopeId,
  noteNumberToName,
  paintPoints,
  patchPaceLength,
  presetLoopBeats,
  removePoint,
  StepNote,
  setDotVelocity,
  settingValue,
  snapTime,
  snapToModulation,
  stairsFor,
  stepPace,
  toBeatTimes,
  toStepTimes,
  updateEnvelope,
  VoiceIndex,
  valueAt,
} from "@midiseq/core"
import { comparer } from "mobx"
import {
  FC,
  KeyboardEvent,
  MouseEvent as ReactMouseEvent,
  RefObject,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import { usePatchEditor, usePatchGesture } from "../../actions/patch"
import { useAccentAmount } from "../../hooks/useAccentAmount"
import { useMobxGetter, useMobxSelector } from "../../hooks/useMobxSelector"
import { useOnscreen } from "../../hooks/useOnscreen"
import { usePatchSelector } from "../../hooks/usePatch"
import {
  type PointedNote,
  useEnvelopeGrid,
  useEnvelopeTool,
  useFlashDot,
  useHoveredDot,
  useRollView,
  useRollWidth,
  useSelectedDot,
  useSetPointedNoteDot,
} from "../../hooks/useSequencerView"
import {
  useDisabledVoiceNotes,
  useStepPreview,
} from "../../hooks/useStepPreview"
import { useStores } from "../../hooks/useStores"
import { useFormat, useLocalization } from "../../localize/useLocalization"
import { modulationValueLabel } from "../Modulation/labels"
import { IconButton } from "../ui/Button"
import { MaximizeIcon, MinimizeIcon } from "../ui/icons"
import { joinedDots } from "../VoiceLanes/joins"
import { EnvelopePointOptions } from "./EnvelopePointOptions"
import { EnvelopeRuler, RulerZoom } from "./EnvelopeRuler"
import {
  cellAt,
  envelopePaths,
  hitBar,
  hitPoint,
  hitSegment,
  hitVertex,
  isBlackKey,
  Plot,
  pianoRows,
  pointsWithin,
  stepCorners,
  timeAcross,
  timeAtX,
  toX,
  toY,
  valueAtY,
  WHOLE_STEP,
} from "./envelopeGeometry"
import { envelopeKey } from "./envelopeKeys"
import { observeDrag } from "./observeDrag"
import { PianoKeys } from "./PianoKeys"
import { Playhead } from "./Playhead"
import { RollCanvas } from "./RollCanvas"
import { ROLL_AXIS, ROLL_KEYS, ROLL_PAD } from "./rollGrid"
import { GridLayer, HighlightLayer, NotesLayer, RollBar } from "./rollLayers"
import { positionLabel, rollColumns } from "./rulerView"
import {
  dotKey,
  hitLollipop,
  pointsAlong,
  VelocityPoint,
  velocityPoints,
} from "./velocityLine"

/**
 * What the graph edits: one of the channel's CC envelopes, or the velocity
 * of the notes its voices play.
 */
export type GraphLane =
  | { kind: "cc"; envelope: EnvelopeJSON | null; cc: number; channel: number }
  | { kind: "velocity"; voice: VoiceIndex }

export const GRIDS = [
  { beats: 1, label: "1/4" },
  { beats: 0.5, label: "1/8" },
  { beats: 0.25, label: "1/16" },
  { beats: 0.125, label: "1/32" },
  { beats: 1 / 3, label: "1/8T" },
  { beats: 1 / 6, label: "1/16T" },
]

// the roll's height, under its ruler, until the column it scrolls in gives
// it more
export const GRAPH_HEIGHT = 240
// the ruler over the roll
const ROLL_RULER = 24
// A key's row is no shorter than this; more keys than fit so scroll in the
// roll, under its ruler.
const MIN_KEY = 12
const PAD = ROLL_PAD
// before the graph has been measured, and in tests
const FALLBACK_WIDTH = 480
// how far either side of a Draw press a note is caught
const REACH = 4
// a drag has to go this far sideways before a point leaves its time, so a
// straight drag up or down never nudges a point off the grid
const SIDEWAYS = 4
// how far apart an Erase stroke is checked for points, so none is stepped over
const ERASE_SAMPLE = 3
const AXIS = [127, 96, 64, 32, 0]
// a point's square handle, this many pixels across
const HANDLE = 6

const NO_POINTS: EnvelopePointJSON[] = []

// Guard: up to this many points every handle is drawn, on show or not, so a
// screen reader lists every point as an option of the roll's listbox, as it
// always has. Only a larger (recorded or imported) envelope has its
// offscreen handles culled, where their DOM nodes cost more than the full
// option list is worth; the keyboard still reaches every point (#103).
const CULL_HANDLES = 256

// The indexes of the handles drawn: those in [from, end), and any of `kept`
// outside it, in time order so the later is drawn on top, as hitPoint has it.
const handleIndexes = (
  count: number,
  from: number,
  end: number,
  kept: (number | null)[],
): number[] => {
  const indexes = new Set<number>()
  for (const index of kept) {
    if (index !== null && index >= 0 && index < count) {
      indexes.add(index)
    }
  }
  for (let index = from; index < end; index++) {
    indexes.add(index)
  }
  return [...indexes].sort((a, b) => a - b)
}
// A modulated setting's values down the right, no closer than this; the
// graph is ruled at each where they are no closer than the second.
const MIN_LABEL_GAP = 13
const MIN_GUIDE_GAP = 5
// The axis's width, whatever it names: a setting's names wider than it
// reach left over the roll, as far as the second; a longer one is cut short.
const AXIS_WIDTH = ROLL_AXIS
const MAX_AXIS_WIDTH = 116

// The Erase tool's mouse pointer: the eraser icon, 24 pixels square, drawn
// on the graph where the mouse is in place of the system's pointer, which
// not every browser will draw from an image. Its hot spot is the rubbing
// edge, bottom left.
const ERASER_PATH =
  "M16.24,3.56L21.19,8.5C21.97,9.29 21.97,10.55 21.19,11.34L12,20.53C10.44,22.09 7.91,22.09 6.34,20.53L2.81,17C2.03,16.21 2.03,14.95 2.81,14.16L13.41,3.56C14.2,2.78 15.46,2.78 16.24,3.56M4.22,15.58L7.76,19.11C8.54,19.9 9.8,19.9 10.59,19.11L14.12,15.58L9.17,10.63L4.22,15.58Z"
const ERASER_HOT_SPOT = { x: 6, y: 18 }

// a square of `size` centred on (x, y)
const square = (x: number, y: number, size: number) => ({
  x: x - size / 2,
  y: y - size / 2,
  width: size,
  height: size,
})

const useWidth = (ref: RefObject<HTMLElement | null>, fallback: number) => {
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const element = ref.current
    if (element === null) {
      return
    }
    setWidth(element.clientWidth)
    if (typeof ResizeObserver === "undefined") {
      return
    }
    const observer = new ResizeObserver(() => setWidth(element.clientWidth))
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref])
  return width > 0 ? width : fallback
}

// a lollipop's head, this many pixels across
const HEAD = 7
// the selected dot's tag, and roughly a character's width of its font
const TAG_HEIGHT = 16
const TAG_CHARACTER = 6.1
// Roughly how wide the tag's text is: a full-width character, as Japanese
// and Chinese are written in, about twice a Latin one.
const tagTextWidth = (text: string) =>
  [...text].reduce(
    (width, character) =>
      width + ((character.codePointAt(0) ?? 0) >= 0x2e80 ? 2 : 1),
    0,
  ) * TAG_CHARACTER

/**
 * One note's velocity: a round head where it starts, at the height it plays,
 * and a stem held there for as long as it sounds, in its voice's colour. Only
 * the voice on show is given an index, and so can be picked out and edited.
 */
const Lollipop: FC<{
  plot: Plot
  point: VelocityPoint
  index?: number
  hovered?: boolean
}> = ({ plot, point, index, hovered = false }) => {
  const x = toX(plot, point.time)
  const y = toY(plot, point.value)
  const colour = `var(--midiseq-voice-${point.voice})`
  return (
    <g
      data-point={index}
      data-velocity={Math.round(point.value)}
      data-voice={point.voice}
    >
      <line
        data-stem
        x1={x}
        x2={Math.max(x, toX(plot, point.end))}
        y1={y}
        y2={y}
        stroke={colour}
        strokeWidth={hovered ? 2.5 : 1.5}
      />
      <circle
        cx={x}
        cy={y}
        r={(hovered ? HEAD + 2 : HEAD) / 2}
        fill={colour}
        stroke="var(--midiseq-background-dark)"
        strokeWidth={1}
      />
    </g>
  )
}

/**
 * The values of a modulated setting to name down the axis, as far apart as
 * `gap` needs: the first and last always, and every so many between, taken
 * from the first.
 */
const axisStops = (
  stops: { cc: number; label: string }[],
  spacing: number,
  gap: number,
) => {
  const every = Math.max(1, Math.ceil(gap / Math.max(spacing, 1e-9)))
  const last = stops.length - 1
  return stops.filter(
    (_, index) =>
      index === last ||
      (index % every === 0 && (last - index) * spacing >= gap),
  )
}

// a note's bar in the roll, where it is drawn and pointed at
interface Bar {
  note: StepNote
  x: number
  y: number
  width: number
  height: number
}

const barKey = ({ note }: Bar) => `${note.voice}-${note.note}-${note.start}`

/**
 * The notes sounding under the playhead, each voice's playing dot's, drawn
 * again over the roll with a glow in their voices' colours. Like the
 * playhead, it is watched each frame while the step sounds, and drawn again
 * only as a note starts or stops.
 */
const SoundingNotes: FC<{ step: number; bars: Bar[]; onscreen: boolean }> = ({
  step,
  bars,
  onscreen,
}) => {
  const { player } = useStores()
  // each wakes the loop: playing starts, or a click sounds a step
  const isPlaying = useMobxGetter(player, "isPlaying")
  const preview = useMobxGetter(player, "preview")
  // the latest bars, read each frame, so a redraw never restarts it
  const latest = useRef(bars)
  useLayoutEffect(() => {
    latest.current = bars
  })
  const [sounding, setSounding] = useState("")

  // biome-ignore lint/correctness/useExhaustiveDependencies: isPlaying and preview aren't read, but start the loop again
  useEffect(() => {
    let frame = 0
    const check = () => {
      const time = player.playhead(step)
      const keys =
        time === null
          ? ""
          : latest.current
              .filter(({ note }) => note.start <= time && time < note.end)
              .map(barKey)
              .join(" ")
      // an unchanged string bails out of the render, so a frame between
      // note edges costs no React work; offscreen, the loop stops (#334)
      setSounding(keys)
      if (onscreen && player.sounding()) {
        frame = requestAnimationFrame(check)
      }
    }
    check()
    return () => cancelAnimationFrame(frame)
  }, [player, step, isPlaying, preview, onscreen])

  const keys = new Set(sounding.split(" "))
  return (
    <g data-sounding-notes pointerEvents="none">
      {bars
        .filter((bar) => keys.has(barKey(bar)))
        .map((bar) => (
          <rect
            key={barKey(bar)}
            data-sounding={bar.note.voice}
            x={bar.x}
            y={bar.y}
            width={bar.width}
            height={bar.height}
            rx={2}
            fill={`var(--midiseq-voice-${bar.note.voice})`}
            style={{
              filter: `drop-shadow(0 0 4px var(--midiseq-voice-${bar.note.voice}))`,
            }}
          />
        ))}
    </g>
  )
}

/**
 * One step's CC envelope, or its notes' velocities, over a piano roll of the
 * notes the step plays. The notes follow the voices — pace, pattern,
 * ratchets, gate, rule — and can't be touched here. Every voice's notes
 * are in its colour. Pointing at one, or at its lollipop, draws it in the
 * text's colour and has the voice lanes mark the dot that played it, unless
 * the sequence is running; pointing at a dot there outlines its notes. The
 * dot selected in the lanes has its notes ringed, and the first named, and
 * the notes sounding glow under the playhead.
 *
 * An envelope is edited as in Live, drawn as in Signal's control pane. Edit:
 * click the line to add a point on it, double-click anywhere to place one,
 * drag a point to move it, drag the line to raise or lower it, click a point
 * to delete it, right-click a point to type, step or drag its value or
 * delete it. Draw: drag to paint values across the grid. Points snap to
 * the grid unless Alt is held, and B switches between the two.
 *
 * From the keyboard a CC roll is a horizontal listbox of its points (see
 * envelopeKeys.ts for the keys): one point is active, named to a screen
 * reader through aria-activedescendant, and edits to it are said again in a
 * live region, as a changed option's name isn't reliably announced.
 *
 * Velocity is drawn as in Signal's velocity pane: a lollipop for each note,
 * its head where the note starts, as high as it plays, its stem as long as
 * the note sounds. The voice on show is in its colour and can be edited; the
 * others are dimmed behind it, to be seen and not touched. Dragging a head or
 * stem up or down sets the note's velocity, clicking a head returns its note
 * to the voice's, and Draw paints across them. A note's velocity is its dot's,
 * so every note from that dot moves with it, and one landing near an accent's
 * velocity makes that accent.
 *
 * A CC that modulates a setting reads down the right as the setting's
 * values, and its points snap to them, Alt or not; a dashed line marks the
 * setting's own value, which a step without the envelope plays.
 *
 * The ruler belongs to the roll, the collapse toggle in its corner over the
 * keys; the keys and the axis keep to their own widths, and the roll takes
 * the rest of the column's. `height` is the roll's, below the
 * ruler: taller, its values are spread further apart, and its keys too until
 * they all fit. Until then they scroll inside it, the values staying put.
 */
export const EnvelopeGraph: FC<{
  step: number
  lane: GraphLane
  height?: number
}> = ({ step, lane, height = GRAPH_HEIGHT }) => {
  const { sequencerStore, player } = useStores()
  // what the graph reads of the patch, each part on its own, so an edit
  // that changes none of them passes it by
  const voices = usePatchSelector((patch) => patch.voices)
  const scale = usePatchSelector((patch) => patch.scale)
  const beginGesture = usePatchGesture()
  const [chosenTool, setTool] = useEnvelopeTool()
  // the eraser is for envelope points, which a velocity lane has none of
  const tool =
    lane.kind === "velocity" && chosenTool === "erase" ? "edit" : chosenTool
  const [gridBeats] = useEnvelopeGrid()
  const { accentAmount } = useAccentAmount()
  // the sequence moving on, Play pressed and not paused since
  const running = useMobxSelector(
    () => player.isPlaying && !player.isPaused,
    [player],
  )
  const setPointedNoteDot = useSetPointedNoteDot()
  const flashDot = useFlashDot()
  // the pattern dot under the mouse in the lanes
  const [hoveredDot] = useHoveredDot()
  // the dot selected in the lanes, whose notes are ringed
  const selectedDot = useSelectedDot()
  const localized = useLocalization()
  const format = useFormat()
  const frame = useRef<HTMLDivElement>(null)
  const svg = useRef<SVGSVGElement>(null)
  const width = useWidth(frame, FALLBACK_WIDTH)
  // the roll and its ruler, which scroll the keys that don't fit
  const scroller = useRef<HTMLDivElement>(null)
  // the playhead and sounding notes stop drawing while the roll is offscreen
  const onscreen = useOnscreen(scroller)
  const [scrollTop, setScrollTop] = useState(0)
  // A scroll redraws the whole roll, and a wheel can fire several scroll
  // events a frame: take the latest once per frame, not each event (#334).
  const scrollFrame = useRef(0)
  useEffect(() => () => cancelAnimationFrame(scrollFrame.current), [])
  const onRollScroll = (element: HTMLDivElement) => {
    cancelAnimationFrame(scrollFrame.current)
    scrollFrame.current = requestAnimationFrame(() =>
      setScrollTop(element.scrollTop),
    )
  }
  // the stretch of the step zoomed in on, from the ruler; kept from step to
  // step, as they all share one pace, and followed by the voice lanes laid
  // out against the roll
  const [view, setView] = useRollView()
  // a roll drawn afresh — a phone's, back from another tab — shows the
  // whole step, as it always has
  useEffect(() => () => setView(WHOLE_STEP), [setView])
  const [, setRollWidth] = useRollWidth()
  useEffect(() => setRollWidth(width - 2 * PAD), [width, setRollWidth])
  // the time the ruler was pressed on, ruled through the roll while it drags
  const [mark, setMark] = useState<number | null>(null)
  const viewLength = view.end - view.start
  const plot: Plot = { width, height, pad: PAD, view }
  const [hover, setHover] = useState<{
    point: number | null
    segment: number | null
  }>({ point: null, segment: null })
  // where the mouse is over the graph, for the value readout
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null)
  const [dragging, setDragging] = useState(false)
  // the point right-clicked for its value, in the envelope and step it was
  // clicked in
  const [pointMenu, setPointMenu] = useState<{
    step: number
    id: number
    index: number
    at: { x: number; y: number }
    // opened from the keyboard, so focus goes back to the roll on close
    keyboard?: boolean
  } | null>(null)
  // the point the keyboard is on, an index into the step's points
  const [active, setActive] = useState<number | null>(null)
  // a keyboard edit to the active point, said again by the live region
  const [announcement, setAnnouncement] = useState("")
  // set by a press, so focus from the mouse doesn't pick a point
  const pressed = useRef(false)
  const [focused, setFocused] = useState(false)
  const pointIds = useId()
  const hintId = useId()
  const { editEnvelopePoints } = usePatchEditor()
  const envelope = lane.kind === "cc" ? lane.envelope : null
  // A velocity line runs from note to note; an envelope has its own shape,
  // and one about to be drawn onto the step will step, as new ones do.
  const shape: EnvelopeShape =
    lane.kind === "velocity"
      ? "ramps"
      : envelope === null
        ? "steps"
        : envelopeShape(envelope)

  // as long as the step lasts, which its own envelopes may modulate
  const stepBeats = usePatchSelector(
    (patch) => patchPaceLength(patch, stepPace(patch, step)),
    [step],
  )
  // the setting the CC drives, if it drives one
  const cc = lane.kind === "cc" ? lane.cc : null
  const modulation: ModulationJSON | undefined = usePatchSelector(
    (patch) => (cc === null ? undefined : modulationForCC(patch, cc)),
    [cc],
  )
  const snapValue = (value: number) =>
    modulation === undefined ? value : snapToModulation(modulation, value)
  // a Preset's custom presets, named as they were saved
  const customPresets = usePatchSelector((patch) => patch.customPresets)
  const stops = useMemo(
    () =>
      modulation === undefined
        ? []
        : modulationStops(modulation).map(({ value, cc }) => ({
            cc,
            label: modulationValueLabel(
              modulation.target,
              value,
              localized,
              customPresets,
              format,
            ),
          })),
    [modulation, localized, customPresets, format],
  )
  // the setting's own value, which a step without the envelope plays: where
  // the range reaches it
  const ownValue = usePatchSelector(
    (patch) => {
      if (modulation === undefined) {
        return null
      }
      const own = settingValue(patch, modulation.target)
      return inModulationRange(modulation, own)
        ? modulationCC(modulation, own)
        : null
    },
    [modulation],
  )
  // A voice's Preset envelope counts for one loop of its pattern from the
  // step's start (#310, rhythmModulation.ts): past it the step plays the
  // envelope's starting value, so that part of the step is shaded. Where
  // the loop ends, as a fraction of the step; null where it doesn't apply.
  const presetLoop = usePatchSelector(
    (patch) => {
      const target = modulation?.target
      if (target?.kind !== "voice" || target.setting !== "preset") {
        return null
      }
      const loop = presetLoopBeats(modulatedVoice(patch, target.voice, step, 0))
      return loop / patchPaceLength(patch, stepPace(patch, step))
    },
    [modulation, step],
  )
  // Stored in beats, drawn and edited as fractions of the step as it is now:
  // an envelope keeps its timing when the pace changes, and whatever lies
  // past a shortened step's end is kept, off to the right, rather than lost.
  // memoised so the line's geometry below is too: a hover or a selection
  // re-renders without the points changing (#103)
  const envelopePoints = useMemo(
    () =>
      envelope === null ? NO_POINTS : toStepTimes(envelope.points, stepBeats),
    [envelope, stepBeats],
  )
  const grid = useMemo(
    () => gridTimes(stepBeats, gridBeats),
    [stepBeats, gridBeats],
  )
  const preview = useStepPreview(step)
  const muted = useMobxSelector(() => player.mutedVoices, [player])
  const notes = useMemo(
    () => preview.notes.filter((note) => !muted.includes(note.voice)),
    [preview.notes, muted],
  )
  // A disabled voice plays nothing, so its notes are those it would play:
  // outlined, dashed, in the roll on every lane, and on its own velocity
  // lane their velocities as editable as any voice's.
  const offNotes = useDisabledVoiceNotes(step)
  const velocities =
    lane.kind === "velocity"
      ? [
          ...velocityPoints(notes, lane.voice),
          ...velocityPoints(offNotes, lane.voice),
        ]
      : []
  // every other voice's notes, dimmed behind the voice on show
  const otherVelocities =
    lane.kind === "velocity"
      ? ([0, 1, 2, 3] as const)
          .filter((voice) => voice !== lane.voice)
          .flatMap((voice) => velocityPoints(notes, voice))
      : []
  // the roll's keys top to bottom: all of them in range, or only those
  // played — with Transpose too while it is on, and always every note drawn
  const [collapsed, setCollapsed] = useState(false)
  const transposing = useMobxSelector(() => player.actions.transpose, [player])
  const shown = useMemo(
    () => [...notes, ...offNotes].map(({ note }) => note),
    [notes, offNotes],
  )
  const rows = usePatchSelector(
    (patch) => pianoRows(patch, collapsed, { transposing, shown }),
    [collapsed, transposing, shown],
    comparer.shallow,
  )
  const rowOf = useMemo(
    () => new Map(rows.map((note, index) => [note, index])),
    [rows],
  )
  // the keys spread over the roll, or as many as fit, the rest scrolled to
  const keyHeight = Math.max(MIN_KEY, (height - 2 * PAD) / rows.length)
  const overflow = Math.max(
    0,
    Math.ceil(keyHeight * rows.length - (height - 2 * PAD)),
  )
  const offset = Math.min(scrollTop, overflow)
  const keyY = (note: number) =>
    PAD + (rowOf.get(note) ?? 0) * keyHeight - offset
  // Where the keys don't all fit, the roll opens on the step's notes, from
  // step to step and as the keys change.
  const overflowing = overflow > 0
  // biome-ignore lint/correctness/useExhaustiveDependencies: only a new step or new keys move the scroll, not the roll growing as the column scrolls
  useLayoutEffect(() => {
    const element = scroller.current
    if (element === null || !overflowing) {
      return
    }
    const played = notes.flatMap(({ note }) => rowOf.get(note) ?? [])
    const centre =
      played.length === 0
        ? rows.length / 2
        : (Math.min(...played) + Math.max(...played) + 1) / 2
    element.scrollTop = Math.max(0, centre * keyHeight - (height - 2 * PAD) / 2)
  }, [step, rows, overflowing])
  // each note's bar in the roll, where it is drawn and pointed at
  const barsOf = (of: StepNote[]): Bar[] =>
    of
      .filter((note) => rowOf.has(note.note))
      .map((note) => ({
        note,
        x: toX(plot, note.start),
        y: keyY(note.note) + 0.5,
        width: Math.max(1, toX(plot, note.end) - toX(plot, note.start)),
        height: Math.max(1, keyHeight - 1),
      }))
  const bars = barsOf(notes)
  const offBars = barsOf(offNotes)
  // the envelope's line; a velocity lane has lollipops instead
  const points: EnvelopePointJSON[] = envelopePoints
  const span = { x: width - 2 * PAD, y: height - 2 * PAD }
  // the line and the shading under it, worked out once per points, shape,
  // size and zoom, not on every hover (#103)
  const { start: viewStart, end: viewEnd } = view
  const paths = useMemo(
    () =>
      envelopePaths(
        points,
        { width, height, pad: PAD, view: { start: viewStart, end: viewEnd } },
        shape,
      ),
    [points, shape, width, height, viewStart, viewEnd],
  )
  // Past CULL_HANDLES points, only the handles on show are drawn: those
  // within the view or close enough past its edge to show in the pad. The
  // hovered point, the one open for its value and the keyboard's (also the
  // one being dragged) are drawn wherever they are, so aria-activedescendant
  // always names a live element and a drag out of view keeps its handle.
  const handleReach = timeAcross(plot, PAD + HANDLE)
  const [shownFrom, shownTo] =
    points.length > CULL_HANDLES
      ? pointsWithin(points, viewStart - handleReach, viewEnd + handleReach)
      : [0, points.length]

  // Lines as close as the grid allows, failing that beats, failing that
  // bars; and columns shaded in turn, by the bar or the beat as the zoom
  // allows.
  const { lines, bands } = rollColumns(view, stepBeats, gridBeats, span.x)

  const local = (event: MouseEvent) => {
    const rect = svg.current?.getBoundingClientRect()
    return {
      x: event.clientX - (rect?.left ?? 0),
      y: event.clientY - (rect?.top ?? 0),
    }
  }

  const snap = (time: number, free: boolean) =>
    free ? time : snapTime(time, stepBeats, gridBeats)

  const onMouseDown = (event: ReactMouseEvent<SVGSVGElement>) => {
    if (event.button !== 0) {
      return
    }
    // keeps the page from selecting text under a drag
    event.preventDefault()
    pressed.current = true
    frame.current?.focus()
    pressed.current = false
    setDragging(true)
    document.addEventListener("mouseup", () => setDragging(false), {
      once: true,
    })

    const down = event.nativeEvent
    if (lane.kind === "velocity") {
      editVelocities(down)
      return
    }
    const start = local(down)
    const original = envelopePoints
    const commit = beginGesture()
    // A lane the step has no envelope for gets one at the first mark.
    const id = envelope?.id ?? nextEnvelopeId(sequencerStore.patch)
    const setPoints = (next: EnvelopePointJSON[]) => {
      const current = sequencerStore.patch
      const points = toBeatTimes(
        next.map((point) => ({ ...point, value: snapValue(point.value) })),
        stepBeats,
      )
      commit(
        current.steps[step].envelopes.some((each) => each.id === id)
          ? updateEnvelope(current, step, id, { points })
          : addEnvelope(current, step, {
              cc: lane.cc,
              channel: lane.channel,
              points,
            }),
      )
    }
    const valueDelta = (dy: number) => (-dy / span.y) * ENVELOPE_MAX_VALUE
    // the second press of a double-click: never a delete or a second point
    const second = down.detail >= 2

    if (tool === "draw") {
      paint(original, start, down.altKey, setPoints, down)
      return
    }

    if (tool === "erase") {
      erase(original, start, setPoints, down)
      return
    }

    const pointIndex = hitPoint(original, plot, start.x, start.y)
    if (pointIndex !== null) {
      const point = original[pointIndex]
      // the keyboard carries on from the point the mouse took
      setActive(pointIndex)
      observeDrag(down, {
        onMove: (move, delta) => {
          const time =
            Math.abs(delta.x) < SIDEWAYS
              ? point.time
              : snap(point.time + (delta.x / span.x) * viewLength, move.altKey)
          setPoints(
            movePoint(
              original,
              pointIndex,
              time,
              point.value + valueDelta(delta.y),
            ),
          )
        },
        onClick: () => {
          if (!second) {
            setPoints(removePoint(original, pointIndex))
          }
        },
      })
      return
    }

    const segmentIndex = hitSegment(original, plot, start.x, start.y, shape)
    if (segmentIndex !== null) {
      observeDrag(down, {
        onMove: (_, delta) =>
          setPoints(
            moveSegment(original, segmentIndex, valueDelta(delta.y), shape),
          ),
        onClick: (up) => {
          if (!second) {
            setPoints(
              insertPointOnLine(
                original,
                snap(timeAtX(plot, start.x), up.altKey),
                shape,
              ),
            )
          }
        },
      })
      return
    }

    if (second) {
      setPoints(
        insertPoint(original, {
          time: snap(timeAtX(plot, start.x), down.altKey),
          value: valueAtY(plot, start.y),
        }),
      )
    }
  }

  /**
   * Rubs out the line's vertices the mouse passes over, from the press on, so
   * a click takes one and a drag sweeps up as many as it crosses. Stepped,
   * either end of a flat stretch — its point, or the corner where it jumps
   * on — takes the step, and the line steps again without it. The whole
   * stroke is one undo entry.
   */
  const erase = (
    original: EnvelopePointJSON[],
    start: { x: number; y: number },
    setPoints: (next: EnvelopePointJSON[]) => void,
    down: MouseEvent,
  ) => {
    let remaining = original
    const eraseAt = (x: number, y: number) => {
      const index = hitVertex(remaining, plot, x, y, shape)
      if (index !== null) {
        // what was under the eraser is about to be gone
        setHover({ point: null, segment: null })
        remaining = erasePoint(remaining, index, shape)
        setPoints(remaining)
      }
    }
    // a quick stroke skips between events, so each is followed from the last
    let last = start
    eraseAt(start.x, start.y)
    observeDrag(down, {
      onMove: (_, delta) => {
        const now = { x: start.x + delta.x, y: start.y + delta.y }
        const steps = Math.ceil(
          Math.hypot(now.x - last.x, now.y - last.y) / ERASE_SAMPLE,
        )
        for (let along = 1; along <= steps; along++) {
          eraseAt(
            last.x + ((now.x - last.x) * along) / steps,
            last.y + ((now.y - last.y) * along) / steps,
          )
        }
        last = now
      },
    })
  }

  /**
   * Paints values as the mouse passes, like Signal's pencil. On the grid,
   * each cell the mouse crosses holds one value — cells skipped by a quick
   * stroke are filled in along it — so the stroke comes out as flat steps.
   * With Alt, it follows the mouse freely; going back over a stretch paints
   * it again.
   */
  const paint = (
    original: EnvelopePointJSON[],
    start: { x: number; y: number },
    free: boolean,
    setPoints: (next: EnvelopePointJSON[]) => void,
    down: MouseEvent,
  ) => {
    const cells = new Map<number, number>()
    const samples = new Map<number, number>()
    let last: { time: number; value: number } | null = null

    const paintAt = (x: number, y: number) => {
      const time = timeAtX(plot, x)
      const value = snapValue(valueAtY(plot, y))
      if (free) {
        if (last !== null) {
          const low = Math.min(last.time, time)
          const high = Math.max(last.time, time)
          for (const painted of [...samples.keys()]) {
            if (painted > low && painted < high) {
              samples.delete(painted)
            }
          }
        }
        samples.set(time, value)
        const stroke = [...samples].map(([at, level]) => ({
          time: at,
          value: level,
        }))
        const times = stroke.map((point) => point.time)
        setPoints(
          paintPoints(
            original,
            Math.min(...times),
            Math.max(...times),
            stroke,
            shape,
          ),
        )
      } else {
        const cell = cellAt(grid, time)
        const from = last === null ? cell : cellAt(grid, last.time)
        const fromValue = last === null ? value : last.value
        const steps = Math.abs(cell - from)
        for (let along = 0; along <= steps; along++) {
          const index = from + Math.sign(cell - from) * along
          cells.set(
            index,
            snapValue(
              steps === 0
                ? value
                : fromValue + ((value - fromValue) * along) / steps,
            ),
          )
        }
        const stairs = stairsFor(grid, cells)
        if (stairs !== null) {
          setPoints(
            paintPoints(original, stairs.from, stairs.to, stairs.stroke, shape),
          )
        }
      }
      last = { time, value }
    }

    paintAt(start.x, start.y)
    observeDrag(down, {
      onMove: (_, delta) => paintAt(start.x + delta.x, start.y + delta.y),
    })
  }

  /**
   * The lollipops take an envelope's point gestures, up and down only, and
   * Draw: each edit sets the velocity of the dots behind the notes.
   */
  const editVelocities = (down: MouseEvent) => {
    const start = local(down)
    const commit = beginGesture()
    const second = down.detail >= 2
    const valueDelta = (dy: number) => (-dy / span.y) * ENVELOPE_MAX_VALUE
    const apply = (
      drawn: Map<string, { point: VelocityPoint; value: number }>,
    ) => {
      let next = sequencerStore.patch
      for (const { point, value } of drawn.values()) {
        next = setDotVelocity(next, point.voice, point.dot, value, accentAmount)
      }
      commit(next)
    }
    // the dots behind these points, each raised from where it started
    const raise = (moved: VelocityPoint[], by: number) =>
      apply(
        new Map(
          moved.map((point) => [
            dotKey(point),
            { point, value: point.value + by },
          ]),
        ),
      )

    if (tool === "draw") {
      // the stroke's value is shown, not the note it started over
      setHover({ point: null, segment: null })
      const painted = new Map<string, { point: VelocityPoint; value: number }>()
      let last = { x: start.x, value: valueAtY(plot, start.y) }
      const paintTo = (from: typeof last, to: typeof last) => {
        for (const { point, value } of pointsAlong(
          velocities,
          plot,
          from,
          to,
        )) {
          painted.set(dotKey(point), { point, value })
        }
        if (painted.size > 0) {
          apply(painted)
        }
      }
      // a press catches the notes just either side of it
      paintTo(
        { x: start.x - REACH, value: last.value },
        { x: start.x + REACH, value: last.value },
      )
      observeDrag(down, {
        onMove: (_, delta) => {
          const now = {
            x: start.x + delta.x,
            value: valueAtY(plot, start.y + delta.y),
          }
          paintTo(last, now)
          last = now
        },
      })
      return
    }

    const pointIndex = hitLollipop(velocities, plot, start.x, start.y)
    if (pointIndex === null) {
      return
    }
    const point = velocities[pointIndex]
    const onHead = hitPoint([point], plot, start.x, start.y) !== null
    // held for the readout while the drag has the mouse
    setHover({ point: pointIndex, segment: null })
    observeDrag(down, {
      onMove: (_, delta) => raise([point], valueDelta(delta.y)),
      onClick: () => {
        if (onHead && !second) {
          // back to the voice's own velocity
          raise([point], voices[point.voice].velocity - point.value)
        }
      },
    })
  }

  const onMouseMove = (event: ReactMouseEvent<SVGSVGElement>) => {
    const { x, y } = local(event.nativeEvent)
    setPointer({ x, y })
    // while a button is down, the drag has the mouse
    if (event.buttons !== 0) {
      return
    }
    if (lane.kind === "velocity") {
      setHover({ point: hitLollipop(velocities, plot, x, y), segment: null })
      return
    }
    // what the eraser would take: a corner lights its step's point
    if (tool === "erase") {
      setHover({ point: hitVertex(points, plot, x, y, shape), segment: null })
      return
    }
    const point = hitPoint(points, plot, x, y)
    setHover({
      point,
      segment: point === null ? hitSegment(points, plot, x, y, shape) : null,
    })
  }

  // A point right-clicked opens for its value to be set exactly.
  const onContextMenu = (event: ReactMouseEvent<SVGSVGElement>) => {
    if (envelope === null) {
      return
    }
    const { x, y } = local(event.nativeEvent)
    const index = hitPoint(points, plot, x, y)
    if (index === null) {
      return
    }
    event.preventDefault()
    setPointMenu({
      step,
      id: envelope.id,
      index,
      at: { x: event.clientX, y: event.clientY },
    })
  }
  // shown only while its point is still there to edit
  const menuOpen =
    pointMenu !== null &&
    envelope !== null &&
    pointMenu.step === step &&
    pointMenu.id === envelope.id &&
    pointMenu.index < envelope.points.length
  const keyboardMenu = pointMenu?.keyboard === true
  const closePointMenu = useCallback(() => {
    setPointMenu(null)
    // Opened from the keyboard, focus goes back where it came from, unless a
    // press elsewhere has taken it on.
    const focus = document.activeElement
    if (
      keyboardMenu &&
      (focus === null ||
        focus === document.body ||
        focus.closest("[data-envelope-point-options]") !== null)
    ) {
      frame.current?.focus()
    }
  }, [keyboardMenu])

  // the point the keyboard is on, while the roll has one
  const activeIndex =
    lane.kind === "cc" && active !== null && active < points.length
      ? active
      : null
  const pointId = (index: number) => `${pointIds}-point-${index}`
  // a point as a screen reader hears it, e.g. "Point 2 at 1.1.3: 96"
  const pointLabel = (index: number, point: EnvelopePointJSON) =>
    format("sequencer-envelope-point-at", {
      point: index + 1,
      position: positionLabel(point.time * stepBeats),
      value:
        modulation === undefined
          ? String(Math.round(point.value))
          : modulationValueLabel(
              modulation.target,
              modulationValueAt(modulation, point.value),
              localized,
              customPresets,
              format,
            ),
    })

  // A keyboard edit, written as the mouse's are; a run of nudges to one point
  // undoes as one, as the point's options' steps do.
  const writePoints = (
    next: EnvelopePointJSON[],
    nudged: number | null,
  ): EnvelopePointJSON[] => {
    const snapped = next.map((point) => ({
      ...point,
      value: snapValue(point.value),
    }))
    const beats = toBeatTimes(snapped, stepBeats)
    if (envelope !== null) {
      editEnvelopePoints(
        step,
        envelope.id,
        beats,
        nudged === null
          ? undefined
          : `envelope-point-${step}-${envelope.id}-${nudged}`,
      )
    } else if (lane.kind === "cc") {
      beginGesture()(
        addEnvelope(sequencerStore.patch, step, {
          cc: lane.cc,
          channel: lane.channel,
          points: beats,
        }),
      )
    }
    return snapped
  }

  const onPointKey = (event: KeyboardEvent) => {
    if (lane.kind !== "cc") {
      return false
    }
    const result = envelopeKey(event, {
      points,
      active: activeIndex,
      grid,
      shape,
      viewStart: view.start,
      stops: stops.map(({ cc }) => cc),
      emptyValue: ownValue ?? ENVELOPE_MAX_VALUE / 2,
    })
    if (result === null) {
      return false
    }
    if (result.kind === "select") {
      setActive(result.index)
    } else if (result.kind === "edit") {
      const written = writePoints(
        result.points,
        result.nudge ? result.index : null,
      )
      setActive(result.index)
      setAnnouncement(
        result.index === null
          ? localized["sequencer-envelope-no-points"]
          : pointLabel(result.index, written[result.index]),
      )
    } else if (envelope !== null) {
      const point = points[result.index]
      const rect = svg.current?.getBoundingClientRect()
      setPointMenu({
        step,
        id: envelope.id,
        index: result.index,
        at: {
          x: (rect?.left ?? 0) + toX(plot, point.time) + HANDLE,
          y: (rect?.top ?? 0) + toY(plot, point.value) + HANDLE,
        },
        keyboard: true,
      })
    }
    return true
  }

  // On the graph B is Live's Draw key, and goes no further; nor do the
  // points' keys, which the app would otherwise take for its own.
  const onKeyDown = (event: KeyboardEvent) => {
    if (onPointKey(event)) {
      event.preventDefault()
      event.stopPropagation()
      return
    }
    if (
      event.code !== "KeyB" ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey
    ) {
      return
    }
    event.preventDefault()
    event.stopPropagation()
    if (!event.repeat) {
      setTool(tool === "draw" ? "edit" : "draw")
    }
  }

  const onKeyUp = (event: KeyboardEvent) => {
    if (event.code === "KeyB") {
      event.stopPropagation()
    }
  }

  const cursor =
    tool === "draw"
      ? "crosshair"
      : tool === "erase"
        ? // drawn on the graph instead
          "none"
        : hover.point !== null
          ? lane.kind === "velocity"
            ? "ns-resize"
            : "pointer"
          : hover.segment !== null
            ? "ns-resize"
            : "default"

  // The envelope's value where the mouse is, shown beside it while it is over
  // the line or a point, or dragging; on a velocity lane, the note's under it
  // or being dragged, or where a Draw stroke is.
  const readoutValue = (() => {
    if (pointer === null) {
      return null
    }
    if (lane.kind === "velocity") {
      const held = hover.point === null ? undefined : velocities[hover.point]
      return held !== undefined
        ? held.value
        : dragging && tool === "draw"
          ? valueAtY(plot, pointer.y)
          : null
    }
    if (
      points.length === 0 ||
      !(dragging || hover.point !== null || hover.segment !== null)
    ) {
      return null
    }
    // a point hovered may have just been deleted from under the mouse
    const hovered = hover.point === null ? undefined : points[hover.point]
    return hovered !== undefined && !dragging
      ? hovered.value
      : valueAt(points, timeAtX(plot, pointer.x), shape)
  })()
  const readout = (() => {
    if (readoutValue === null || pointer === null) {
      return null
    }
    const value = Math.round(readoutValue ?? 0)
    // a modulated setting's value by name
    const text =
      modulation === undefined
        ? String(value)
        : modulationValueLabel(
            modulation.target,
            modulationValueAt(modulation, value),
            localized,
            customPresets,
            format,
          )
    const labelWidth = 8 + 7 * text.length
    // clear of the eraser, where it is drawn
    const offset = tool === "erase" ? 22 : 10
    return {
      value,
      text,
      width: labelWidth,
      x: Math.min(Math.max(0, pointer.x + offset), width - labelWidth - 2),
      y: Math.max(2, pointer.y - 24),
    }
  })()

  // The note pointed at, whose dot the lanes mark, and its bar in
  // the roll, if it has one: the lollipop hovered on a velocity lane, or
  // else a note in the roll — though none under the envelope's point or
  // line, which have the mouse, none while a stroke is drawn or erased, and
  // none while the sequence runs, its notes coming and going under the mouse.
  const pointedNote = ((): (PointedNote & { bar: number | null }) | null => {
    if (running || pointer === null || (dragging && tool !== "edit")) {
      return null
    }
    if (lane.kind === "velocity" && hover.point !== null) {
      const point = velocities[hover.point]
      if (point === undefined) {
        return null
      }
      // the lollipop's own note, from its dot and starting with it
      const bar = bars.findIndex(
        ({ note }) =>
          note.voice === point.voice &&
          note.dot === point.dot &&
          note.start === point.time,
      )
      return {
        voice: point.voice,
        dot: point.dot,
        start: point.time,
        bar: bar === -1 ? null : bar,
      }
    }
    if (hover.point !== null || hover.segment !== null) {
      return null
    }
    const bar = hitBar(bars, pointer.x, pointer.y)
    if (bar === null) {
      return null
    }
    const { voice, dot, start } = bars[bar].note
    return { voice, dot, start, bar }
  })()

  // The bars as drawn, any that stand out over the rest: the one pointed at,
  // in the text's colour, which stands off the roll in every theme, and the
  // notes of the dot under the mouse in the lanes, outlined.
  const shownBars = bars
    .map((bar, index) => ({
      ...bar,
      pointedAt: index === pointedNote?.bar,
      lit:
        hoveredDot !== null &&
        bar.note.voice === hoveredDot.voice &&
        bar.note.dot === hoveredDot.dot,
    }))
    .sort((a, b) => Number(a.pointedAt || a.lit) - Number(b.pointedAt || b.lit))
  const pointedVoice = pointedNote?.voice
  const pointedDot = pointedNote?.dot
  const pointedStart = pointedNote?.start
  useEffect(() => {
    if (
      pointedVoice === undefined ||
      pointedDot === undefined ||
      pointedStart === undefined
    ) {
      return
    }
    setPointedNoteDot({
      voice: pointedVoice,
      dot: pointedDot,
      start: pointedStart,
    })
    return () => setPointedNoteDot(null)
  }, [pointedVoice, pointedDot, pointedStart, setPointedNoteDot])

  // The selected dot's notes, ringed: those of the dots its ties join it up
  // with, as the voice sounds them together. The first
  // of the dot's own, or failing that of the run's, is named, over the note
  // if there is room and otherwise under it.
  const joined = usePatchSelector(
    (patch) => {
      if (selectedDot === null) {
        return null
      }
      // the pattern as the step plays it, its length perhaps modulated
      const { pattern, patternLength } = modulatedVoice(
        patch,
        selectedDot.voice,
        step,
        0,
      )
      return joinedDots(pattern, patternLength, selectedDot.dot)
    },
    [selectedDot, step],
    comparer.structural,
  )
  // Each voice's dots' articulations as the step plays them, for the roll
  // to mark: a hold's note fills its step and lifts at the end, so it gets a
  // hard stop; a tie's runs into the next note, so a slur leads on to it.
  const articulations = usePatchSelector(
    (patch) =>
      patch.voices.map((_, voice) =>
        modulatedVoice(patch, voice as VoiceIndex, step, 0).pattern.map(
          ({ articulation }) => articulation,
        ),
      ),
    [step],
    comparer.structural,
  )
  const articulationOf = ({ note }: Bar) =>
    articulations[note.voice]?.[note.dot] ?? "none"
  const holds = bars.filter((bar) => articulationOf(bar) === "hold")
  const ties = bars.flatMap((bar) => {
    if (articulationOf(bar) !== "tie") {
      return []
    }
    // the voice's note it runs into, starting as this one ends
    const next = bars.find(
      ({ note }) =>
        note.voice === bar.note.voice &&
        note.start > bar.note.start &&
        Math.abs(note.start - bar.note.end) < 1e-6,
    )
    return [{ bar, next }]
  })
  const ringed =
    selectedDot === null || joined === null
      ? []
      : bars.filter(
          ({ note }) =>
            note.voice === selectedDot.voice && joined.includes(note.dot),
        )

  // The same layers for the canvases (#337, ROLL_CANVAS.md), drawn there
  // rather than as SVG wherever a 2D context can be had. The SVG draws them
  // until RollCanvas says it can, and again if a context is lost.
  const [canvasRoll, setCanvasRoll] = useState(false)
  const rollBar = ({ note, x, y, width, height }: Bar): RollBar => ({
    voice: note.voice,
    x,
    y,
    width,
    height,
  })
  const gridLayer: GridLayer = {
    rows: rows.map((note) => ({
      y: keyY(note),
      height: keyHeight,
      black: isBlackKey(note),
    })),
    bands: bands.map(({ from, to }) => ({
      x: toX(plot, from),
      width: Math.max(0, toX(plot, to) - toX(plot, from)),
    })),
    lines: lines.map(({ time, onBeat }) => ({ x: toX(plot, time), onBeat })),
  }
  const notesLayer: NotesLayer = {
    bars: bars.map(rollBar),
    holds: holds.map(rollBar),
    ties: ties.map(({ bar, next }) => ({
      from: rollBar(bar),
      next: next === undefined ? undefined : rollBar(next),
    })),
  }
  const standingOut = new Set(
    shownBars.filter((bar) => bar.pointedAt || bar.lit).map(barKey),
  )
  const highlightLayer: HighlightLayer = {
    pointed: shownBars.filter((bar) => bar.pointedAt).map(rollBar),
    lit: shownBars.filter((bar) => bar.lit).map(rollBar),
    ringed: ringed.map(rollBar),
    holds: holds.filter((bar) => standingOut.has(barKey(bar))).map(rollBar),
    ties: ties
      .filter(({ bar }) => standingOut.has(barKey(bar)))
      .map(({ bar, next }) => ({
        from: rollBar(bar),
        next: next === undefined ? undefined : rollBar(next),
      })),
  }

  const tagged =
    ringed.find(({ note }) => note.dot === selectedDot?.dot) ?? ringed[0]
  const tag = (() => {
    if (tagged === undefined || selectedDot === null) {
      return null
    }
    const text = format("sequencer-roll-dot-tag", {
      dot: selectedDot.dot + 1,
      note: noteNumberToName(tagged.note.note),
      velocity: tagged.note.velocity,
    })
    const tagWidth = 10 + tagTextWidth(text)
    const above = tagged.y - TAG_HEIGHT - 3
    return {
      text,
      width: tagWidth,
      x: Math.min(Math.max(2, tagged.x), width - tagWidth - 2),
      y: above >= 2 ? above : tagged.y + tagged.height + 3,
    }
  })()

  // the modulated setting's values, where they are ruled and named
  const stopSpacing =
    stops.length > 1 ? span.y / (stops.length - 1) : Number.POSITIVE_INFINITY
  const guides = stopSpacing >= MIN_GUIDE_GAP ? stops : []
  const named = axisStops(stops, stopSpacing, MIN_LABEL_GAP)

  // The ruler and the roll, which scroll the keys that don't fit: both stick
  // to the top of what scrolls, drawing the rows where it has scrolled them
  // to, so the values and the time stay put.
  return (
    <div
      ref={scroller}
      data-roll
      className="overflow-x-hidden overflow-y-auto"
      // time runs left to right, as in any DAW, whichever way the text runs
      dir="ltr"
      style={{ height: ROLL_RULER + height }}
      onScroll={(event) => onRollScroll(event.currentTarget)}
    >
      <div
        className="sticky top-0 grid"
        // the keys and the axis at their own widths, the roll across the
        // rest of the column
        style={{
          height: ROLL_RULER + height,
          gridTemplateColumns: `${ROLL_KEYS}px minmax(0, 1fr) ${AXIS_WIDTH}px`,
          gridTemplateRows: `${ROLL_RULER}px ${height}px`,
        }}
      >
        {/* the ruler's corner, over the keys */}
        <div
          className="flex items-center justify-center border-e border-b border-divider"
          style={{ background: "var(--midiseq-ruler-background)" }}
          data-ruler-corner
        >
          <IconButton
            className="h-[18px] w-[18px]"
            title={localized["sequencer-collapse-scale"]}
            aria-label={localized["sequencer-collapse-scale"]}
            aria-pressed={collapsed}
            active={collapsed}
            onClick={() => setCollapsed(!collapsed)}
          >
            {collapsed ? (
              <MaximizeIcon size={14} />
            ) : (
              <MinimizeIcon size={14} />
            )}
          </IconButton>
        </div>
        <div className="relative min-w-0 border-b border-divider">
          <EnvelopeRuler
            plot={plot}
            stepBeats={stepBeats}
            mark={mark}
            onView={setView}
            onMark={setMark}
            height={ROLL_RULER - 1}
          />
          {/* at the ruler's end, on its ground, over the last label */}
          <RulerZoom
            view={view}
            stepBeats={stepBeats}
            onView={setView}
            className="absolute top-0 right-0 h-full bg-[var(--midiseq-ruler-background)] ps-1"
          />
        </div>
        <div
          className="border-b border-divider"
          style={{ background: "var(--midiseq-ruler-background)" }}
        />
        <div className="border-e border-divider">
          <PianoKeys
            rows={rows}
            collapsed={collapsed}
            scale={scale}
            height={height}
            pad={PAD}
            keyHeight={keyHeight}
            offset={offset}
          />
        </div>
        {/* A CC roll is a listbox of its points; a velocity lane, which
            has no keyboard model yet, stays an application. The ring is
            drawn inside, as the column clips anything outside. */}
        {/* biome-ignore lint/a11y/useAriaPropsSupportedByRole: the role is listbox or application, both named, which the rule can't see through the ternary */}
        <div
          ref={frame}
          role={lane.kind === "cc" ? "listbox" : "application"}
          aria-label={localized["sequencer-envelope"]}
          aria-orientation={lane.kind === "cc" ? "horizontal" : undefined}
          aria-activedescendant={
            activeIndex === null ? undefined : pointId(activeIndex)
          }
          aria-describedby={lane.kind === "cc" ? hintId : undefined}
          aria-busy={preview.status === "pending"}
          tabIndex={0}
          data-tool={tool}
          className="relative min-w-0 rounded-sm outline-hidden focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-solid focus-visible:outline-theme"
          onKeyDown={onKeyDown}
          onKeyUp={onKeyUp}
          onFocus={() => {
            setFocused(true)
            // from the keyboard, as the APG's listbox does, onto the first
            if (!pressed.current && activeIndex === null && points.length > 0) {
              setActive(0)
            }
          }}
          onBlur={() => setFocused(false)}
        >
          {lane.kind === "cc" && (
            <span id={hintId} hidden>
              {localized["sequencer-envelope-keys-hint"]}
            </span>
          )}
          <RollCanvas
            width={width}
            height={height}
            grid={gridLayer}
            notes={notesLayer}
            highlights={highlightLayer}
            onscreen={onscreen}
            onSupport={setCanvasRoll}
          />
          <svg
            ref={svg}
            // between the listbox and its options, so it mustn't read as a
            // graphic of its own
            role={lane.kind === "cc" ? "none" : undefined}
            data-keys={`${rows[rows.length - 1]}-${rows[0]}`}
            width={width}
            height={height}
            // positioned, to lie over the canvases, which are
            className="relative block select-none"
            style={{ cursor }}
            onMouseDown={onMouseDown}
            onMouseMove={onMouseMove}
            // a note tapped flashes the dot that plays it, in the lanes
            // above, as pointing at it marks it with the mouse
            onPointerDown={(event) => {
              if (event.pointerType === "mouse") {
                return
              }
              const { x, y } = local(event.nativeEvent)
              const bar = hitBar(bars, x, y)
              if (bar !== null) {
                flashDot({
                  voice: bars[bar].note.voice,
                  dot: bars[bar].note.dot,
                })
              }
            }}
            onContextMenu={onContextMenu}
            onMouseLeave={() => {
              setHover({ point: null, segment: null })
              setPointer(null)
            }}
          >
            <title>{localized["sequencer-envelope"]}</title>
            {/* the canvases' layers, drawn here while they can't be */}
            {!canvasRoll && (
              <>
                <rect
                  width={width}
                  height={height}
                  fill="var(--midiseq-editor-background)"
                />

                {/* a row to each key, the black keys' darker, as the keyboard has */}
                {rows.map((note) => (
                  <rect
                    key={note}
                    data-row={note}
                    x={0}
                    y={keyY(note)}
                    width={width}
                    height={keyHeight}
                    fill={
                      isBlackKey(note)
                        ? "var(--midiseq-roll-black)"
                        : "var(--midiseq-roll-white)"
                    }
                  />
                ))}

                {bands.map(({ from, to }) => (
                  <rect
                    key={from}
                    data-band={from}
                    x={toX(plot, from)}
                    y={0}
                    width={Math.max(0, toX(plot, to) - toX(plot, from))}
                    height={height}
                    fill="var(--midiseq-roll-band)"
                  />
                ))}

                {lines.map(({ time, onBeat }) => (
                  <line
                    key={time}
                    x1={toX(plot, time)}
                    x2={toX(plot, time)}
                    y1={0}
                    y2={height}
                    stroke={
                      onBeat
                        ? "var(--midiseq-editor-grid)"
                        : "var(--midiseq-editor-grid-secondary)"
                    }
                    strokeWidth={1}
                  />
                ))}

                {shownBars.map(
                  ({ note, x, y, width, height, pointedAt, lit }) => (
                    <rect
                      key={`${note.voice}-${note.note}-${note.start}`}
                      data-note={note.note}
                      data-voice={note.voice}
                      data-pointed={pointedAt || undefined}
                      data-lit={lit || undefined}
                      x={x}
                      y={y}
                      width={width}
                      height={height}
                      rx={2}
                      fill={
                        pointedAt
                          ? "var(--midiseq-fg)"
                          : `var(--midiseq-voice-${note.voice})`
                      }
                      stroke={lit ? "var(--midiseq-fg)" : undefined}
                      strokeOpacity={lit ? 0.75 : undefined}
                    />
                  ),
                )}

                {/* a hold's hard stop: a bar across the note's square end */}
                {holds.map((bar) => (
                  <rect
                    key={barKey(bar)}
                    data-hold={bar.note.dot}
                    x={bar.x + bar.width - Math.min(3, bar.width / 2)}
                    y={bar.y - 1}
                    width={Math.min(3, bar.width / 2)}
                    height={bar.height + 2}
                    fill="var(--midiseq-fg)"
                    pointerEvents="none"
                  />
                ))}

                {/* a tie's slur, from the note's end on to the note it runs
                into, or trailing on past the step where that's in the next */}
                {ties.map(({ bar, next }) => {
                  const fromX = bar.x + bar.width
                  const fromY = bar.y + bar.height / 2
                  const endX = next === undefined ? fromX + 8 : next.x
                  const endY =
                    next === undefined ? fromY : next.y + next.height / 2
                  const bend = Math.min(
                    8,
                    Math.max(4, Math.abs(endY - fromY) / 2),
                  )
                  return (
                    <path
                      key={barKey(bar)}
                      data-tie={bar.note.dot}
                      d={`M ${fromX - 4} ${fromY} C ${fromX} ${fromY - bend}, ${endX} ${endY - bend}, ${endX + 4} ${endY}`}
                      fill="none"
                      stroke="var(--midiseq-fg)"
                      strokeWidth={1.5}
                      strokeLinecap="round"
                      pointerEvents="none"
                    />
                  )
                })}
              </>
            )}

            {/* The disabled voices' notes, as they would play them: outlines
                only, as they don't sound. Drawn here, over the canvases,
                rather than as a canvas layer: a step's are few, and they
                aren't pointed at, lit or ringed. */}
            {offBars.map((bar) => (
              <rect
                key={barKey(bar)}
                data-off-note={bar.note.note}
                data-voice={bar.note.voice}
                x={bar.x + 0.5}
                y={bar.y + 0.5}
                width={Math.max(0, bar.width - 1)}
                height={Math.max(0, bar.height - 1)}
                rx={2}
                fill="none"
                stroke={`var(--midiseq-voice-${bar.note.voice})`}
                strokeDasharray="3 2"
                pointerEvents="none"
              />
            ))}

            <SoundingNotes step={step} bars={bars} onscreen={onscreen} />

            {/* the selected dot's notes, ringed white, as the dot is, with
                an edge that reads on a light roll */}
            {!canvasRoll &&
              ringed.map((bar) => (
                <g
                  key={barKey(bar)}
                  data-selected-note={bar.note.dot}
                  fill="none"
                  pointerEvents="none"
                >
                  <rect
                    x={bar.x - 3}
                    y={bar.y - 3}
                    width={bar.width + 6}
                    height={bar.height + 6}
                    rx={4}
                    stroke="color-mix(in srgb, var(--midiseq-fg) 50%, transparent)"
                  />
                  <rect
                    x={bar.x - 1.5}
                    y={bar.y - 1.5}
                    width={bar.width + 3}
                    height={bar.height + 3}
                    rx={3}
                    stroke="#fff"
                    strokeWidth={1.5}
                  />
                </g>
              ))}
            {tag !== null && (
              <g data-dot-tag={tag.text} pointerEvents="none">
                <rect
                  x={tag.x}
                  y={tag.y}
                  width={tag.width}
                  height={TAG_HEIGHT}
                  rx={4}
                  fill="var(--midiseq-background-dark)"
                  stroke="color-mix(in srgb, var(--midiseq-fg) 35%, transparent)"
                />
                <text
                  x={tag.x + tag.width / 2}
                  y={tag.y + 11.5}
                  textAnchor="middle"
                  fontSize={10}
                  fontWeight={500}
                  fill="var(--midiseq-fg)"
                  fontFamily="var(--midiseq-mono-font)"
                >
                  {tag.text}
                </text>
              </g>
            )}

            {lane.kind === "velocity" &&
              [lane.voice].map((voice) => {
                // where a note counts as plain, or as either accent
                const base = voices[voice].velocity
                return [base - accentAmount, base, base + accentAmount]
                  .filter((level) => level >= 1 && level <= 127)
                  .map((level) => (
                    <line
                      key={`${voice}-${level}`}
                      data-level={level}
                      x1={0}
                      x2={width}
                      y1={toY(plot, level)}
                      y2={toY(plot, level)}
                      stroke={`var(--midiseq-voice-${voice})`}
                      strokeOpacity={level === base ? 0.45 : 0.3}
                      strokeDasharray={level === base ? undefined : "3 3"}
                    />
                  ))
              })}

            {lane.kind === "velocity" && (
              <>
                {/* the other voices', dimmed and out of reach */}
                <g data-other-velocities opacity={0.35} pointerEvents="none">
                  {otherVelocities.map((point) => (
                    <Lollipop
                      key={`${point.voice}-${point.dot}-${point.time}`}
                      plot={plot}
                      point={point}
                    />
                  ))}
                </g>
                {velocities.map((point, index) => (
                  <Lollipop
                    // biome-ignore lint/suspicious/noArrayIndexKey: a note is its place in time order
                    key={index}
                    plot={plot}
                    point={point}
                    index={index}
                    hovered={hover.point === index}
                  />
                ))}
              </>
            )}

            {/* where a modulated setting's values lie, which points snap
                to, and the one the setting has of its own */}
            {guides.map(({ cc }) => (
              <line
                key={cc}
                data-guide={cc}
                x1={0}
                x2={width}
                y1={toY(plot, cc)}
                y2={toY(plot, cc)}
                stroke="var(--midiseq-envelope)"
                strokeOpacity={0.14}
                pointerEvents="none"
              />
            ))}
            {ownValue !== null && (
              <line
                data-own-value={ownValue}
                x1={0}
                x2={width}
                y1={toY(plot, ownValue)}
                y2={toY(plot, ownValue)}
                stroke="var(--midiseq-envelope)"
                strokeOpacity={0.6}
                strokeDasharray="4 3"
                pointerEvents="none"
              />
            )}
            {presetLoop !== null && presetLoop < 1 && (
              <g data-preset-loop-end={presetLoop} pointerEvents="none">
                <rect
                  x={toX(plot, presetLoop)}
                  y={0}
                  width={Math.max(0, width - toX(plot, presetLoop))}
                  height={height}
                  fill="var(--midiseq-background)"
                  fillOpacity={0.5}
                />
                <line
                  x1={toX(plot, presetLoop)}
                  x2={toX(plot, presetLoop)}
                  y1={0}
                  y2={height}
                  stroke="var(--midiseq-envelope)"
                  strokeOpacity={0.8}
                  strokeDasharray="4 3"
                />
              </g>
            )}

            {points.length > 0 && (
              <>
                <path
                  d={paths.area}
                  fill="var(--midiseq-envelope)"
                  fillOpacity={0.08}
                />
                <path
                  data-envelope-line
                  d={paths.line}
                  fill="none"
                  stroke="var(--midiseq-envelope)"
                  strokeWidth={hover.segment !== null ? 2 : 1.25}
                />
                {shape === "steps" &&
                  stepCorners(points, shownFrom, shownTo).map((corner) => {
                    // lit with its step's point under the eraser, the two
                    // ends going together
                    const lit = tool === "erase" && hover.point === corner.index
                    return (
                      <rect
                        key={`corner-${corner.time}-${corner.value}`}
                        data-corner={corner.index}
                        {...square(
                          toX(plot, corner.time),
                          toY(plot, corner.value),
                          lit ? HANDLE + 2 : HANDLE,
                        )}
                        fill={
                          lit
                            ? "var(--midiseq-envelope)"
                            : "var(--midiseq-editor-background)"
                        }
                        stroke="var(--midiseq-envelope)"
                        strokeWidth={1.25}
                        pointerEvents="none"
                      />
                    )
                  })}
                {handleIndexes(points.length, shownFrom, shownTo, [
                  hover.point,
                  menuOpen ? pointMenu.index : null,
                  activeIndex,
                ]).map((index) => {
                  const point = points[index]
                  // lit while hovered, open for its value, or the keyboard's
                  const lit =
                    hover.point === index ||
                    (menuOpen && pointMenu.index === index) ||
                    activeIndex === index
                  return (
                    <rect
                      key={index}
                      id={pointId(index)}
                      role="option"
                      aria-selected={activeIndex === index}
                      aria-setsize={points.length}
                      aria-posinset={index + 1}
                      aria-label={pointLabel(index, point)}
                      data-point={index}
                      data-velocity={
                        lane.kind === "velocity"
                          ? Math.round(point.value)
                          : undefined
                      }
                      {...square(
                        toX(plot, point.time),
                        toY(plot, point.value),
                        lit ? HANDLE + 2 : HANDLE,
                      )}
                      fill={
                        lit
                          ? "var(--midiseq-envelope)"
                          : "var(--midiseq-editor-background)"
                      }
                      stroke="var(--midiseq-envelope)"
                      strokeWidth={1.25}
                    />
                  )
                })}
                {/* the keyboard's point, ringed while the roll has focus */}
                {focused && activeIndex !== null && (
                  <rect
                    data-active-point={activeIndex}
                    {...square(
                      toX(plot, points[activeIndex].time),
                      toY(plot, points[activeIndex].value),
                      HANDLE + 8,
                    )}
                    rx={2}
                    fill="none"
                    stroke="var(--midiseq-fg)"
                    strokeWidth={1.5}
                    pointerEvents="none"
                  />
                )}
              </>
            )}

            <Playhead step={step} plot={plot} onscreen={onscreen} />

            {mark !== null && (
              <line
                data-zoom-mark
                x1={toX(plot, mark)}
                x2={toX(plot, mark)}
                y1={0}
                y2={height}
                stroke="var(--midiseq-fg)"
                strokeOpacity={0.7}
                pointerEvents="none"
              />
            )}

            {readout !== null && (
              <g
                data-envelope-value={readout.value}
                data-envelope-label={readout.text}
                pointerEvents="none"
              >
                <rect
                  x={readout.x}
                  y={readout.y}
                  width={readout.width}
                  height={16}
                  rx={3}
                  fill="var(--midiseq-background-dark)"
                  stroke="var(--midiseq-envelope)"
                  strokeOpacity={0.7}
                />
                <text
                  x={readout.x + readout.width / 2}
                  y={readout.y + 12}
                  textAnchor="middle"
                  fontSize={11}
                  fill="var(--midiseq-fg)"
                  fontFamily="var(--midiseq-mono-font)"
                >
                  {readout.text}
                </text>
              </g>
            )}

            {/* the Erase tool's pointer, over everything else */}
            {tool === "erase" && pointer !== null && (
              <path
                data-eraser-cursor
                d={ERASER_PATH}
                transform={`translate(${pointer.x - ERASER_HOT_SPOT.x} ${pointer.y - ERASER_HOT_SPOT.y})`}
                fill="var(--midiseq-fg)"
                fillRule="evenodd"
                stroke="var(--midiseq-background-dark)"
                strokeWidth={1.2}
                strokeLinejoin="round"
                pointerEvents="none"
              />
            )}
          </svg>
        </div>
        <div
          aria-hidden
          data-axis
          // the colour of whatever it reads off: the envelope's own blue, or
          // the voice's
          className="relative min-w-0 font-mono text-micro"
          style={{
            color:
              lane.kind === "velocity"
                ? `var(--midiseq-voice-${lane.voice})`
                : "var(--midiseq-envelope)",
          }}
        >
          {modulation === undefined
            ? AXIS.map((value) => (
                <span
                  key={value}
                  className="absolute left-1 -translate-y-1/2"
                  style={{ top: toY(plot, value) }}
                >
                  {value}
                </span>
              ))
            : // a name wider than the axis reaches left over the roll, on
              // the roll's ground so it reads over the notes, and lets the
              // mouse through to them
              named.map(({ cc, label }) => (
                <span
                  key={cc}
                  data-axis-value={cc}
                  className="pointer-events-none absolute right-0 -translate-y-1/2 truncate whitespace-nowrap rounded-sm pe-0.5 ps-1"
                  style={{
                    top: toY(plot, cc),
                    maxWidth: MAX_AXIS_WIDTH,
                    background:
                      "color-mix(in srgb, var(--midiseq-editor-background) 85%, transparent)",
                  }}
                >
                  {label}
                </span>
              ))}
        </div>
      </div>
      {/* the keys' further rows, to scroll through */}
      {overflow > 0 && (
        <div aria-hidden data-roll-overflow style={{ height: overflow }} />
      )}
      {/* there before anything is said, or a screen reader misses it */}
      <div data-envelope-announce aria-live="polite" className="sr-only">
        {announcement}
      </div>
      {/* outside the graph, whose B key would take what is typed */}
      {menuOpen && (
        <EnvelopePointOptions
          step={step}
          envelope={envelope}
          index={pointMenu.index}
          modulation={modulation}
          at={pointMenu.at}
          onClose={closePointMenu}
        />
      )}
    </div>
  )
}
