import { gridRows, gridWidth, stepCount } from "@midiseq/core"
import {
  CSSProperties,
  FC,
  RefObject,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import { usePatchEditor } from "../../actions/patch"
import { useMobxGetter, useMobxSelector } from "../../hooks/useMobxSelector"
import {
  GridEdit,
  useGridEdit,
  useGridLanding,
  useGridMode,
  usePreviewOnClick,
  useSelectedStep,
} from "../../hooks/useSequencerView"
import { useStepMidiDrag } from "../../hooks/useStepMidiDrag"
import { useStores } from "../../hooks/useStores"
import {
  Localized,
  useFormat,
  useLocalization,
} from "../../localize/useLocalization"
import { StepEditor } from "../StepEditor/StepEditor"
import { cn } from "../ui/cn"
import { menuPoint, Point } from "../ui/Menu"
import { Panel, PanelHeader, useScrollbarGutter } from "../ui/Panel"
import { RestIcon } from "../ui/RestIcon"
import { Toggle } from "../ui/Toggle"
import { ActionButtons, ActionIcons } from "./ActionButtons"
import { fitGrid, PLAYING_SCALE, playingReach } from "./gridFit"
import { PatchName } from "./PatchName"
import { StepArc } from "./StepArc"
import { StepMenu } from "./StepMenu"

const STEP_FACE =
  "rounded-full border-2 font-mono text-[clamp(0.6rem,1.1vmin,0.85rem)]"
const STEP = `relative aspect-square min-w-[1.25rem] ${STEP_FACE}`

// a step's fill and number, by its state, where it has notes
const FULL_FILL = {
  normal: "bg-step text-fg",
  rest: "bg-step-rest text-fg",
  skip: "bg-step-skip text-fg-tertiary",
} as const

/* A jump shows as a pair sharing a colour: the source is marked at the
   north-east, its destination at the south-west, each just outside the
   circle so it never crowds the number however small the step gets. The
   mark's centre sits on the diagonal, the circle's radius (half the padding
   box plus the 2px border) and a gap away from the middle. */
const SOURCE_MARK =
  "after:absolute after:top-[calc(50%_-_(50%_+_2px_+_0.22rem)_*_0.7071_-_0.16rem)] after:left-[calc(50%_+_(50%_+_2px_+_0.22rem)_*_0.7071_-_0.16rem)] after:h-[0.32rem] after:w-[0.32rem] after:rounded-full after:bg-[var(--jump-source-color)] after:content-['']"

const DEST_MARK =
  "before:absolute before:top-[calc(50%_+_(50%_+_2px_+_0.22rem)_*_0.7071_-_0.16rem)] before:left-[calc(50%_-_(50%_+_2px_+_0.22rem)_*_0.7071_-_0.16rem)] before:h-[0.32rem] before:w-[0.32rem] before:rounded-full before:bg-[var(--jump-dest-color)] before:content-['']"

const JUMP_COLOURS = 8

// A landing wave is over in 0.6s: each step's bounce takes 360ms, and the
// steps start one after another across the 240ms left, so on a big grid
// they overlap closely and on a small one less so. styles.css holds the
// bounce's own length.
const LAND_MS = 360
const LAND_TOTAL_MS = 600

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
const FALL_MS = 560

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
 * springs back empty; a pasted or an inserted one bounces in as an import's
 * steps do. The steps an insert or a delete moved nudge in from the side
 * they came from, in a wave from the edit to the grid's end. As with an
 * import, each edit takes the other of two classes, so one that follows
 * another mid-move starts it over.
 */
const editBounce = (edit: GridEdit, index: number, count: number) => {
  const again = edit.id % 2 === 0 ? "" : "-again"
  if (edit.kind === "clear" || edit.kind === "paste") {
    return index === edit.step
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
      : index === edit.step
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

/**
 * The step a click is auditioning, from when it starts sounding until it is
 * over or cut short; null the rest of the time, and while the sequence
 * plays, which shows its own step. When it ends goes by the clock rather
 * than anything observable, so it is watched each frame while it sounds.
 */
const useAuditioned = (): number | null => {
  const { player } = useStores()
  const preview = useMobxGetter(player, "preview")
  const isPlaying = useMobxGetter(player, "isPlaying")
  const [sounding, setSounding] = useState(false)
  useEffect(() => {
    if (preview === null || isPlaying) {
      setSounding(false)
      return
    }
    let frame = 0
    const check = () => {
      setSounding(player.playhead(preview.step) !== null)
      if (player.sounding()) {
        frame = requestAnimationFrame(check)
      }
    }
    check()
    return () => cancelAnimationFrame(frame)
  }, [player, preview, isPlaying])
  return sounding && preview !== null && !isPlaying ? preview.step : null
}

// The smallest the grid shrinks to as the column scrolls: eight steps of
// about 30px, comfortably big enough to hit and read.
const MIN_GRID = 288
// room above and below the grid
const GRID_PAD = 12
// the share of the column's height the grid starts at, so the editors below
// it are in view from the first
const START_SHARE = 0.6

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

// `className` sizes the panel where it sits in a tab rather than a column.
export const SequenceGrid: FC<{ className?: string }> = ({ className }) => {
  const { sequencerStore, player, recorder } = useStores()
  const localized = useLocalization()
  const format = useFormat()
  const { editJump } = usePatchEditor()
  const [mode, setMode] = useGridMode()
  const [preview, setPreview] = usePreviewOnClick()
  // a step dragged out of the browser lands as its MIDI file
  const stepMidi = useStepMidiDrag()

  const size = useMobxSelector(
    () => sequencerStore.patch.size,
    [sequencerStore],
  )
  const columns = gridWidth(size)
  const rows = gridRows(size)
  const last = stepCount(size) - 1
  /**
   * What each cell draws, as a compact signature so the grid only re-renders
   * when it changes. A jump's colour comes from the step it leaves, so adding
   * another seldom recolours the rest, and its source and destination both
   * carry it. Where an earlier step's jump already has that colour, as steps
   * 1 and 9 would, it takes the next one free, so no two share one until
   * there are more jumps than colours. A step targeted by several jumps shows
   * the first one's colour.
   */
  const marks = useMobxSelector(() => {
    const { steps, size } = sequencerStore.patch
    const source: (number | null)[] = steps.map(() => null)
    const dest: (number | null)[] = steps.map(() => null)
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
      dest[step.jump.dest] ??= colour
    })
    return steps
      .map(
        (step, index) =>
          `${step.notes.length > 0 ? "n" : "-"}${step.state[0]}${
            source[index] ?? "-"
          }${dest[index] ?? "-"}`,
      )
      .join(",")
  }, [sequencerStore]).split(",")

  // which of the palette's colours the mark stands for, if any
  const jumpColour = (mark: string) => (mark === "-" ? undefined : Number(mark))

  const position = useMobxGetter(player, "position")
  const target = useMobxGetter(recorder, "target")
  const isRecording = useMobxGetter(recorder, "isRecording")
  // Audition step is off while the sequence plays, paused or not, until it
  // is stopped: a click then picks the step to play next rather than
  // sounding it over the sequence
  const isPlaying = useMobxGetter(player, "isPlaying")
  // an auditioned step shows as the sequence's playing step does
  const auditioned = useAuditioned()
  const playing = isPlaying ? position : auditioned
  const [selected, setSelected] = useSelectedStep()
  const landing = useLanding(stepCount(size))
  const arrivals = useArrivals(stepCount(size))
  const edit = useEditShown(stepCount(size))

  const onStepClick = (index: number) => {
    // a mode takes over the click: set a jump target
    if (mode === "dest" || mode === "normal") {
      editJump(selected, { [mode]: index })
      setMode(null)
      return
    }

    // otherwise a click selects the step, and sounds it when preview is on
    // and the sequence is stopped
    setSelected(index)
    if (preview && !player.isPlaying) {
      player.previewStep(index)
    }
    // while playing, it also queues the step; otherwise it moves the record
    // target
    if (!isRecording && player.isPlaying) {
      player.queueStep(index)
      return
    }
    recorder.setTarget(index)
  }

  // the step whose menu a right-click opened, and where
  const [menu, setMenu] = useState<{ index: number; at: Point } | null>(null)

  /**
   * The column scrolls as one, with the grid stuck to its top. The grid's
   * layer keeps its full height in the layout while the grid inside it
   * shrinks by as much as the column has scrolled, so the editors below
   * follow its bottom edge up; once it is down to its smallest they carry on
   * underneath it. The scroll goes to a CSS variable rather than to React,
   * so scrolling never re-renders the steps, and on the grid's frame rather
   * than the column, so it restyles the grid alone.
   *
   * The envelope editor ends the column. Scrolled on once it is all in view,
   * it grows rather than moving, its bottom staying at the window's, until
   * the step editor is under the grid and it fills the view below.
   */
  const scroller = useRef<HTMLDivElement>(null)
  const { width, height } = useSize(scroller)
  const gutter = useScrollbarGutter(scroller)
  const fullGrid = Math.max(
    MIN_GRID,
    fitGrid(
      Math.min(width + gutter - 32, height * START_SHARE - 2 * GRID_PAD),
      columns,
    ),
  )
  // The playing step grows past its cell, so the grid keeps that much
  // clear on every side, as it is at its largest: as it shrinks the step
  // does too, and the room is still enough.
  const reach = playingReach(fullGrid, columns)
  const fullLayer = fullGrid + 2 * (GRID_PAD + reach)
  const smallestLayer = MIN_GRID + 2 * (GRID_PAD + reach)
  // the same while the view is, so the step editor below sits out the grid
  // drawing again
  const view = Math.max(0, height - smallestLayer)
  const column = useMemo(() => ({ scroller, view }), [view])
  // Once the action buttons are mostly under the grid, their icons drop
  // into the title bar instead.
  const frame = useRef<HTMLDivElement>(null)
  const actionRow = useRef<HTMLDivElement>(null)
  const [actionsAway, setActionsAway] = useState(false)
  const onScroll = () => {
    frame.current?.style.setProperty(
      "--grid-scroll",
      `${scroller.current?.scrollTop ?? 0}px`,
    )
    const row = actionRow.current?.getBoundingClientRect()
    const grid = frame.current?.getBoundingClientRect()
    if (row !== undefined && grid !== undefined) {
      setActionsAway(row.top + row.height / 2 < grid.bottom)
    }
  }

  return (
    <Panel
      aria-label={localized["sequencer-grid"]}
      className={cn("overflow-hidden", className)}
    >
      {/* three columns, the outer two equal, so the action icons sit in the
          middle of the bar */}
      <PanelHeader className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 overflow-hidden">
        <span className="min-w-0">
          <PatchName />
        </span>
        <ActionIcons shown={actionsAway} />
        <span className="flex items-center justify-end gap-[0.4rem] text-small font-normal text-fg-secondary">
          <Localized name="sequencer-preview" />
          <Toggle
            label={localized["sequencer-preview"]}
            checked={preview}
            onChange={setPreview}
            disabled={isPlaying}
          />
        </span>
      </PanelHeader>
      <div
        ref={scroller}
        data-grid-scroller
        className="min-h-0 flex-1 overflow-y-auto"
        style={
          {
            // what focus scrolls to lands below the grid, not under it
            scrollPaddingTop: smallestLayer,
            // for the gutters inside to give up the scrollbar's width
            "--scrollbar-gutter": `${gutter}px`,
          } as CSSProperties
        }
        onScroll={onScroll}
      >
        {/* the grid's layer: its full height in the layout, see-through and
            unclickable below the grid, so the editors show and work there */}
        <div
          className="pointer-events-none sticky top-0 z-10"
          style={{ height: fullLayer }}
        >
          <div
            ref={frame}
            data-grid-frame
            // without Preflight, padding would add to the height it is given
            className="pointer-events-auto box-border flex items-center justify-center bg-background shadow-[0_1px_0_var(--midiseq-divider)]"
            style={
              {
                "--grid-scroll": "0px",
                "--step-playing-scale": PLAYING_SCALE,
                height: `max(${smallestLayer}px, ${fullLayer}px - var(--grid-scroll))`,
                paddingBlock: GRID_PAD + reach,
                // the panel's gutters, as `GUTTER_RIGHT` has them, and the
                // playing step's reach
                paddingLeft: `calc(1rem + ${reach}px)`,
                paddingRight: `calc(1rem - var(--scrollbar-gutter, 0px) + ${reach}px)`,
              } as CSSProperties
            }
          >
            {/* A square as tall as the frame allows, so the cells stay round
                however far the grid has shrunk. A grid a row short of
                square sits in its middle. */}
            <div
              className="relative grid aspect-square h-full max-w-full content-center gap-[0.4rem]"
              style={{
                gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
                gridTemplateRows: `repeat(${rows}, auto)`,
              }}
            >
              {Array.from({ length: stepCount(size) }, (_, index) => {
                const mark = marks[index]
                const source = jumpColour(mark[2])
                const dest = jumpColour(mark[3])
                const state =
                  mark[1] === "r" ? "rest" : mark[1] === "s" ? "skip" : "normal"
                const hasNotes = mark[0] === "n"
                const active = playing === index
                // an empty step is only its ring, a step with notes filled in
                const hollow = state === "normal" && !hasNotes && !active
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
                  <button
                    // biome-ignore lint/suspicious/noArrayIndexKey: a step's index is its identity in the grid
                    key={index}
                    type="button"
                    aria-label={format("sequencer-step-number", {
                      step: index + 1,
                    })}
                    data-has-notes={hasNotes}
                    data-state={state}
                    data-jump-source={source}
                    data-jump-dest={dest}
                    data-active={active}
                    data-selected={selected === index}
                    data-target={isRecording && target === index}
                    className={cn(
                      STEP,
                      state === "skip"
                        ? "bg-step-skip text-fg-tertiary"
                        : cn(
                            state === "rest"
                              ? "bg-step-rest"
                              : active
                                ? "bg-theme"
                                : hasNotes
                                  ? "bg-step"
                                  : "bg-transparent",
                            active
                              ? "text-on-surface"
                              : hasNotes
                                ? "text-fg"
                                : "text-fg-secondary",
                          ),
                      selected === index &&
                        (active ? "font-bold" : "font-bold text-theme"),
                      isRecording && target === index
                        ? "border-record"
                        : selected === index
                          ? "border-fg-secondary"
                          : hollow
                            ? "border-step"
                            : "border-transparent",
                      source !== undefined && SOURCE_MARK,
                      dest !== undefined && DEST_MARK,
                      bounce?.className,
                      active && "step-playing",
                    )}
                    style={
                      {
                        "--jump-source-color":
                          source === undefined
                            ? undefined
                            : `var(--midiseq-jump-${source})`,
                        "--jump-dest-color":
                          dest === undefined
                            ? undefined
                            : `var(--midiseq-jump-${dest})`,
                        animationDelay:
                          bounce === null ? undefined : `${bounce.delay}ms`,
                      } as CSSProperties
                    }
                    onClick={() => onStepClick(index)}
                    onContextMenu={(event) => {
                      event.preventDefault()
                      setSelected(index)
                      setMenu({ index, at: menuPoint(event) })
                    }}
                    draggable
                    onPointerEnter={() => stepMidi.prepare(index)}
                    onPointerDown={() => stepMidi.prepare(index)}
                    onFocus={() => stepMidi.prepare(index)}
                    onDragStart={(event) => stepMidi.drag(index, event)}
                  >
                    {state === "rest" ? (
                      <RestIcon aria-hidden="true" className="mx-auto" />
                    ) : (
                      index + 1
                    )}
                    {active && <StepArc />}
                  </button>
                )
              })}
              {/* The grid's last step as it was before an insert pushed it
                  off the end: over its cell, it slides out past the grid's
                  edge, one cell on from the last column, then falls away.
                  Placed absolutely, it takes the cell without moving the
                  steps. */}
              {edit?.pushedOff !== undefined && (
                <div
                  key={edit.id}
                  aria-hidden
                  data-falling-step
                  className={cn(
                    STEP_FACE,
                    FULL_FILL[edit.pushedOff],
                    "step-fall pointer-events-none absolute inset-0 z-10 flex items-center justify-center border-transparent",
                  )}
                  style={
                    {
                      gridRow: Math.floor(last / columns) + 1,
                      gridColumn: (last % columns) + 1,
                      "--fall-slide": `calc(${columns - (last % columns)} * (100% + 0.4rem))`,
                      animationDelay: `${waveDelay(edit, last, last + 1)}ms`,
                    } as CSSProperties
                  }
                >
                  {last + 1}
                </div>
              )}
            </div>
          </div>
        </div>
        {/* no taller than it is, the envelope editor's room to grow at its
            end included, so the scroll ends with the step editor under the
            grid at its smallest and the envelope editor filling the view */}
        <div>
          <div ref={actionRow}>
            <ActionButtons />
          </div>
          <StepEditor column={column} />
        </div>
      </div>
      {menu !== null && (
        <StepMenu
          index={menu.index}
          at={menu.at}
          onClose={() => setMenu(null)}
        />
      )}
    </Panel>
  )
}
