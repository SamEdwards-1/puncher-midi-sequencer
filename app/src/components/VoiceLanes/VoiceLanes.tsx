import {
  Accent,
  applyRhythmPreset,
  dotsPerStep,
  modulatedVoice,
  NoteCollision,
  noteNumberToName,
  PatchJSON,
  PatternStepJSON,
  patchMeter,
  patchPaceLength,
  playedVelocity,
  shownAccent,
  stepPace,
  VoiceDot,
  VoiceIndex,
  withPreset,
  withPresetOnDots,
} from "@midiseq/core"
import { comparer } from "mobx"
import {
  FC,
  memo,
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  ReactNode,
  PointerEvent as ReactPointerEvent,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react"
import { usePatternFileActions } from "../../actions/file"
import { usePatchEditor } from "../../actions/patch"
import {
  dotState,
  PatternDot,
  PatternDotPlayhead,
} from "../../design-system/PatternDot"
import { useAccentAmount } from "../../hooks/useAccentAmount"
import { useMobxGetter, useMobxSelector } from "../../hooks/useMobxSelector"
import { usePatchSelector } from "../../hooks/usePatch"
import {
  useDotSelection,
  useFlashedDot,
  useHoveredDot,
  usePhoneOpenVoice,
  usePointedNoteDot,
  usePresetPreview,
  useSelectedDot,
  useSelectedLane,
  useSelectedStep,
  useSelectedVoice,
  useSetSelectedDot,
} from "../../hooks/useSequencerView"
import { useStepPreview } from "../../hooks/useStepPreview"
import { useStores } from "../../hooks/useStores"
import {
  Format,
  Localized,
  useFormat,
  useLocalization,
} from "../../localize/useLocalization"
import { usePlatformUI, useVoiceLabel } from "../../platform/PlatformUI"
import { conditionLabel } from "../Modulation/labels"
import { Sheet } from "../Sheet/Sheet"
import { positionLabel } from "../StepEditor/rulerView"
import { IconButton } from "../ui/Button"
import { cn } from "../ui/cn"
import { focusAfter } from "../ui/focusAfter"
import { ArrowCollapseDownIcon, ArrowExpandUpIcon } from "../ui/mdi"
import { paceLabel } from "../ui/PaceIcon"
import { conditionPasses, passesText } from "../ui/PassDots"
import { DotOptions } from "./DotOptions"
import { SelectionMarks, useDotSelecting } from "./dotSelection"
import { LaneMotion } from "./laneMotion"
import { useLongPress } from "./longPress"
import {
  BIG_TARGET,
  PHONE_ROW,
  PhoneOpenVoice,
  PhonePipRow,
  PIP_TARGET,
} from "./PhoneLanes"
import { PresetsSheet } from "./PresetsSheet"
import { bands, cyclesPerStep } from "./reach"
import { TimelineSlotBox, TimelineView } from "./TimelineRow"
import { TimelineSlot, voiceTimeline } from "./timeline"
import { COLUMNS, LANE_COLUMNS, LANES_WIDTH, VoiceLane } from "./VoiceLane"
import { VoiceOptions } from "./VoiceOptions"

// A tick under the finger, where the device has one, as a dot is switched.
const tick = () => {
  if (typeof navigator !== "undefined" && "vibrate" in navigator) {
    navigator.vibrate(8)
  }
}

const VOICES: VoiceIndex[] = [0, 1, 2, 3]

// Whether a time in the step falls in a dot's slot against the roll: from
// its start, a hair early counting, as the playhead reaches a dot just after
// it, up to the next's.
const inSlot = (
  { start, end }: Pick<TimelineSlot, "start" | "end">,
  time: number,
) => time >= start - 1e-3 && time < end - 1e-3

// Escape there is something else's: a menu, a dialog or a list open
// anywhere, which it closes first, wherever the focus is — a gear's or a
// lane tab's leaves it on the button that opened it — or a field being typed
// in giving up what was typed.
const busy = (target: EventTarget | null) =>
  document.querySelector("[role='menu'], [role='dialog'], [role='listbox']") !==
    null ||
  (target instanceof HTMLInputElement && target.type !== "checkbox") ||
  target instanceof HTMLTextAreaElement

// Names what a dot collides with, for its tooltip: the key, and the other
// voices sounding it.
const describeCollision = (
  collision: NoteCollision,
  voice: VoiceIndex,
  format: Format,
): string => {
  const others = [
    ...new Set(
      collision.dots.map((dot) => dot.voice).filter((other) => other !== voice),
    ),
  ].map((other) => other + 1)
  return format("sequencer-dot-collision", {
    note: noteNumberToName(collision.note),
    count: others.length,
    voices: others.join(", "),
  })
}

// Spells the options out on hover, since the marks are necessarily terse.
const describe = (
  dot: PatternStepJSON,
  accent: Accent,
  velocity: number,
  localized: Record<string, string>,
): string => {
  const parts = [
    dot.articulation === "none"
      ? null
      : localized[`sequencer-dot-articulation-${dot.articulation}`],
    accent === "none" ? null : `${localized["sequencer-dot-accent"]} ${accent}`,
    // a velocity of its own is invisible on the dot unless it is an accent's
    dot.velocityOffset === 0
      ? null
      : `${localized["sequencer-voice-velocity"]} ${velocity}`,
    dot.ratchet > 1
      ? `${localized["sequencer-dot-ratchet"]} ${dot.ratchet}x`
      : null,
    dot.probability < 100 ? `${dot.probability}%` : null,
    dot.condition === "always"
      ? null
      : conditionLabel(dot.condition, localized),
  ].filter((part) => part !== null)
  // a cycle drawn under the rest, as the condition menu draws it
  const passes = conditionPasses(dot.condition)
  return passes === null || dot.condition === "always"
    ? parts.join(" · ")
    : `${parts.join(" · ")}\n${passesText(passes)}`
}

/**
 * Every voice's pattern at once, a lane each under the step editor and over
 * the roll, every dot editable, in sixteen columns the voices share so their
 * patterns line up. A lane's header selects its voice and opens it, without
 * touching the pattern; editing one of its dots selects the voice as well.
 * The open voice is a card with its settings over its dots and the selected
 * dot's options under them. A click on a dot switches it and opens its
 * voice on it; a right-click or a press held on it opens the voice without
 * switching it. With the column scrolled to its end, several voices can be
 * open at once.
 *
 * The open voice's card has a button, beside its close button, that lays
 * the lanes out against the piano roll under them: across the roll's whole
 * width, in its columns, every voice's dots at the times it comes to them in
 * the step, its pattern repeating as often as it comes round, a dashed line
 * where it starts again, and the roll's bands and lines behind them, all
 * following the roll's zoom and scroll. Only the one voice stays open then:
 * expanding closes the others kept open, opening another closes the one
 * that was, and the lanes go back to their columns as the voice closes.
 * Escape goes back to the columns before it closes the voice.
 *
 * On a `phone` the open voice is two rows of eight big dots and the others
 * pip rows, and a tap on a dot switches it and opens its voice on it, for
 * the bar under the roll to name and its options sheet to edit. A finger
 * drawn across a voice's dots paints them all as the first was switched
 * to, opening nothing, and each switch ticks where the device can.
 */
export const VoiceLanes: FC<{ phone?: boolean }> = ({ phone = false }) => {
  // A preset looked at in a voice's Presets list is drawn on its dots, with
  // its length and pace, and the band its pace reaches, until it is chosen
  // or looked away from; the patch itself doesn't change. With dots
  // selected, it is drawn on those alone, the rest of the voice as it is.
  const [presetPreview] = usePresetPreview()
  const shown = (patch: PatchJSON) =>
    presetPreview === null
      ? patch
      : applyRhythmPreset(
          patch,
          presetPreview.voice,
          presetPreview.id,
          presetPreview.dots,
        )
  const ownVoices = usePatchSelector((patch) => patch.voices)
  // a preset looked at may be one of the patch's own (#257)
  const customPresets = usePatchSelector((patch) => patch.customPresets)
  const voices = useMemo(
    () =>
      presetPreview === null
        ? ownVoices
        : ownVoices.map((voice, index) =>
            index !== presetPreview.voice
              ? voice
              : presetPreview.dots === undefined
                ? withPreset(voice, presetPreview.id, customPresets)
                : withPresetOnDots(
                    voice,
                    presetPreview.id,
                    presetPreview.dots,
                    customPresets,
                  ),
          ),
    [ownVoices, presetPreview, customPresets],
  )
  const [selected, setSelected] = useSelectedVoice()
  const { player, sequencerStore } = useStores()
  const voiceDots = useMobxGetter(player, "voiceDots")
  const sounding = useMobxGetter(player, "step")
  const { togglePatternDot, editPatternStep } = usePatchEditor()
  const { accentAmount } = useAccentAmount()
  const [, setLane] = useSelectedLane()
  const [step] = useSelectedStep()
  // how long the step in the editor lasts, in beats, as the roll has it
  const stepBeats = usePatchSelector(
    (patch) => patchPaceLength(patch, stepPace(patch, step)),
    [step],
  )
  // the step the bands are for: the one playing, or the one in the editor
  const bandStep = voiceDots !== null && sounding !== null ? sounding : step
  // The dots each voice reaches while the sequencer sits on that step, how
  // many dots its pattern runs to there, and how many times it comes round:
  // the step may modulate its own pace, and the voice's pace and pattern, as
  // it lands. A preset looked at is drawn with the band its pace reaches;
  // the voice's own reach (`kept`) is what its settings still tell of.
  const landings = usePatchSelector(
    (actual) => {
      const reachIn = (patch: PatchJSON, voice: VoiceIndex) => {
        const landed = modulatedVoice(patch, voice, bandStep, 0)
        const pace = stepPace(patch, bandStep)
        // a step on its own is timed from the song's start (signatures.ts)
        const bar = patchMeter(patch)[0].length
        return {
          reach: dotsPerStep(pace, landed.pace, landed.patternLength, bar),
          patternLength: landed.patternLength,
          cycles: cyclesPerStep(pace, landed.pace, landed.patternLength, bar),
          // how long a dot lasts, as a share of the step
          dotLength:
            patchPaceLength(patch, landed.pace) / patchPaceLength(patch, pace),
        }
      }
      const patch = shown(actual)
      return VOICES.map((voice) => ({
        ...reachIn(patch, voice),
        kept: reachIn(actual, voice).reach,
      }))
    },
    [bandStep, presetPreview],
    comparer.structural,
  )

  // The step in the editor as the sequence reaches it — which dots each
  // voice has come round to by then, and what they play, this time round
  // while it sounds — and the voices sounding one key at once on it, each
  // collision numbered in time order.
  const preview = useStepPreview(step)
  const collisions = preview.collisions
  const collisionsAt = useMemo(() => {
    const at = new Map<string, number[]>()
    collisions.forEach((collision, index) => {
      for (const { voice, dot } of collision.dots) {
        const key = `${voice}:${dot}`
        at.set(key, [...(at.get(key) ?? []), index])
      }
    })
    return at
  }, [collisions])
  // Hover highlights notes in the piano roll; collision growth follows selection.
  const [, setHoveredDot] = useHoveredDot()
  // the dot that played the note pointed at in the piano roll, which shows
  // the pace its voice played it at: as the step in the editor has it where
  // the note starts, which may modulate it
  const pointedNoteDot = usePointedNoteDot()
  const pointedPace = usePatchSelector(
    (patch) =>
      pointedNoteDot === null
        ? undefined
        : modulatedVoice(
            patch,
            pointedNoteDot.voice,
            step,
            pointedNoteDot.start *
              patchPaceLength(patch, stepPace(patch, step)),
          ).pace,
    [step, pointedNoteDot],
  )
  const pointedIn = (voice: VoiceIndex) =>
    pointedNoteDot?.voice === voice ? pointedNoteDot.dot : null

  // Editing a dot brings its voice up: selected, and its Velocity tab in
  // the envelope editor if a Velocity tab is what is open there.
  const focusVoice = (voice: VoiceIndex) => {
    setSelected(voice)
    setLane((lane) =>
      lane?.kind === "velocity" ? { kind: "velocity", voice } : lane,
    )
  }
  const { exportPatterns, importPatterns } = usePatternFileActions()
  const localized = useLocalization()
  const voiceLabel = useVoiceLabel()
  const { instrumentLabels } = usePlatformUI()
  const format = useFormat()
  // what a closed voice's dot does, and that a dot is past its pattern's
  // end, described once for all of them
  const describedBy = useId()
  const dotDescriptions = (
    <>
      <span id={`${describedBy}-on`} hidden>
        {localized["sequencer-voice-dot-opens-on"]}
      </span>
      <span id={`${describedBy}-off`} hidden>
        {localized["sequencer-voice-dot-opens-off"]}
      </span>
      <span id={`${describedBy}-beyond`} hidden>
        {localized["sequencer-voice-dot-beyond"]}
      </span>
      <span id={`${describedBy}-selected`} hidden>
        {localized["sequencer-voice-dot-selected"]}
      </span>
    </>
  )

  // The dot selected for editing, whose voice is open: its dots big, its
  // options under them. Clicking, right-clicking or long-pressing a dot
  // selects it, as does its voice's header, which picks the dot that voice
  // last had.
  const selectedDot = useSelectedDot()
  const selectedCollisions = new Set(
    selectedDot === null
      ? []
      : (collisionsAt.get(`${selectedDot.voice}:${selectedDot.dot}`) ?? []),
  )
  const setSelectedDot = useSetSelectedDot()
  // A phone's open voice is its own: a dot selected in another voice stays
  // selected as the open one closes, and a stroke painted across a voice's
  // dots selects the first without opening it. Elsewhere the voice open is
  // the selected dot's.
  const [phoneOpen, setPhoneOpen] = usePhoneOpenVoice()
  const openVoice = phone ? phoneOpen : (selectedDot?.voice ?? null)
  const lastDots = useRef<Partial<Record<VoiceIndex, number>>>({})
  const lanes = useRef<HTMLElement>(null)
  // Opening a voice leaves the others open, however far the column is
  // scrolled: these, each on the dot it last had. They stay open until they
  // are closed.
  const [kept, setKept] = useState<VoiceIndex[]>([])
  const openVoices = phone
    ? phoneOpen === null
      ? []
      : [phoneOpen]
    : VOICES.filter(
        (voice) => kept.includes(voice) || selectedDot?.voice === voice,
      )
  const isOpen = (voice: VoiceIndex) => openVoices.includes(voice)
  // The lanes laid out against the roll, while a voice is open on a desktop:
  // with no voice open they are back in their columns, however that came
  // about, ready to open in them next time.
  const [expanded, setExpanded] = useState(false)
  const laidOut = !phone && expanded && openVoice !== null
  const mode = laidOut ? "timeline" : "columns"
  useEffect(() => {
    if (openVoice === null && expanded) {
      setExpanded(false)
    }
  }, [openVoice, expanded])
  // a voice selected from elsewhere (an agent's selectVoice) is open as the
  // selected one, no longer kept, so closing it closes it
  const selectedVoice = selectedDot?.voice
  useEffect(() => {
    if (selectedVoice !== undefined && kept.includes(selectedVoice)) {
      setKept((was) => was.filter((each) => each !== selectedVoice))
    }
  }, [selectedVoice, kept])
  const dotButton = (voice: VoiceIndex, dot: number) =>
    lanes.current?.querySelector<HTMLElement>(`[data-dot-of="${voice}:${dot}"]`)
  // the dot to give the keyboard back to once the lanes are drawn again
  const refocus = useRef<VoiceDot | null>(null)
  // Selecting a dot for its options, however it is done — a click, the
  // arrows, a right-click, a long press — lets go of the dots selected
  // together (#310), their frame with them.
  const [, setDotSelection] = useDotSelection()
  const selectDot = (voice: VoiceIndex, dot: number) => {
    lastDots.current[voice] = dot
    setSelectedDot({ voice, dot })
    setDotSelection(null)
    focusVoice(voice)
  }
  const openDot = (voice: VoiceIndex, dot: number) => {
    const from = selectedDot?.voice
    if (laidOut) {
      // against the roll one voice is open at a time: the one opened
    } else if (!phone && from !== undefined && from !== voice) {
      // opening another keeps the one open before it open too
      setKept((was) => [...was.filter((each) => each !== voice), from])
    } else if (!phone && kept.includes(voice)) {
      setKept((was) => was.filter((each) => each !== voice))
    }
    selectDot(voice, dot)
    setPhoneOpen(voice)
  }
  // Dots selected together in the open voice (#310), and the gestures that
  // select them (dotSelection.tsx), a box in a closed voice opening it.
  // While there are some, its Presets act on them alone; selecting a dot
  // (selectDot), or Escape, lets go of them.
  const {
    selection: dotSelection,
    clearSelection,
    selectedOf,
    shiftSelect,
    startStroke,
    swallowBoxClick,
    block,
    handlers: selecting,
  } = useDotSelecting({
    lanes,
    phone,
    openVoice,
    anchorOf: (voice) =>
      selectedDot?.voice === voice
        ? selectedDot.dot
        : (lastDots.current[voice] ?? 0),
    onOpen: (voice, dot) => openDot(voice, dot),
  })

  // a press held still opens the voice, and is no stroke to paint with
  // if the finger then moves on; in the voice already open, it starts one
  // that selects
  const longPress = useLongPress(({ voice, dot }: VoiceDot) => {
    paint.current = null
    startStroke(voice, dot)
    openDot(voice, dot)
  })
  // The open voice goes with the lanes it is open in, so nothing goes on
  // ringing its dot's notes in the roll. A phone's stay open from tab to
  // tab, its roll going with them.
  useEffect(
    () => (phone ? undefined : () => setSelectedDot(null)),
    [phone, setSelectedDot],
  )
  // Closing hands the keyboard back to the dot that was selected, in its
  // pip row, rather than to nothing as the strip it may be in goes. On a
  // phone a dot selected in another voice stays selected.
  // A voice kept open alongside closes on its own.
  const close = (voice: VoiceIndex | null = openVoice) => {
    if (voice !== null && voice !== openVoice) {
      // the keyboard back to the dot it had, as the selected one's is
      const dot = lastDots.current[voice] ?? 0
      dotButton(voice, dot)?.focus({ preventScroll: true })
      refocus.current = { voice, dot }
      setKept((was) => was.filter((each) => each !== voice))
      return
    }
    if (openVoice === null) {
      // Escape with only kept voices open closes them all
      setKept([])
      return
    }
    if (selectedDot !== null) {
      dotButton(selectedDot.voice, selectedDot.dot)?.focus({
        preventScroll: true,
      })
      refocus.current = selectedDot
    }
    if (selectedDot?.voice === openVoice) {
      setSelectedDot(null)
    }
    setPhoneOpen(null)
    // the lanes back in their columns as the voice goes
    setExpanded(false)
    // with no dot to go back to, to the voice's own button, not the page
    const closed = openVoice
    focusAfter(() =>
      lanes.current?.querySelector(`[data-voice-button="${closed}"]`),
    )
  }
  // Laying the lanes out against the roll from a voice's card: that voice
  // the one open, on the dot it last had, the others kept open closing.
  // From the roll, back to the columns, the voice staying open.
  const toggleExpanded = (voice: VoiceIndex) => {
    if (laidOut) {
      setExpanded(false)
      return
    }
    setKept([])
    if (selectedDot?.voice !== voice) {
      selectDot(voice, lastDots.current[voice] ?? 0)
    }
    setExpanded(true)
  }
  // Escape lets go of the dots selected together, then, against the roll,
  // goes back to the columns, then closes the open voice — unless it is
  // closing something of its own first, or leaving a field it was typing in.
  const closeRef = useRef(close)
  closeRef.current = () =>
    dotSelection !== null
      ? clearSelection()
      : laidOut
        ? setExpanded(false)
        : close()
  const open = openVoices.length > 0
  useEffect(() => {
    if (!open) {
      return
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key !== "Escape" ||
        event.defaultPrevented ||
        busy(event.target)
      ) {
        return
      }
      // used: the toast (Toast.tsx) leaves an Escape that something took
      event.preventDefault()
      closeRef.current()
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [open])
  // A phone's open voice has its settings in a sheet, opened from the
  // button in its card, which has the focus back as the sheet closes.
  const [settingsOf, setSettingsOf] = useState<VoiceIndex | null>(null)
  const closeSettings = () => {
    setSettingsOf(null)
    lanes.current
      ?.querySelector<HTMLElement>(`[data-voice-settings="${settingsOf}"]`)
      ?.focus({ preventScroll: true })
  }
  // and its Presets in another, from the wand beside that button
  const [presetsOf, setPresetsOf] = useState<VoiceIndex | null>(null)
  const closePresets = () => {
    setPresetsOf(null)
    lanes.current
      ?.querySelector<HTMLElement>(`[data-voice-presets="${presetsOf}"]`)
      ?.focus({ preventScroll: true })
  }
  // In the open voice the arrows move the selection from dot to dot, round
  // the pattern's sixteen, and Home and End to its first and last. Against
  // the roll they go from one time the voice comes to a dot to the next, as
  // the dots are drawn, and Home and End to the step's first and last. A
  // closed voice's arrows only move the focus: each lane is one Tab stop (a
  // roving tabindex), its dots reached with the arrows, and Enter opens the
  // voice on the dot focused, as a click does.
  const onDotKey = (
    event: ReactKeyboardEvent<HTMLElement>,
    voice: VoiceIndex,
    dot: number,
    slot?: number,
  ) => {
    if (slot !== undefined) {
      const row = event.currentTarget.closest("[data-timeline-row]")
      const slots = [
        ...(row?.querySelectorAll<HTMLElement>("[data-dot-slot]") ?? []),
      ]
      const at = slots.indexOf(event.currentTarget)
      const target =
        event.key === "ArrowRight"
          ? slots[at + 1]
          : event.key === "ArrowLeft"
            ? slots[at - 1]
            : event.key === "Home"
              ? slots[0]
              : event.key === "End"
                ? slots[slots.length - 1]
                : undefined
      if (target === undefined || !isOpen(voice)) {
        return
      }
      event.preventDefault()
      // with Shift, the dots from the open one to that one are selected
      const to = Number(target.dataset.dotOf?.split(":")[1] ?? dot)
      if (!shiftSelect(event, voice, to)) {
        clearSelection()
        openDot(voice, to)
      }
      target.focus()
      return
    }
    const next =
      event.key === "ArrowRight"
        ? (dot + 1) % COLUMNS
        : event.key === "ArrowLeft"
          ? (dot - 1 + COLUMNS) % COLUMNS
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? COLUMNS - 1
              : null
    if (next === null) {
      return
    }
    event.preventDefault()
    // In the open voice, with Shift, the dots from the open one to the next
    // are selected, and the keyboard goes on to it, leaving the open dot
    // where it is; a closed voice's arrows only move the focus.
    if (isOpen(voice) && !shiftSelect(event, voice, next)) {
      clearSelection()
      openDot(voice, next)
    }
    dotButton(voice, next)?.focus()
  }

  // A click or a tap on a closed voice's dot opens the voice on it, its
  // options there to hand, leaving the dot as it was; in the voice already
  // open it switches the dot and selects it.
  // Pressed from the keyboard, the dot keeps it, though on a phone the
  // voice it opens draws it again, in the card.
  const pointer = useRef<string | null>(null)
  useEffect(() => {
    const dot = refocus.current
    refocus.current = null
    if (
      dot !== null &&
      document.activeElement !== dotButton(dot.voice, dot.dot)
    ) {
      dotButton(dot.voice, dot.dot)?.focus({ preventScroll: true })
    }
  })
  const onDotClick = (
    event: ReactMouseEvent<HTMLElement>,
    voice: VoiceIndex,
    dot: number,
  ) => {
    const touched = pointer.current !== null && pointer.current !== "mouse"
    pointer.current = null
    // Shift selects the dots from the open one through this one, switching
    // none of them; any other click lets go of a selection
    if (shiftSelect(event, voice, dot)) {
      return
    }
    const wasSelected = selectedDot?.voice === voice && selectedDot.dot === dot
    clearSelection()
    // Only the selected dot of an open voice switches: a first click on any
    // other dot selects it, and a closed voice's dot opens the voice on it
    if (isOpen(voice) && wasSelected) {
      togglePatternDot(voice, dot)
      if (phone && touched) {
        tick()
      }
    }
    if (document.activeElement === event.currentTarget) {
      refocus.current = { voice, dot }
    }
    openDot(voice, dot)
  }
  // Opening a voice moves the lanes under the mouse, its card growing where
  // its pips were and another's shrinking, so the second click of a
  // double-click lands on whatever is there now: one of the dot's options,
  // or another dot. The clicks that follow at once go to the dot the first
  // one switched, or nowhere.
  const firstClick = useRef<string | null>(null)
  const guardDoubleClick = (event: ReactMouseEvent<HTMLElement>) => {
    const dot =
      event.target instanceof Element
        ? (event.target.closest<HTMLElement>("[data-dot-of]")?.dataset.dotOf ??
          null)
        : null
    if (event.detail <= 1) {
      if (event.type === "click") {
        firstClick.current = dot
      }
      return
    }
    if (firstClick.current !== null && dot !== firstClick.current) {
      event.preventDefault()
      event.stopPropagation()
    }
  }

  // A finger, or the mouse, drawn from one dot across a voice's others
  // paints them all as the first was switched to, as one edit to undo. A
  // touch holds on to the dot it began on, so the dot under it is looked
  // for each move. Once it has painted, the click it may end with is not
  // a tap.
  const paint = useRef<{
    voice: VoiceIndex
    from: number
    on: boolean
    pointer: number
    key: string
    done: Set<number>
  } | null>(null)
  const painted = useRef(false)
  const onDotPointerDown = (
    event: ReactPointerEvent<HTMLElement>,
    voice: VoiceIndex,
    dot: number,
  ) => {
    pointer.current = event.pointerType
    painted.current = false
    paint.current =
      phone && event.button === 0
        ? {
            voice,
            from: dot,
            on: !voices[voice].pattern[dot].on,
            pointer: event.pointerId,
            key: `paint-${voice}-${event.timeStamp}`,
            done: new Set(),
          }
        : null
  }
  const paintDot = (dot: number) => {
    const stroke = paint.current
    if (stroke === null || stroke.done.has(dot)) {
      return
    }
    stroke.done.add(dot)
    if (
      sequencerStore.patch.voices[stroke.voice].pattern[dot].on !== stroke.on
    ) {
      editPatternStep(stroke.voice, dot, { on: stroke.on }, stroke.key)
      tick()
    }
  }
  const onPaintMove = (event: ReactPointerEvent<HTMLElement>) => {
    const stroke = paint.current
    if (stroke === null || event.pointerId !== stroke.pointer) {
      return
    }
    // a mouse let go of outside the lanes, whose release they never saw
    if (event.pointerType === "mouse" && event.buttons === 0) {
      paint.current = null
      return
    }
    const under = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>("[data-dot-of]")
    const [voice, dot] = (under?.dataset.dotOf ?? "").split(":").map(Number)
    if (voice !== stroke.voice || dot === undefined || Number.isNaN(dot)) {
      return
    }
    if (dot === stroke.from && !painted.current) {
      return
    }
    if (!painted.current) {
      painted.current = true
      paintDot(stroke.from)
      selectDot(stroke.voice, stroke.from)
    }
    paintDot(dot)
  }
  const endPaint = () => {
    paint.current = null
  }

  // Enable belongs to the patch; Solo is independent listening state.
  const mutedVoices = useMobxGetter(player, "mutedVoices")
  const soloVoice = useMobxGetter(player, "soloVoice")
  const soloed = (voice: VoiceIndex) => soloVoice === voice
  const toggleMute = (voice: VoiceIndex) =>
    player.setVoiceMuted(voice, !mutedVoices.includes(voice))
  const solo = (voice: VoiceIndex) =>
    player.setSoloVoice(soloed(voice) ? null : voice)

  // Each voice's place in the step: the dots it reaches while the sequencer
  // sits on one — from the dot it is on when the step playing sounds, or
  // stopped, from the one it will have come round to by the step in the
  // editor — and how often its pattern comes round.
  const placeOf = (voiceIndex: VoiceIndex) => {
    const { reach, patternLength } = landings[voiceIndex]
    const runs = bands(
      (voiceDots ?? preview.voiceDots)[voiceIndex] ?? 0,
      reach,
      patternLength,
    )
    return { reach, runs }
  }
  const summaryOf = (voiceIndex: VoiceIndex) => {
    const voice = voices[voiceIndex]
    return format("sequencer-voice-summary", {
      pace: paceLabel(format, voice.pace),
      length: voice.patternLength,
      rule: localized[`sequencer-rule-${voice.rule}`],
      cycles: landings[voiceIndex].cycles.shown,
    })
  }
  const flashed = useFlashedDot()

  /**
   * A voice's dot: a pip, or big and numbered in the open voice, in its
   * column of the row it is in — or, laid out against the roll, one of the
   * times the voice comes to it (`place`), which its slot places. Each such
   * time is a dot of its own that switches, rings and opens the one pattern
   * dot; the first is the one the keyboard tabs to, and a dot of the roll's
   * pointed at, or playing, is marked only at the time it plays.
   */
  const dotFor = (
    voiceIndex: VoiceIndex,
    dotIndex: number,
    runs: [number, number][],
    big: boolean,
    place: number | TimelineSlot,
  ): ReactNode => {
    const voice = voices[voiceIndex]
    const dot = voice.pattern[dotIndex]
    const slot = typeof place === "number" ? null : place
    // a velocity landing on an accent's shows as that accent
    const accent = shownAccent(voice.velocity, accentAmount, dot)
    const collided = collisionsAt.get(`${voiceIndex}:${dotIndex}`) ?? []
    const collisionPartner =
      !(selectedDot?.voice === voiceIndex && selectedDot.dot === dotIndex) &&
      collided.some((index) => selectedCollisions.has(index))
    const pointedDot =
      slot === null ||
      (pointedNoteDot !== null && inSlot(slot, pointedNoteDot.start))
        ? pointedIn(voiceIndex)
        : null
    const previewing = presetPreview?.voice === voiceIndex
    const beyond = dotIndex >= voice.patternLength
    // the dots selected together, drawn selected in place of the open one
    const group = selectedOf(voiceIndex)
    const grouped = group?.includes(dotIndex) ?? false
    const stop =
      selectedDot?.voice === voiceIndex
        ? selectedDot.dot
        : (lastDots.current[voiceIndex] ?? 0)
    const state = dotState({
      on: dot.on,
      probability: dot.probability,
      accent,
      ratchet: dot.ratchet,
      condition: dot.condition !== "always",
      // a voice kept open rings the dot it last had, whose options it shows;
      // a preset looked at hides which dot's options are open; with dots
      // selected together, or a box being drawn, those are ringed instead
      selected:
        !previewing &&
        !collisionPartner &&
        (group !== undefined
          ? grouped
          : (selectedDot?.voice === voiceIndex &&
              selectedDot.dot === dotIndex) ||
            (kept.includes(voiceIndex) &&
              (lastDots.current[voiceIndex] ?? 0) === dotIndex)),
      beyond,
      pointed: pointedDot === dotIndex,
      previewed:
        previewing &&
        dotIndex < voice.patternLength &&
        (presetPreview.dots?.includes(dotIndex) ?? true),
    })
    const press = longPress({ voice: voiceIndex, dot: dotIndex })
    const flash =
      flashed?.voice === voiceIndex && flashed.dot === dotIndex
        ? flashed.id % 2 === 0
          ? "a"
          : "b"
        : undefined
    return (
      <PatternDot
        key={dotIndex}
        state={state}
        velocity={playedVelocity(voice.velocity, accentAmount, dot)}
        data-collision-partner={collisionPartner}
        size={big ? "big" : "pip"}
        // numbered in the open voice
        index={big ? dotIndex : undefined}
        // over the band and the joins, and held without the page's own
        // long-press menu or selecting text; a big dot shrinks to keep
        // clear of its neighbours where the columns are narrow. On a phone
        // a target reaches round each, as far as its column goes. Focused,
        // it sits over its neighbours, so its ring isn't under them.
        // Laid out against the roll, as wide as its slot leaves it room for.
        className={cn(
          "z-[2] select-none [-webkit-touch-callout:none] focus-visible:z-[3]",
          slot !== null
            ? // Its number is hidden, not left out: the ruler under the dots
              // (see TimelineRuler) says where it falls instead, and the
              // number's span is what puts the playhead below that ruler.
              // and its playhead sits under the ruler, not over its labels
              "aspect-square h-auto w-full [&>.ds-dot-index]:hidden [&>.ds-dot-playhead]:bottom-[-28px]!"
            : big &&
                cn(
                  "aspect-square h-auto",
                  phone ? "max-w-full" : "max-w-[calc(100%-4px)]",
                ),
          phone && (big ? BIG_TARGET : PIP_TARGET),
        )}
        collisions={collided.map((index) => ({
          index,
        }))}
        pace={pointedDot === dotIndex ? pointedPace : undefined}
        aria-label={
          slot === null
            ? format("sequencer-voice-dot-of", {
                voice: voiceIndex + 1,
                dot: dotIndex + 1,
              })
            : format("sequencer-voice-dot-at", {
                voice: voiceIndex + 1,
                dot: dotIndex + 1,
                position: positionLabel(slot.start * stepBeats),
              })
        }
        // Only an open voice's dot is a toggle: a closed voice's opens the
        // voice and leaves the dot as it was, so it says on or off, and
        // that it opens the voice, in its description instead (4.1.2). The
        // dot whose options are open is the current one, unless dots are
        // selected together, which say they are; and a dot past the
        // pattern's end, drawn faint, says so in its description too.
        aria-pressed={big ? dot.on : undefined}
        aria-current={
          big && state.selected && group === undefined ? "true" : undefined
        }
        aria-describedby={
          [
            big ? null : `${describedBy}-${dot.on ? "on" : "off"}`,
            grouped ? `${describedBy}-selected` : null,
            beyond ? `${describedBy}-beyond` : null,
          ]
            .filter((id) => id !== null)
            .join(" ") || undefined
        }
        data-dot-of={`${voiceIndex}:${dotIndex}`}
        data-dot-slot={slot?.slot}
        data-dot-repeat={slot?.repeat || undefined}
        // one Tab stop a lane, on the dot it is on, and against the roll on
        // the first time it comes; the arrows reach the rest
        tabIndex={!slot?.repeat && dotIndex === stop ? 0 : -1}
        data-reached={
          slot !== null ||
          runs.some(
            ([first, count]) => dotIndex >= first && dotIndex < first + count,
          )
        }
        data-articulation={dot.articulation}
        data-velocity={playedVelocity(voice.velocity, accentAmount, dot)}
        data-collisions={collided.length > 0 ? collided.join(" ") : undefined}
        data-flash={flash}
        style={
          typeof place === "number"
            ? { gridRow: 1, gridColumn: place + 1 }
            : undefined
        }
        title={[
          describe(
            dot,
            accent,
            playedVelocity(voice.velocity, accentAmount, dot),
            localized,
          ),
          ...collided.map((index) =>
            describeCollision(collisions[index], voiceIndex, format),
          ),
        ]
          .filter((part) => part !== "")
          .join("\n")}
        {...press}
        onPointerDown={(event) => {
          onDotPointerDown(event, voiceIndex, dotIndex)
          press.onPointerDown(event)
        }}
        onClick={(event) => onDotClick(event, voiceIndex, dotIndex)}
        onKeyDown={(event) => onDotKey(event, voiceIndex, dotIndex, slot?.slot)}
        onMouseEnter={() => setHoveredDot({ voice: voiceIndex, dot: dotIndex })}
        onMouseLeave={() => setHoveredDot(null)}
        // the dot's options, in its voice opened, as a long-press opens
        // them; the menu key does it too
        onContextMenu={(event) => {
          event.preventDefault()
          openDot(voiceIndex, dotIndex)
        }}
      >
        <DotPlayhead
          voice={voiceIndex}
          dot={dotIndex}
          step={step}
          slot={slot ?? undefined}
        />
      </PatternDot>
    )
  }

  // Each voice's dots against the roll: as the step's preview has the engine
  // come to them, or, for a voice switched off (which comes to none) or a
  // preset being looked at, from where it lands at its pace.
  const timelineOf = (voiceIndex: VoiceIndex) => {
    const { patternLength, dotLength } = landings[voiceIndex]
    const visits =
      preview.status === undefined &&
      voices[voiceIndex].enabled &&
      presetPreview?.voice !== voiceIndex
        ? preview.dots.filter(({ voice }) => voice === voiceIndex)
        : null
    return voiceTimeline(visits, {
      firstDot: (voiceDots ?? preview.voiceDots)[voiceIndex] ?? 0,
      patternLength,
      dotLength,
    })
  }

  // selects the voice, and opens it on the dot it last had, or closes it
  // again, as its expanded state says
  const onSelect = (index: VoiceIndex) => {
    if (kept.includes(index)) {
      close(index)
    } else if (openVoice === index) {
      setSelected(index)
      if (selectedDot?.voice === index) {
        setSelectedDot(null)
      }
      setPhoneOpen(null)
      setExpanded(false)
    } else {
      openDot(index, lastDots.current[index] ?? 0)
    }
  }

  // the lanes moving as a voice opens or closes, or one gives way to another
  const motion = (
    <LaneMotion
      target={lanes}
      open={openVoices}
      layout={phone ? "phone" : ""}
      mode={mode}
    />
  )
  const selectionMarks = (
    <SelectionMarks block={block} selection={dotSelection} />
  )

  if (phone) {
    return (
      <>
        <section
          ref={lanes}
          aria-label={localized["sequencer-voice-patterns"]}
          aria-busy={preview.status === "pending"}
          data-phone-lanes
          // the stand-ins for the open voice's card are placed in it, the
          // ground under the lanes and the frame over them
          className="relative isolate border-b border-divider"
          // a stroke a finger drew ends with no click to swallow, so the
          // next press anywhere here starts afresh
          onPointerDownCapture={() => {
            painted.current = false
          }}
          onPointerDown={selecting.onPointerDown}
          onPointerMove={(event) => {
            onPaintMove(event)
            selecting.onPointerMove(event)
          }}
          onPointerUp={() => {
            endPaint()
            selecting.onPointerUp()
          }}
          onPointerCancel={() => {
            endPaint()
            selecting.onPointerCancel()
          }}
          onMouseDownCapture={guardDoubleClick}
          onClickCapture={(event) => {
            if (swallowBoxClick(event)) {
              return
            }
            if (painted.current) {
              painted.current = false
              event.preventDefault()
              event.stopPropagation()
              return
            }
            guardDoubleClick(event)
          }}
        >
          {motion}
          {dotDescriptions}
          {selectionMarks}
          {VOICES.map((voiceIndex) => {
            const voice = voices[voiceIndex]
            const { runs } = placeOf(voiceIndex)
            const big = openVoice === voiceIndex
            const dots = voice.pattern.map((_, dotIndex) =>
              dotFor(
                voiceIndex,
                dotIndex,
                runs,
                big,
                big ? dotIndex % PHONE_ROW : dotIndex,
              ),
            )
            return big ? (
              <PhoneOpenVoice
                key={voiceIndex}
                voiceIndex={voiceIndex}
                voice={voice}
                selected={voiceIndex === selected}
                runs={runs}
                pointedDot={pointedIn(voiceIndex)}
                summary={summaryOf(voiceIndex)}
                soloed={soloed(voiceIndex)}
                settingsOpen={settingsOf === voiceIndex}
                presetsOpen={presetsOf === voiceIndex}
                onSelect={onSelect}
                onSettings={setSettingsOf}
                onPresets={setPresetsOf}
                onMute={toggleMute}
                muted={mutedVoices.includes(voiceIndex)}
                onSolo={solo}
                onClose={() => close()}
              >
                {dots}
              </PhoneOpenVoice>
            ) : (
              <PhonePipRow
                key={voiceIndex}
                voiceIndex={voiceIndex}
                voice={voice}
                selected={voiceIndex === selected}
                runs={runs}
                pointedDot={pointedIn(voiceIndex)}
                onSelect={onSelect}
              >
                {dots}
              </PhonePipRow>
            )
          })}
        </section>
        {/* out of the lanes, so their motion takes no account of it */}
        {settingsOf !== null && (
          <Sheet
            label={format("sequencer-voice-settings-of", {
              voice: settingsOf + 1,
            })}
            voice={settingsOf}
            // "Voice 2 · Violin"; without instrument names the label is
            // already "Voice 2", which "Voice 2 · Voice 2" must not repeat
            title={
              instrumentLabels
                ? format("sequencer-voice-name", {
                    voice: settingsOf + 1,
                    instrument: voiceLabel(voices[settingsOf], settingsOf),
                  })
                : voiceLabel(voices[settingsOf], settingsOf)
            }
            summary={summaryOf(settingsOf)}
            closeLabel={localized["sequencer-voice-settings-close"]}
            onClose={closeSettings}
            data-sheet="voice"
          >
            <VoiceOptions voiceIndex={settingsOf} sheet />
          </Sheet>
        )}
        {presetsOf !== null && (
          <PresetsSheet
            voiceIndex={presetsOf}
            summary={summaryOf(presetsOf)}
            reach={landings[presetsOf].kept}
            onClose={closePresets}
          />
        )}
      </>
    )
  }

  return (
    <section
      ref={lanes}
      aria-label={localized["sequencer-voice-patterns"]}
      aria-busy={preview.status === "pending"}
      // under the step editor, whose bottom edge is the lanes' top; the
      // stand-ins for the open voice's card are placed in it, the ground
      // under the lanes and the frame over them. Its strips fold to the
      // width it has. As far over the roll as the step editor is over it;
      // laid out against the roll, as wide as the roll.
      className={cn(
        "@container relative isolate mb-section",
        laidOut ? "w-full" : LANES_WIDTH,
      )}
      data-laid-out={laidOut || undefined}
      {...selecting}
      onMouseDownCapture={guardDoubleClick}
      onClickCapture={(event) => {
        if (!swallowBoxClick(event)) {
          guardDoubleClick(event)
        }
      }}
    >
      {/* the roll's zoom, before the motion measures where things are */}
      {laidOut && <TimelineView target={lanes} />}
      {motion}
      {dotDescriptions}
      {selectionMarks}
      {/* the lanes' own header, a section step tall, in the same columns as
          the lanes */}
      <div
        data-lanes-header
        className={cn("grid h-section items-center", LANE_COLUMNS)}
      >
        {/* the panel's heading, drawn as a label */}
        <h2 className="m-0 ms-[calc(var(--midiseq-space-panel)-var(--midiseq-space-label))] min-w-0 justify-self-start truncate bg-background px-label text-tiny font-semibold uppercase tracking-[0.06em] text-fg-tertiary">
          <Localized name="sequencer-voice-patterns" />
        </h2>
        <div className="col-span-2 flex min-w-0 items-center gap-label pe-group ps-strip">
          {/* the step's preview, while it is worked out or can't be */}
          <span className="min-w-0 flex-1 truncate text-tiny text-fg-tertiary">
            {preview.status !== undefined &&
              localized[
                preview.status === "pending"
                  ? "sequencer-preview-pending"
                  : "sequencer-preview-unavailable"
              ]}
          </span>
          <IconButton
            aria-label={localized["sequencer-patterns-import"]}
            title={localized["sequencer-patterns-import"]}
            onClick={importPatterns}
          >
            <ArrowCollapseDownIcon size={16} />
          </IconButton>
          <IconButton
            aria-label={localized["sequencer-patterns-export"]}
            title={localized["sequencer-patterns-export"]}
            onClick={exportPatterns}
          >
            <ArrowExpandUpIcon size={16} />
          </IconButton>
        </div>
      </div>

      {VOICES.map((voiceIndex) => {
        const voice = voices[voiceIndex]
        const { reach, runs } = placeOf(voiceIndex)
        const opened =
          selectedDot?.voice === voiceIndex
            ? selectedDot
            : kept.includes(voiceIndex)
              ? { voice: voiceIndex, dot: lastDots.current[voiceIndex] ?? 0 }
              : null
        const laid = laidOut ? timelineOf(voiceIndex) : null
        return (
          <VoiceLane
            key={voiceIndex}
            voiceIndex={voiceIndex}
            voice={voice}
            selected={voiceIndex === selected}
            reach={reach}
            runs={runs}
            soloed={soloed(voiceIndex)}
            pointedDot={pointedIn(voiceIndex)}
            open={
              opened === null
                ? null
                : {
                    settings: (
                      <VoiceOptions
                        voiceIndex={voiceIndex}
                        reach={landings[voiceIndex].kept}
                        layout={mode}
                      />
                    ),
                    options: (
                      <DotOptions
                        voiceIndex={voiceIndex}
                        dotIndex={opened.dot}
                        dot={voice.pattern[opened.dot]}
                        layout={mode}
                      />
                    ),
                    onClose: () => close(voiceIndex),
                    expanded: laidOut,
                    onExpand: () => toggleExpanded(voiceIndex),
                  }
            }
            timeline={laid === null ? null : { timeline: laid, stepBeats }}
            onSelect={onSelect}
            onMute={toggleMute}
            muted={mutedVoices.includes(voiceIndex)}
            onSolo={solo}
          >
            {laid === null
              ? voice.pattern.map((_, dotIndex) =>
                  dotFor(voiceIndex, dotIndex, runs, opened !== null, dotIndex),
                )
              : laid.slots.map((slot) => (
                  <TimelineSlotBox
                    key={slot.slot}
                    slot={slot}
                    size={opened === null ? "pip" : "big"}
                  >
                    {dotFor(voiceIndex, slot.dot, runs, opened !== null, slot)}
                  </TimelineSlotBox>
                ))}
          </VoiceLane>
        )
      })}
    </section>
  )
}

/**
 * The mark under the dot a voice is playing, and its glow. It moves on
 * several times a step, so each dot watches for it on its own rather than the
 * whole pattern drawing again every time it does; and the pattern drawing
 * again leaves the marks be. Laid out against the roll, where a dot comes
 * round more than once in the step, only the time it is playing (its
 * `slot`, on `step`) has it, read off the playhead as the voice reaches it.
 */
const DotPlayhead: FC<{
  voice: VoiceIndex
  dot: number
  step: number
  slot?: Pick<TimelineSlot, "start" | "end">
}> = memo(({ voice, dot, step, slot }) => {
  const { player } = useStores()
  const playing = useMobxSelector(() => {
    if (player.playingDots?.[voice] !== dot) {
      return false
    }
    if (slot === undefined) {
      return true
    }
    const time = player.playhead(step)
    return time !== null && inSlot(slot, time)
  }, [player, voice, dot, step, slot?.start, slot?.end])
  return playing ? <PatternDotPlayhead /> : null
})
