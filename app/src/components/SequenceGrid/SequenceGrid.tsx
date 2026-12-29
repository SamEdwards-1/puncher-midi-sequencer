import { gridWidth, noteNumberToName, stepCount } from "@midiseq/core"
import { atom, useAtom } from "jotai"
import {
  CSSProperties,
  FC,
  KeyboardEvent,
  MouseEvent,
  PointerEvent,
  RefObject,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import { usePatchEditor } from "../../actions/patch"
import { useSelectionActions } from "../../actions/selection"
import { jumpLetter, StepPad } from "../../design-system/SequencerPrimitives"
import { useAuditioned } from "../../hooks/useAuditioned"
import { useMediaQuery } from "../../hooks/useMediaQuery"
import { useMobxGetter, useMobxSelector } from "../../hooks/useMobxSelector"
import {
  GridEdit,
  useCollapseSelection,
  useGridEdit,
  useGridLanding,
  useGridMode,
  usePreviewOnClick,
  useSelectedStep,
  useSelectGroup,
  useSelectThrough,
  useStepSelection,
} from "../../hooks/useSequencerView"
import {
  useAvatarAnimation,
  useStepAvatars,
  useTileSwatches,
} from "../../hooks/useSettings"
import { useStepMidiDrag } from "../../hooks/useStepMidiDrag"
import { useStores } from "../../hooks/useStores"
import {
  Localized,
  useFormat,
  useLocalization,
} from "../../localize/useLocalization"
import { track } from "../../services/analytics"
import { InsertChordsDialog } from "../FileMenu/InsertChordsDialog"
import { OCTAVE_KEYS_WIDTH } from "../Scale/OctaveKeys"
import { SCALE_TAGS_WIDTH, SequenceScale } from "../Scale/SequenceScale"
import { SequenceRow } from "../SequenceRow/SequenceRow"
import { SequenceSummary, SUMMARY_ACTION } from "../SequenceRow/SequenceSummary"
import { StepEditor } from "../StepEditor/StepEditor"
import { IconButton } from "../ui/Button"
import { cn } from "../ui/cn"
import { menuPoint, Point } from "../ui/Menu"
import { ChevronLeftIcon, ChevronRightIcon, MusicNoteIcon } from "../ui/mdi"
import { Panel, PanelHeader, useScrollbarGutter } from "../ui/Panel"
import { LabeledToggle, Toggle } from "../ui/Toggle"
import { Tooltip } from "../ui/Tooltip"
import { useLongPress } from "../VoiceLanes/longPress"
import { ActionButtons, ActionIcons } from "./ActionButtons"
import {
  actionsUnder,
  GridPlacement,
  gridBottomAfter,
  gridPlacement,
} from "./gridScroll"
import { JumpCuePad } from "./JumpCuePad"
import { PatchName } from "./PatchName"
import { RadarContent, RadarView } from "./Radar/RadarView"
import { wheelTab } from "./Radar/shared/tabs"
import { RecordArc, RecordFill, useRecordFill } from "./RecordArc"
import { isAutoRest, isEmpty } from "./restSteps"
import { StepArc } from "./StepArc"
import { StepAvatarIcon } from "./StepAvatarIcon"
import { StepMenu } from "./StepMenu"
import { StepView, StepViewTabs } from "./StepViewTabs"
import { stepAvatar } from "./stepAvatar"
import { TileSwatches } from "./TileSwatches"

import { useGridFeedback } from "./useGridFeedback"

const JUMP_COLOURS = 8

// Like step selection, survive the phone's Grid tab unmounting for Step.
const stepViewAtom = atom<StepView>("grid")
const fifthsAtom = atom(false)

/** A jump that lands on a step: its colour, and the step it leaves. */
interface JumpIn {
  colour: number
  from: number
}

/** What a step pad draws, and says in its name. */
interface StepMark {
  content: string
  notes: number
  autoRest: boolean
  state: "normal" | "rest" | "skip"
  // its own jump: the colour, and the step it goes to
  source: { colour: number; to: number } | null
  dests: JumpIn[]
}

// a step's index as its pad shows it: "03"
const padStep = (index: number) => String(index + 1).padStart(2, "0")

// A landing wave is over in 420ms: each step settles in 260ms, and the
// steps start one after another across the 160ms left, so on a big grid
// they overlap closely and on a small one less so. styles.css holds the
// bounce's own length.
const LAND_MS = 260
const LAND_TOTAL_MS = 420

/**
 * The class that sets the steps bouncing in, from each import until the
 * wave is over, and the gap between one step starting and the next. Each
 * import takes the other of two classes: an animation starts again when its
 * name changes, so one import following another mid-wave starts it over.
 * Only an import made while the grid is shown sets it off.
 */
const useLanding = (count: number) => {
  const landing = useGridLanding()
  // an import from before the grid was shown — in another tab, say — has
  // already landed
  const shownAt = useRef(landing)
  const [on, setOn] = useState(false)
  const gap = (LAND_TOTAL_MS - LAND_MS) / Math.max(1, count - 1)
  useEffect(() => {
    if (landing === shownAt.current) {
      return
    }
    setOn(true)
    const done = setTimeout(() => setOn(false), LAND_TOTAL_MS + 50)
    return () => clearTimeout(done)
  }, [landing])
  return {
    token: landing,
    className: on
      ? landing % 2 === 0
        ? "step-land"
        : "step-land-again"
      : null,
    gap,
  }
}

// A step pushed off the grid's end slides out past its edge, then falls
// away and fades, in this long.
const FALL_MS = 240

// When a step an insert or a delete moved starts moving: in a wave from the
// edit to the grid's end, over the time a landing's wave takes.
const waveDelay = (edit: GridEdit, index: number, count: number) =>
  ((index - edit.step) * (LAND_TOTAL_MS - LAND_MS)) /
  Math.max(1, count - edit.step - 1)

/**
 * The edit to show, from each until its steps are done moving; null the
 * rest of the time. Set in a layout effect, so the steps an insert or a
 * delete moved never show where they end up before they are moving there.
 * Only an edit made while the grid is shown sets it off.
 */
const useEditShown = (count: number): GridEdit | null => {
  const edit = useGridEdit()
  const shownAt = useRef(edit)
  const [shown, setShown] = useState<GridEdit | null>(null)
  // the count only times the fall, so a change to it alone starts nothing
  const counted = useRef(count)
  counted.current = count
  useLayoutEffect(() => {
    if (edit === shownAt.current || edit === null) {
      return
    }
    setShown(edit)
    const last = counted.current - 1
    const falling =
      edit.pushedOff === undefined
        ? 0
        : waveDelay(edit, last, counted.current) + FALL_MS
    const done = setTimeout(
      () => setShown(null),
      Math.max(LAND_TOTAL_MS, falling) + 50,
    )
    return () => clearTimeout(done)
  }, [edit])
  return shown
}

/**
 * How a step moves with an edit, if it does. A cleared step squashes and
 * springs back empty; a pasted or an inserted one, each of a run, bounces
 * in as an import's steps do. The steps an insert or a delete moved nudge in from the side
 * they came from, in a wave from the edit to the grid's end. As with an
 * import, each edit takes the other of two classes, so one that follows
 * another mid-move starts it over.
 */
const editBounce = (edit: GridEdit, index: number, count: number) => {
  const again = edit.id % 2 === 0 ? "" : "-again"
  if (edit.kind === "clear" || edit.kind === "paste") {
    return (edit.steps ?? [edit.step]).includes(index)
      ? {
          className: `${edit.kind === "clear" ? "step-clear" : "step-land"}${again}`,
          delay: 0,
        }
      : null
  }
  if (index < edit.step) {
    return null
  }
  const name =
    edit.kind === "delete"
      ? "step-shift-back"
      : index < edit.step + edit.count
        ? "step-land"
        : "step-shift-on"
  return {
    className: `${name}${again}`,
    delay: waveDelay(edit, index, count),
  }
}

interface Arrival {
  delay: number
  // the growth that brought the step in, so an earlier one's end leaves it
  growth: number
}

/**
 * The steps a larger size has just brought onto the grid, each with the
 * delay its bounce waits: they land as an import's do, in a wave of their
 * own, so a drag that adds them one at a time bounces each as it comes. A
 * step keeps its bounce until it is over, however the size moves meanwhile.
 * The grid's own layout effect sets them, so a step never shows unbounced.
 */
const useArrivals = (count: number): ReadonlyMap<number, Arrival> => {
  const shown = useRef(count)
  const growths = useRef(0)
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>())
  const [arrivals, setArrivals] = useState<ReadonlyMap<number, Arrival>>(
    () => new Map(),
  )
  useLayoutEffect(() => {
    const from = shown.current
    shown.current = count
    if (count <= from) {
      return
    }
    const growth = ++growths.current
    const gap = (LAND_TOTAL_MS - LAND_MS) / Math.max(1, count - from - 1)
    setArrivals((current) => {
      const next = new Map(current)
      for (let index = from; index < count; index++) {
        next.set(index, { delay: (index - from) * gap, growth })
      }
      return next
    })
    const timer = setTimeout(() => {
      timers.current.delete(timer)
      setArrivals((current) => {
        const next = new Map(current)
        for (const [index, arrival] of current) {
          if (arrival.growth === growth) {
            next.delete(index)
          }
        }
        return next
      })
    }, LAND_TOTAL_MS + 50)
    timers.current.add(timer)
  }, [count])
  useEffect(() => {
    const pending = timers.current
    return () => {
      for (const timer of pending) {
        clearTimeout(timer)
      }
    }
  }, [])
  return arrivals
}

// Keep every step readable at the smallest scroll size, including 64-step grids.
const MIN_STEP_WIDTH = 85
// On a phone, where nothing is under the grid to scroll it smaller, a step
// only needs to be a finger wide, so a four-column grid fits a 320 px window.
const PHONE_MIN_STEP_WIDTH = 44
const PHI = 1.618034
// The spacing scale's steps (styles.css) the grid is laid out with, in px for
// the sums here. Keep the header height and the panel insets in sync
// with the stylesheet.
export const GRID_GAP = 6
export const GRID_BREATHING_BELOW = 16
// The same panel inset separates the pads from both control rows.
export const GRID_BREATHING = 42 + GRID_BREATHING_BELOW
const GAP = "var(--midiseq-space-group)"
const HEADER = "var(--midiseq-space-grid)"
const BREATHING_BELOW = "var(--midiseq-space-panel)"
const BREATHING = `calc(${HEADER} + ${BREATHING_BELOW})`
// the most of the column's height the grid starts at; it starts shorter
// still where the editors below it need the room to be in view
const START_SHARE = 0.6

// The four views (Grid, Pitch classes, Intervals, Voice leading) share one
// height, so a change of tab never moves the editors under them. Voice
// leading's wheel needs the most, so it sets the least that height can be;
// the grid sets it where its own pads need more. Match motion.css in rem.
const WHEEL = 28
// The narrowest column, in rem, where a chart still sits beside its details
// (radar.css stacks them under 44rem, inside the panel's insets). Stacked
// charts are two or three times the grid's height, so there each view keeps
// its own.
const SHARED_HEIGHT_WIDTH = 46
// What the scale's keys and names take beside the grid, in px: the inset, the
// keys, and the longest usual name on one line. Pads grow no wider than
// leaves it, or they would run under the names.
export const SCALE_ROOM = 176
const rootFontSize = () =>
  Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16

const useSize = (ref: RefObject<HTMLElement | null>) => {
  const [size, setSize] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const element = ref.current
    if (element === null) {
      return
    }
    const measure = () =>
      setSize({ width: element.clientWidth, height: element.clientHeight })
    measure()
    if (typeof ResizeObserver === "undefined") {
      return
    }
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref])
  return size
}

/** How tall `ref` is, border and all, kept up as it resizes. */
const useOuterHeight = (ref: RefObject<HTMLElement | null>) => {
  const [height, setHeight] = useState(0)
  useLayoutEffect(() => {
    const element = ref.current
    if (element === null) {
      return
    }
    const measure = () => setHeight(element.offsetHeight)
    measure()
    if (typeof ResizeObserver === "undefined") {
      return
    }
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref])
  return height
}

/**
 * Something pinned in the grid's pane, on the pane's ground; each says how far in its content sits.
 */
const CHIP =
  "pointer-events-auto box-border flex max-w-full items-center rounded-md bg-background py-bar"

// `className` sizes the panel where it sits in a tab rather than a column.
// Without `stepEditor`, as on a phone, where the step has a tab of its own,
// the grid's actions are all there is under it. With `sequenceRow` the
// sequencer's settings are a strip over the grid, and the patch's name and
// Audition step are pinned in the grid's pane; without it, as on a phone,
// they are in a title bar over the column, and the settings a line over the
// grid saying what they are, which opens them in a sheet.
export const SequenceGrid: FC<{
  className?: string
  stepEditor?: boolean
  sequenceRow?: boolean
}> = ({ className, stepEditor = true, sequenceRow = true }) => {
  const { sequencerStore, player, recorder } = useStores()
  const localized = useLocalization()
  const format = useFormat()
  const { editJump } = usePatchEditor()
  const [mode, setMode] = useGridMode()
  const [avatars, setAvatars] = useStepAvatars()
  const [animate, setAnimation] = useAvatarAnimation()
  const [preview, setPreview] = usePreviewOnClick()
  const [stepView, setStepView] = useAtom(stepViewAtom)
  const radar = stepView !== "grid"
  const wheel = wheelTab(stepView)
  const panelId = useId()
  const [fifths, setFifths] = useAtom(fifthsAtom)
  // a step dragged out of the browser lands as its MIDI file
  const stepMidi = useStepMidiDrag()

  const size = useMobxSelector(
    () => sequencerStore.patch.size,
    [sequencerStore],
  )
  const scroller = useRef<HTMLDivElement>(null)
  const { width, height } = useSize(scroller)
  const gutter = useScrollbarGutter(scroller)
  const columns = gridWidth(size)
  const rows = Math.ceil(stepCount(size) / columns)
  const last = stepCount(size) - 1
  /**
   * What each cell draws, as a compact signature so the grid only re-renders
   * when it changes. A jump's colour comes from the step it leaves, so adding
   * another seldom recolours the rest, and its source and destination both
   * carry it. Where an earlier step's jump already has that colour, as steps
   * 1 and 9 would, it takes the next one free, so no two share one until
   * there are more jumps than colours. A step targeted by several jumps shows
   * each one's colour, in a row of target icons, as a copy of a step that
   * jumps to a step outside those copied leaves it. An empty step between
   * two with notes is shown as a rest.
   */
  // A JSON string, so the selector compares by value; parsed once per change.
  const marksJson = useMobxSelector(() => {
    const { steps, size } = sequencerStore.patch
    const source: (number | null)[] = steps.map(() => null)
    const dest: JumpIn[][] = steps.map(() => [])
    const taken = new Set<number>()
    // only the steps in the grid, so a hidden one's jump holds no colour
    steps.slice(0, stepCount(size)).forEach((step, index) => {
      if (step.jump.dest === null) {
        return
      }
      let colour = index % JUMP_COLOURS
      for (let tries = 1; taken.has(colour) && tries < JUMP_COLOURS; tries++) {
        colour = (index + tries) % JUMP_COLOURS
      }
      taken.add(colour)
      source[index] = colour
      dest[step.jump.dest].push({ colour, from: index })
    })
    return JSON.stringify(
      steps.map((step, index): StepMark => {
        const autoRest = isAutoRest(steps, index, stepCount(size))
        return {
          content: JSON.stringify(step),
          notes: step.notes.length,
          autoRest,
          state:
            step.state === "rest" || autoRest
              ? "rest"
              : step.state === "skip"
                ? "skip"
                : "normal",
          source:
            source[index] === null || step.jump.dest === null
              ? null
              : { colour: source[index], to: step.jump.dest },
          dests: dest[index],
        }
      }),
    )
  }, [sequencerStore])
  const marks = useMemo(() => JSON.parse(marksJson) as StepMark[], [marksJson])
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)", false)
  const [swatchesOpen, setSwatchesOpen] = useTileSwatches()
  const showTiles = !radar && (avatars || swatchesOpen)
  const animateShapes = avatars && animate && !reduced
  // The last tiles drawn, by what each is made from. An edit arrives for every
  // pointer move or CC recorded, on the thread that sends MIDI, so only the
  // steps it changed are read again, and the rest keep the same object.
  const drawnTiles = useRef(
    new Map<string, ReturnType<typeof stepAvatar> | null>(),
  )
  const tiles = useMemo(() => {
    if (!showTiles) return []
    const before = drawnTiles.current
    const now: typeof before = new Map()
    const all = marks.slice(0, stepCount(size)).map(({ content }, index) => {
      const number = animateShapes ? index + 1 : undefined
      const key = `${number ?? ""}:${content}`
      let tile = now.get(key) ?? before.get(key)
      if (!now.has(key) && !before.has(key)) {
        try {
          tile = stepAvatar(JSON.parse(content), number)
        } catch {
          tile = null
        }
      }
      now.set(key, tile)
      return tile
    })
    drawnTiles.current = now
    return all
  }, [marks, size, showTiles, animateShapes])
  const failed = tiles.includes(null)
  useEffect(() => {
    if (failed)
      track("app_error", {
        action: "generate_step_avatar",
        error_name: "AvatarGenerationError",
      })
  }, [failed])

  // what a step's mark says it draws
  const drawn = (mark: StepMark) => ({
    source: mark.source?.colour,
    // every jump's colour that leads here, in the order they go
    dests: mark.dests.map((jump) => jump.colour),
    autoRest: mark.autoRest,
    hasNotes: mark.notes > 0,
    state: mark.state,
  })

  /**
   * A step's accessible name: what the pad draws, in words, so a screen
   * reader hears what sighted users see (WCAG 1.3.1, 4.1.2) — "Step 03, 4
   * notes, jump A to step 08". The number is the pad's own two digits, so
   * the name holds the visible label (2.5.3). Playing is left out: it moves
   * every step, and the name would be announced again at each.
   */
  const stepName = (
    lead: string,
    mark: StepMark,
    recordingTarget: boolean,
    fill: RecordFill,
    content?: RadarContent,
  ) => {
    const parts = [
      mark.state === "skip"
        ? localized["sequencer-step-state-skip"]
        : mark.state === "rest"
          ? localized["sequencer-step-state-rest"]
          : mark.notes === 0
            ? localized["sequencer-step-empty"]
            : format("sequencer-step-note-count", { count: mark.notes }),
      ...(content ? [content.name] : []),
      ...(content?.match ? [localized["sequencer-radar-match"]] : []),
      ...(mark.source === null
        ? []
        : [
            format("sequencer-step-jump-to", {
              jump: jumpLetter(mark.source.colour),
              step: padStep(mark.source.to),
            }),
          ]),
      ...mark.dests.map((jump) =>
        format("sequencer-step-jump-from", {
          jump: jumpLetter(jump.colour),
          step: padStep(jump.from),
        }),
      ),
      // the record indicator's count and last note (#472), said with the
      // name rather than announced as each note lands
      ...(recordingTarget
        ? [
            localized["sequencer-step-recording-target"],
            format("sequencer-step-recording-count", {
              count: fill.count,
              total: fill.total,
            }),
            ...(fill.last === null
              ? []
              : [
                  format("sequencer-step-recording-last", {
                    note: noteNumberToName(fill.last),
                  }),
                ]),
          ]
        : []),
    ]
    return parts.reduce(
      (name, part) => format("sequencer-step-part", { name, part }),
      lead,
    )
  }

  // the stored step sounding: in Flip's column order as much as the rows'
  const sounding = useMobxGetter(player, "step")
  const target = useMobxGetter(recorder, "target")
  const isRecording = useMobxGetter(recorder, "isRecording")
  const fill = useRecordFill()
  // Audition step is off while the sequence plays, paused or not, until it
  // is stopped: a click then picks the step to play next rather than
  // sounding it over the sequence
  const isPlaying = useMobxGetter(player, "isPlaying")
  // an auditioned step shows as the sequence's playing step does
  const auditioned = useAuditioned()
  const playing = isPlaying ? sounding : auditioned
  const [selected, setSelected] = useSelectedStep()
  const selectThrough = useSelectThrough()
  const selectGroup = useSelectGroup()
  const selection = useSelectionActions()
  const collapseSelection = useCollapseSelection()
  const group = useStepSelection(size)
  const grouped = useMemo(() => new Set(group), [group])
  const landing = useLanding(stepCount(size))
  const arrivals = useArrivals(stepCount(size))
  const edit = useEditShown(stepCount(size))
  const editToken = useGridEdit()
  const signatures = useMemo(
    () => marks.slice(0, stepCount(size)).map((mark) => mark.content),
    [marks, size],
  )
  useGridFeedback(scroller, signatures, editToken, landing.token)

  const onStepClick = (
    index: number,
    event: MouseEvent,
    auditionPad?: () => void,
  ) => {
    // a mode takes over the click: set a jump target
    if (mode === "dest" || mode === "normal") {
      editJump(selected, { [mode]: index })
      setMode(null)
      return
    }

    // with shift, the steps from the one selected to this one are selected
    // too, none of them sounding or queued
    if (event.shiftKey) {
      selectThrough(index)
      return
    }

    // otherwise a click selects the step, and sounds it when preview is on
    // and the sequence is stopped
    setSelected(index)
    if (preview && !player.isPlaying) {
      if (auditionPad) auditionPad()
      else player.previewStep(index)
    }
    // while playing, a step with something in it is queued to play next;
    // otherwise the click moves the record target
    if (!isRecording && player.isPlaying) {
      if (!isEmpty(sequencerStore.patch.steps[index])) {
        player.queueStep(index)
      }
      return
    }
    recorder.setTarget(index)
  }

  // the same function every render, so the swatches sit out the grid's own
  const stepClick = useRef(onStepClick)
  stepClick.current = onStepClick
  const onSwatchClick = useCallback(
    (index: number, event: MouseEvent) => stepClick.current(index, event),
    [],
  )

  /**
   * The grid is one Tab stop (a roving tabindex, WCAG 2.4.1 / 2.1.1): the
   * arrows select the step beside, above or below, Home and End the first
   * and last, and with Shift they extend the selection there instead, as a
   * shift-click does. Enter and Space click the step, as they always did.
   */
  const onStepKey = (index: number, event: KeyboardEvent<HTMLElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey) {
      return
    }
    // The same as the step menu's Delete. Only a step in the grid gets here,
    // so Delete in a text field or the envelope editor never reaches it.
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault()
      selection.remove()
      // the step focused may be gone; focus follows the grid's tab stop
      requestAnimationFrame(() =>
        grid.current
          ?.querySelector<HTMLElement>('[data-step-index][tabindex="0"]')
          ?.focus(),
      )
      return
    }
    const next =
      event.key === "ArrowRight"
        ? index + 1
        : event.key === "ArrowLeft"
          ? index - 1
          : event.key === "ArrowDown"
            ? index + columns
            : event.key === "ArrowUp"
              ? index - columns
              : event.key === "Home"
                ? 0
                : event.key === "End"
                  ? last
                  : null
    if (next === null) {
      return
    }
    event.preventDefault()
    const to = Math.max(0, Math.min(last, next))
    setRangeEnd(event.shiftKey ? to : null)
    if (event.shiftKey) {
      selectThrough(to)
    } else {
      setSelected(to)
    }
    const pad = grid.current?.querySelector<HTMLElement>(
      `[data-step-index="${to}"]`,
    )
    if (pad) pad.focus()
    else pendingFocus.current = to
  }

  // A step on another voice-leading page mounts after selection changes.
  const pendingFocus = useRef<number | null>(null)
  // A Shift selection keeps the editor on the anchor. The circular view
  // follows the keyboard endpoint so the next arrow can extend it again.
  const [rangeEnd, setRangeEnd] = useState<number | null>(null)
  useLayoutEffect(() => {
    const to = pendingFocus.current
    if (to === null) return
    const target = grid.current?.querySelector<HTMLElement>(
      `[data-step-index="${to}"]`,
    )
    if (target) {
      pendingFocus.current = null
      target.focus()
    }
  })

  // where a right-click opened the menu of the steps selected
  const [menu, setMenu] = useState<Point | null>(null)
  const [insertingChords, setInsertingChords] = useState(false)
  // A step held on a touch screen opens it there, as a right-click does;
  // iOS has no context menu for it. A finger can't drag a step out of the
  // browser as MIDI, so where the pointer is one the steps aren't
  // draggable, and a press held on one is never taken for a drag.
  const openMenu = (index: number, at: Point) => {
    // a step in the group has the menu act on all of it
    if (!grouped.has(index)) {
      setSelected(index)
    }
    setMenu(at)
  }
  const longPress = useLongPress(openMenu)
  const coarse = useMediaQuery("(pointer: coarse)", false)

  /**
   * A block dragged around steps, from the space between and around them.
   * The steps it touches are selected as it grows, the first of them shown
   * in the editor. A press there that goes nowhere takes the selection back
   * to its one step. A step itself can't start one: dragging a step out of
   * the browser exports it as MIDI.
   */
  const grid = useRef<HTMLDivElement>(null)
  const dragging = useRef<{ x: number; y: number; touched: string } | null>(
    null,
  )
  const [block, setBlock] = useState<{
    left: number
    top: number
    width: number
    height: number
  } | null>(null)

  const onFramePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (
      event.button !== 0 ||
      event.pointerType === "touch" ||
      (event.target !== event.currentTarget && event.target !== grid.current)
    ) {
      return
    }
    dragging.current = { x: event.clientX, y: event.clientY, touched: "" }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const onFramePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragging.current
    if (drag === null) {
      return
    }
    const left = Math.min(drag.x, event.clientX)
    const top = Math.min(drag.y, event.clientY)
    const right = Math.max(drag.x, event.clientX)
    const bottom = Math.max(drag.y, event.clientY)
    if (block === null && right - left < 4 && bottom - top < 4) {
      return
    }
    const frameBox = event.currentTarget.getBoundingClientRect()
    setBlock({
      left: left - frameBox.left,
      top: top - frameBox.top,
      width: right - left,
      height: bottom - top,
    })
    const touched = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>("[data-step-index]"),
    ).flatMap((element) => {
      const box = element.getBoundingClientRect()
      return box.right >= left &&
        box.left <= right &&
        box.bottom >= top &&
        box.top <= bottom
        ? [Number(element.dataset.stepIndex)]
        : []
    })
    // only when it reaches another step, so a drag over one never redraws
    const key = touched.join()
    if (touched.length > 0 && key !== drag.touched) {
      drag.touched = key
      selectGroup(touched)
    }
  }

  const onFramePointerUp = () => {
    // while playing, the step selected stays as it was rather than becoming
    // the one sounding, so Stop still goes back to it
    if (dragging.current !== null && block === null) {
      collapseSelection()
    }
    dragging.current = null
    setBlock(null)
  }

  /**
   * The column scrolls as one, the sequence row, or a phone's summary,
   * stuck to its top and the grid stuck under it. The grid's layer keeps
   * its full height in the layout while the grid inside it shrinks by as
   * much as the column has scrolled, so the editors below follow its bottom
   * edge up; once it is down to its smallest it goes up with them, under
   * the row, until it has gone. The scroll goes to a CSS variable rather
   * than to React, so scrolling never re-renders the steps, and on the
   * grid's frame rather than the column, so it restyles the grid alone.
   *
   * The voice lanes and the roll end the column, the roll taking the height
   * that is left. The grid starts no taller than leaves the editors, the
   * roll at its own height, in view; scrolled on once they are, the roll
   * grows rather than moving, its bottom staying at the window's, until the
   * lanes' header meets the row and the lanes and the roll fill the view
   * under it. The editors are never under the grid.
   */
  // The grid starts sized for the view under the row.
  const row = useRef<HTMLDivElement>(null)
  const rowHeight = useOuterHeight(row)
  const below = height - rowHeight
  // The grid breathes as much above and below its steps at every size; its
  // row gaps are in the total height too.
  const layerAtWidth = (gridWidth: number) => {
    const stepHeight = (gridWidth - (columns - 1) * GRID_GAP) / columns / PHI
    return (
      stepHeight * rows +
      (rows - 1) * GRID_GAP +
      GRID_BREATHING +
      GRID_BREATHING_BELOW
    )
  }
  const minStepWidth = stepEditor ? MIN_STEP_WIDTH : PHONE_MIN_STEP_WIDTH
  const minimumGridWidth = columns * minStepWidth + (columns - 1) * GRID_GAP
  const minimumFrameWidth = minimumGridWidth + (2 * minStepWidth) / PHI
  const swatchWidth = swatchesOpen ? 224 : 32
  // Keep the rail clear of the pads. On narrow screens only the expanded
  // pane overlays the grid.
  const swatchSpace = radar
    ? 0
    : stepEditor && width >= minimumFrameWidth + swatchWidth
      ? swatchWidth
      : 32
  const smallestLayer = layerAtWidth(minimumGridWidth)
  // the tallest a pad can be and its row still fit the column: the shared
  // height can be more than the pads have the width to fill
  const frameWidth = width - swatchSpace
  const padRoom = frameWidth - (columns - 1) * GRID_GAP
  const widestStepHeight = Math.max(
    minStepWidth / PHI,
    Math.min(
      padRoom / (columns + 2 / PHI),
      sequenceRow
        ? (padRoom - 2 * SCALE_ROOM) / columns
        : Number.POSITIVE_INFINITY,
    ) / PHI,
  )
  // the editors under the grid, and how tall they are with the roll at its
  // own height: zero until they have been measured
  const editors = useRef<HTMLDivElement>(null)
  const [editorsHeight, setEditorsHeight] = useState(0)
  const rem = rootFontSize()
  const sharedHeight = frameWidth >= SHARED_HEIGHT_WIDTH * rem
  const wheelLayer = WHEEL * rem + GRID_BREATHING + GRID_BREATHING_BELOW
  const fullLayer = Math.max(
    smallestLayer,
    sharedHeight ? wheelLayer : 0,
    Math.min(
      layerAtWidth(widestStepHeight * PHI * columns + (columns - 1) * GRID_GAP),
      below * START_SHARE,
      editorsHeight > 0 ? below - editorsHeight : Number.POSITIVE_INFINITY,
    ),
  )
  // the same while the view and the grid's start are, so the step editor
  // below sits out the grid drawing again
  const view = Math.max(0, below)
  const column = useMemo(
    () => ({
      scroller,
      view,
      editors,
      onEditorsHeight: setEditorsHeight,
      layer: fullLayer,
    }),
    [view, fullLayer],
  )
  // the grid stays put rather than stuck where it is taller than the column
  const stuck = !radar && !(height > 0 && smallestLayer > below)
  // How far the column scrolls before the grid is at its smallest; scrolled
  // further, it goes up with the editors.
  const givesWayAt = stuck
    ? fullLayer - smallestLayer
    : Number.POSITIVE_INFINITY
  // Once the action buttons are mostly under the grid, their icons drop
  // into the title bar instead.
  const frame = useRef<HTMLDivElement>(null)
  const actionRow = useRef<HTMLDivElement>(null)
  const actionHeight = useOuterHeight(actionRow)
  // On narrow screens the expanded drawer overlays the pads. Keep the
  // actions reachable underneath it instead of covering them as well.
  const overlay = swatchSpace < swatchWidth
  const railExtension = overlay ? 0 : actionHeight
  const [actionsAway, setActionsAway] = useState(false)
  // the actions over the step editor: the one element from
  // render to render, so the step editor still sits out the grid drawing
  // again
  const actionsLead = useMemo(
    () => (
      <div ref={actionRow} style={{ marginRight: "var(--swatch-space)" }}>
        <ActionButtons />
      </div>
    ),
    [],
  )
  // Where the grid is for the scroll: how much it has shrunk, and how far
  // it has gone up with the editors, no further than out of sight under
  // the row. The editors are never under it, so what focus scrolls to only
  // has to clear the row.
  // Placed once per frame (#335): every bound is read before the CSS
  // variables are written, so a scroll never forces a layout between a
  // write and a read; the grid's new bottom is worked out from the bounds
  // read, in gridScroll.ts, rather than read back stale or forced.
  const placed = useRef<GridPlacement>({
    scroll: 0,
    lift: 0,
    height: fullLayer,
  })
  const write = (next: GridPlacement) => {
    const prev = placed.current
    placed.current = next
    // a render with nothing moved leaves the style, and the layout, clean
    if (prev.scroll === next.scroll && prev.lift === next.lift) {
      return
    }
    frame.current?.style.setProperty("--grid-scroll", `${next.scroll}px`)
    frame.current?.style.setProperty("--grid-lift", `${next.lift}px`)
  }
  const placement = () =>
    gridPlacement(
      scroller.current?.scrollTop ?? 0,
      givesWayAt,
      smallestLayer,
      fullLayer,
      railExtension,
    )
  // Radar's frame scrolls with the action row at its natural height. Only
  // Grid shrinks over the actions and needs the compact buttons.
  const scrollFrame = useRef(0)
  useLayoutEffect(() => {
    if (radar) setActionsAway(false)
    return () => {
      cancelAnimationFrame(scrollFrame.current)
      scrollFrame.current = 0
    }
  }, [radar])
  // and again when the grid's sizes change with no scroll
  useLayoutEffect(() => {
    if (!radar) write(placement())
  })
  // the latest render's placement, for the frame that runs after it
  const latest = useRef(placement)
  latest.current = placement
  const onScroll = () => {
    if (scrollFrame.current !== 0) {
      return
    }
    scrollFrame.current = requestAnimationFrame(() => {
      scrollFrame.current = 0
      const next = latest.current()
      // reads, all before the write
      const actions = actionRow.current?.getBoundingClientRect()
      const grid = frame.current?.getBoundingClientRect()
      const bar = row.current?.getBoundingClientRect()
      const prev = placed.current
      write(next)
      if (actions !== undefined && grid !== undefined && bar !== undefined) {
        setActionsAway(
          actionsUnder(
            actions,
            gridBottomAfter(grid.bottom, prev, next),
            bar.bottom,
          ),
        )
      }
    })
  }

  const viewTabs = (
    <StepViewTabs
      panelId={panelId}
      value={stepView}
      onChange={(next) => {
        if (next === stepView) return
        setStepView(next)
        if (scroller.current) scroller.current.scrollTop = 0
      }}
    />
  )

  // whether a click on a step sounds it
  const audition = (
    <>
      <Localized name="sequencer-preview" />
      <Toggle
        label={localized["sequencer-preview"]}
        checked={preview}
        onChange={setPreview}
        disabled={isPlaying}
      />
    </>
  )

  // The step selected, drawn as in the grid and shrunk to the sequence row's
  // height, at the row's far right: a press sounds it, whether or not
  // Audition step is on, with the grid scrolled out of view. Not on a phone,
  // which has no row. While the sequence plays it waits.
  const shownStep = Math.min(selected, last)
  const pageStep =
    wheel && rangeEnd !== null && grouped.has(rangeEnd) ? rangeEnd : shownStep
  // < and > beside it select the step before or after, so the steps can be
  // gone through with the step editor hidden. They select only, as the
  // grid's arrow keys do: nothing sounds, and stopped, the record target
  // follows as a click on the step moves it.
  const stepTo = (to: number) => {
    setSelected(to)
    if (!player.isPlaying) {
      recorder.setTarget(to)
    }
  }
  const STEP_NAV =
    "flex w-6 flex-none items-center justify-center self-stretch border-0 bg-transparent p-0 text-fg-secondary hover:text-fg disabled:opacity-40"
  const chordLabel = localized["sequencer-chord-import-title"]
  const chordButton = (
    <IconButton
      aria-label={chordLabel}
      title={chordLabel}
      aria-haspopup="dialog"
      className={sequenceRow ? "ds-field-button self-start" : SUMMARY_ACTION}
      onClick={() => setInsertingChords(true)}
    >
      <svg
        aria-hidden="true"
        width={sequenceRow ? 16 : 18}
        height={sequenceRow ? 16 : 18}
        viewBox="0 0 24 24"
        fill="currentColor"
      >
        <path
          d="M2 6h9M2 10h9M2 14h9"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <path d="M15 4.2a1 1 0 0 1 .8-1l6-1.2a.7.7 0 0 1 .8.7V7a.8.8 0 0 1-.6.8l-5 1v9c0 2.4-1.6 4.2-4.1 4.2-2.1 0-3.6-1.3-3.6-3.1 0-2.1 1.8-3.8 4.2-3.8.5 0 1 .1 1.5.3z" />
      </svg>
    </IconButton>
  )

  const toolbarStep = (() => {
    const { source, dests, autoRest, state, hasNotes } = drawn(marks[shownStep])
    return (
      <div className="flex items-stretch gap-0.5" data-toolbar-step-nav>
        <button
          type="button"
          className={STEP_NAV}
          aria-label={localized["sequencer-previous-step"]}
          title={localized["sequencer-previous-step"]}
          disabled={shownStep <= 0}
          onClick={() => stepTo(shownStep - 1)}
        >
          <ChevronLeftIcon size={18} />
        </button>
        <JumpCuePad
          step={shownStep + 1}
          state={state}
          hasNotes={hasNotes}
          playing={!isPlaying && auditioned === shownStep}
          recordingTarget={isRecording && target === shownStep}
          playbackIndicator={<StepArc />}
          recordingIndicator={<RecordArc />}
          index={shownStep}
          mark={marks[shownStep]}
          jumpSource={source}
          jumpDestination={dests.length > 0 ? dests : undefined}
          autoRest={autoRest}
          aria-label={stepName(
            format("sequencer-preview-step", { step: padStep(shownStep) }),
            marks[shownStep],
            isRecording && target === shownStep,
            fill,
          )}
          title={format("sequencer-preview-step", { step: padStep(shownStep) })}
          // with no `selected`, a button that sounds the step, not one
          // pressed or not: always the step selected, it has no ring to
          // tell it from the rest
          data-toolbar-step
          disabled={isPlaying}
          // the row's controls are 1.7rem tall under their names
          style={{ width: "3.6rem", fontSize: "0.6rem" }}
          // as a click on the step in the grid does, the sequence stopped;
          // while any step sounds from a click, a press cuts it short
          onClick={() => {
            if (auditioned !== null) {
              player.stopPreview()
              return
            }
            player.previewStep(shownStep)
            recorder.setTarget(shownStep)
          }}
        />
        <button
          type="button"
          className={STEP_NAV}
          aria-label={localized["sequencer-next-step"]}
          title={localized["sequencer-next-step"]}
          disabled={shownStep >= last}
          onClick={() => stepTo(shownStep + 1)}
        >
          <ChevronRightIcon size={18} />
        </button>
      </div>
    )
  })()

  // The same interactive pad and step actions in every view.
  const renderStep = (index: number, content?: RadarContent) => {
    const { source, dests, autoRest, state, hasNotes } = drawn(marks[index])
    const active = playing === index
    const arrival = arrivals.get(index)
    const bounce =
      arrival !== undefined
        ? { className: "step-land", delay: arrival.delay }
        : edit !== null
          ? editBounce(edit, index, stepCount(size))
          : landing.className === null
            ? null
            : {
                className: landing.className,
                delay: index * landing.gap,
              }
    return (
      <JumpCuePad
        // The polar wheel keys its wrapper by surviving chord, even across edits.
        key={wheel ? undefined : index}
        index={index}
        mark={marks[index]}
        avatar={avatars && !radar ? (tiles[index] ?? undefined) : undefined}
        step={index + 1}
        state={state}
        hasNotes={hasNotes}
        selected={grouped.has(index)}
        playing={active}
        recordingTarget={isRecording && target === index}
        recordingIndicator={<RecordArc />}
        playbackIndicator={
          <StepArc frames={radar ? undefined : tiles[index]?.frames} />
        }
        fluid
        data-match={content?.match || undefined}
        aria-label={stepName(
          format("sequencer-step-number", {
            step: padStep(index),
          }),
          marks[index],
          isRecording && target === index,
          fill,
          content,
        )}
        // one Tab stop for the grid, on the step selected; the
        // arrows move between the rest
        tabIndex={index === pageStep ? 0 : -1}
        onKeyDown={(event) => onStepKey(index, event)}
        data-has-notes={hasNotes}
        data-state={state}
        data-jump-source={source}
        data-jump-dest={dests[0]}
        data-jump-dests={dests.length > 1 ? dests.join(",") : undefined}
        data-active={active}
        data-selected={grouped.has(index)}
        data-step-index={index}
        data-target={isRecording && target === index}
        jumpSource={source}
        jumpDestination={dests.length > 0 ? dests : undefined}
        autoRest={autoRest}
        // held without the page's own long-press menu
        className={cn("[-webkit-touch-callout:none]", bounce?.className)}
        style={
          {
            animationDelay: bounce === null ? undefined : `${bounce.delay}ms`,
          } as CSSProperties
        }
        onClick={(event) => onStepClick(index, event, content?.auditionPad)}
        // a shift-click would also select the text between
        onMouseDown={(event) => {
          if (event.shiftKey) {
            event.preventDefault()
          }
        }}
        onContextMenu={(event) => {
          event.preventDefault()
          openMenu(index, menuPoint(event))
        }}
        {...longPress(index)}
        draggable={!coarse}
        onPointerEnter={() => stepMidi.prepare(index)}
        onPointerDown={(event) => {
          stepMidi.prepare(index)
          longPress(index).onPointerDown(event)
        }}
        onFocus={() => stepMidi.prepare(index)}
        onDragStart={(event) => stepMidi.drag(index, event)}
      >
        {content && (
          <span className="radar-annotation" aria-hidden="true">
            {content.graphic && (
              <span className="radar-mini">{content.graphic}</span>
            )}
            <span
              className="radar-name"
              style={{ "--name-length": content.name.length } as CSSProperties}
            >
              {content.name}
            </span>
            {content.match && <span className="radar-match">=</span>}
          </span>
        )}
      </JumpCuePad>
    )
  }

  // golden-ratio pads, as many as a row holds, and the gaps between
  const gridSpan = `calc(var(--grid-step-height) * ${PHI * columns} + ${columns - 1} * ${GAP})`

  return (
    <Panel
      aria-label={localized["sequencer-grid"]}
      className={cn("min-w-0 overflow-hidden", className)}
    >
      {/* with the name pinned in the grid's pane, no bar to head it */}
      {sequenceRow && (
        <h2 className="sr-only">{localized["sequencer-grid"]}</h2>
      )}
      {/* three columns, the outer two equal, so the action icons sit in the
          middle of the bar */}
      {/* A bar, not a heading: only the patch's name is the panel's heading,
          so the Audition step switch beside it keeps its own name (1.3.1). */}
      {!sequenceRow && (
        <PanelHeader
          as="div"
          className="grid grid-cols-[1fr_auto_1fr] items-center gap-strip overflow-hidden"
        >
          <h2 className="m-0 min-w-0" style={{ font: "inherit" }}>
            <PatchName />
          </h2>
          {/* on a phone the buttons are never far, nothing under them to
              scroll the grid over them, and the bar has no room to spare */}
          {stepEditor && <ActionIcons shown={actionsAway} />}
          <span className="col-start-3 flex items-center justify-end gap-group text-small font-normal text-fg-secondary">
            {audition}
          </span>
        </PanelHeader>
      )}
      <div
        ref={scroller}
        data-grid-scroller
        className="min-h-0 min-w-0 flex-1 overflow-y-auto"
        style={
          {
            // for the gutters inside to give up the scrollbar's width
            "--scrollbar-gutter": `${gutter}px`,
            "--swatch-space": `${swatchSpace}px`,
            // what focus scrolls to lands below the row, not under it
            scrollPaddingTop: rowHeight,
          } as CSSProperties
        }
        onScroll={radar ? undefined : onScroll}
      >
        {/* stuck to the column's top, over the grid as it goes up; in place
            of an edge line, it casts a faint shadow on what scrolls under
            it, from a pseudo-element that lets clicks through to it */}
        <div
          ref={row}
          data-sticky-row
          className="sticky top-0 z-20 bg-background after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-1.5 after:bg-[linear-gradient(to_bottom,rgb(0_0_0/0.3),transparent)] after:content-['']"
        >
          {sequenceRow ? (
            <SequenceRow chordButton={chordButton} end={toolbarStep} />
          ) : (
            <SequenceSummary end={chordButton} />
          )}
        </div>
        {/* Use the space above the pads for the first line. Longer labels
            wrap in normal flow without widening the phone's grid. */}
        {!sequenceRow && (
          <div
            className="step-view-mobile relative z-[11] box-border flex items-center px-strip pt-strip pb-section"
            style={{
              marginRight: "var(--swatch-space)",
              minHeight: BREATHING,
              marginBottom: `calc(-1 * ${BREATHING})`,
            }}
          >
            {viewTabs}
          </div>
        )}
        {/* the grid's layer: its full height in the layout, see-through and
            unclickable below the grid, so the editors show and work there */}
        <div
          className={cn(
            "pointer-events-none z-10",
            stuck ? "sticky" : "relative",
          )}
          // stuck under the row
          style={{
            height: radar && !sharedHeight ? undefined : fullLayer,
            // Long translations and stacked wheel details grow the page above the actions.
            minHeight: wheel ? "max-content" : undefined,
            top: stuck ? rowHeight : 0,
          }}
        >
          <div
            ref={frame}
            data-grid-frame
            data-shared-height={sharedHeight && !wheel}
            // without Preflight, padding would add to the height it is given
            // it runs on into the actions and the step editor under it, and
            // draws no edge line even once they have gone under it: the
            // sticky row's shadow marks where they pass under
            className="pointer-events-auto relative box-border flex select-none items-center justify-center bg-background"
            style={
              {
                marginRight: "var(--swatch-space)",
                paddingTop: BREATHING,
                ...(radar
                  ? sharedHeight &&
                    !wheel && {
                      height: fullLayer,
                      paddingBottom: BREATHING_BELOW,
                      "--view-body": `${fullLayer - GRID_BREATHING - GRID_BREATHING_BELOW}px`,
                    }
                  : {
                      minWidth: minimumFrameWidth,
                      "--grid-scroll": "0px",
                      "--grid-lift": "0px",
                      // pushed up by the lanes, out of their way
                      top: "calc(-1 * var(--grid-lift))",
                      "--grid-height": `max(${smallestLayer}px, ${fullLayer}px - var(--grid-scroll))`,
                      "--grid-step-height": `min(${widestStepHeight}px, (var(--grid-height) - ${rows - 1} * ${GAP} - ${BREATHING} - ${BREATHING_BELOW}) / ${rows})`,
                      height: "var(--grid-height)",
                      paddingBottom: BREATHING_BELOW,
                      paddingInline: "var(--grid-step-height)",
                    }),
              } as CSSProperties
            }
            onPointerDown={onFramePointerDown}
            onPointerMove={onFramePointerMove}
            onPointerUp={onFramePointerUp}
            onPointerCancel={onFramePointerUp}
          >
            {/* With no title bar over the column, the patch's name at the
                pane's top left and Audition step at its right, a panel step
                in from its sides, in its breathing over the steps; the
                action icons, once the buttons are under the grid, in the
                middle. Before the pads in the DOM, as it is drawn above
                them, so Tab reaches the name first (2.4.3); placed
                absolutely it takes no part in the frame's layout, and
                z-[1] keeps it painted over the pads as it was when it came
                after them. */}
            {sequenceRow && (
              <div
                className="step-view-heading pointer-events-none absolute inset-x-0 top-0 z-[1] box-border grid grid-cols-[1fr_auto_1fr] items-center px-panel"
                style={{ height: HEADER }}
              >
                <span className="flex min-w-0 pe-strip">
                  {/* the name's own inset is the chip's, and while it is
                      edited the chip takes all the room there is */}
                  <span
                    className={cn(
                      CHIP,
                      "min-w-0 px-label has-[input]:w-full [&>button]:mx-0",
                    )}
                    data-grid-chip
                  >
                    <PatchName />
                  </span>
                </span>
                <div
                  className="col-start-2 row-start-1 min-w-0"
                  hidden={actionsAway}
                >
                  {viewTabs}
                </div>
                <span
                  className={cn(
                    CHIP,
                    "col-start-2 row-start-1 justify-self-center px-strip transition-opacity duration-200",
                    !actionsAway && "pointer-events-none opacity-0",
                  )}
                >
                  <ActionIcons shown={actionsAway} />
                </span>
                <span className="col-start-3 row-start-1 flex min-w-0 justify-end">
                  <span
                    className={cn(
                      CHIP,
                      "gap-group px-strip text-small text-fg-secondary",
                    )}
                    data-grid-chip
                  >
                    {audition}
                  </span>
                </span>
              </div>
            )}
            {radar ? (
              <RadarView
                key={stepView}
                marks={marks}
                selected={shownStep}
                pageStep={pageStep}
                playing={playing}
                busy={isPlaying || isRecording}
                lens={stepView}
                panelId={panelId}
                fifths={fifths}
                onFifths={setFifths}
                onSelect={stepTo}
                grid={grid}
                renderStep={renderStep}
              />
            ) : (
              <>
                {/* Keep each pad at the golden ratio as the frame shrinks. Incomplete rows
                remain centered in the grid. */}
                <div
                  ref={grid}
                  role="tabpanel"
                  id={panelId}
                  aria-labelledby={`${panelId}-grid`}
                  className="relative grid content-center"
                  // the steps read left to right, like the patterns and the
                  // envelopes, whichever way the text runs
                  dir="ltr"
                  style={{
                    width: gridSpan,
                    height: `calc(var(--grid-step-height) * ${rows} + ${rows - 1} * ${GAP})`,
                    gap: GAP,
                    gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
                    gridTemplateRows: `repeat(${rows}, auto)`,
                  }}
                >
                  {Array.from({ length: stepCount(size) }, (_, index) =>
                    renderStep(index),
                  )}
                  {/* The grid's last step as it was before an insert pushed it
                  off the end: over its cell, it slides out past the grid's
                  edge, one cell on from the last column, then falls away.
                  Placed absolutely, it takes the cell without moving the
                  steps. */}
                  {edit?.pushedOff !== undefined && (
                    <StepPad
                      key={edit.id}
                      step={last + 1}
                      state={edit.pushedOff}
                      fluid
                      aria-hidden
                      tabIndex={-1}
                      data-falling-step
                      className="step-fall pointer-events-none absolute inset-0 z-10"
                      style={
                        {
                          gridRow: Math.floor(last / columns) + 1,
                          gridColumn: (last % columns) + 1,
                          "--fall-slide": `calc(${columns - (last % columns)} * (100% + ${GAP}))`,
                          animationDelay: `${waveDelay(edit, last, last + 1)}ms`,
                        } as CSSProperties
                      }
                    />
                  )}
                </div>
                {/* the notes the sequence uses, under its name, its top level
                with the grid's; in from the side as far as the name's text
                (the chip's inset, then the name button's padding and
                border), or less where the room left of the grid is
                narrower */}
                {sequenceRow && (
                  <div
                    className="@container pointer-events-auto absolute"
                    style={{
                      top: BREATHING,
                      left: `max(0px, min(var(--midiseq-space-panel) + var(--midiseq-space-label) + 0.3rem + 1px, (100% - ${gridSpan}) / 2 - ${OCTAVE_KEYS_WIDTH + GRID_GAP + SCALE_TAGS_WIDTH}px - ${GAP}))`,
                      // the tags beside the keys end a gap short of the grid
                      right: `calc((100% + ${gridSpan}) / 2 + ${GAP})`,
                    }}
                  >
                    <SequenceScale />
                    <div className="mt-group flex flex-col items-start gap-strip @container">
                      <Tooltip content={localized["sequencer-step-avatars"]}>
                        <LabeledToggle
                          checked={avatars}
                          onChange={setAvatars}
                          label={localized["sequencer-step-avatars"]}
                        >
                          <StepAvatarIcon />
                        </LabeledToggle>
                      </Tooltip>
                      <Tooltip content={localized["sequencer-avatar-animate"]}>
                        <LabeledToggle
                          className="text-small"
                          checked={animate}
                          disabled={!avatars}
                          onChange={setAnimation}
                          label={localized["sequencer-avatar-animate"]}
                        >
                          <span className="@[6rem]:hidden">
                            <MusicNoteIcon size={16} />
                          </span>
                          <span className="hidden @[6rem]:inline">
                            {localized["sequencer-avatar-animate"]}
                          </span>
                        </LabeledToggle>
                      </Tooltip>
                    </div>
                  </div>
                )}
              </>
            )}
            {!radar && (
              <TileSwatches
                open={swatchesOpen}
                width={swatchWidth}
                overlay={overlay}
                extension={railExtension}
                onOpen={setSwatchesOpen}
                tiles={tiles}
                selected={grouped}
                playing={playing}
                onSelect={onSwatchClick}
              />
            )}
            {block !== null && (
              <div
                aria-hidden
                data-step-block
                className="pointer-events-none absolute z-20 rounded-sm border border-theme bg-theme/15"
                style={block}
              />
            )}
          </div>
        </div>
        {/* no taller than it is, the roll's room to grow at its end
            included, so the scroll ends with the step editor under the grid
            at its smallest and the lanes and the roll filling the view */}
        <div ref={editors} data-column-editors>
          {stepEditor ? (
            // the actions under the grid, the step editor's with them
            <StepEditor column={column} lead={actionsLead} />
          ) : (
            // a phone's actions end at a line
            <div
              ref={actionRow}
              className="border-b border-divider"
              style={{ marginRight: "var(--swatch-space)" }}
            >
              <ActionButtons />
            </div>
          )}
        </div>
      </div>
      {menu !== null && (
        <StepMenu
          at={menu}
          onClose={() => setMenu(null)}
          onInsertChords={() => setInsertingChords(true)}
        />
      )}
      <InsertChordsDialog
        open={insertingChords}
        onClose={() => setInsertingChords(false)}
      />
    </Panel>
  )
}
