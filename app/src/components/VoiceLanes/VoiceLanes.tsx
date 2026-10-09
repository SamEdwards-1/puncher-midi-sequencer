import {
  Accent,
  dotsPerStep,
  modulatedVoice,
  NoteCollision,
  noteCollisions,
  noteNumberToName,
  PACE_LABELS,
  PatternStepJSON,
  playedVelocity,
  shownAccent,
  stepPace,
  VoiceDot,
  VoiceIndex,
  viewIndex,
} from "@midiseq/core"
import ArrowCollapseDownIcon from "mdi-react/ArrowCollapseDownIcon"
import ArrowExpandUpIcon from "mdi-react/ArrowExpandUpIcon"
import { comparer } from "mobx"
import {
  FC,
  memo,
  KeyboardEvent as ReactKeyboardEvent,
  useEffect,
  useMemo,
  useRef,
} from "react"
import { usePatternFileActions } from "../../actions/file"
import { usePatchEditor } from "../../actions/patch"
import {
  dotState,
  PatternDot,
  PatternDotPlayhead,
} from "../../design-system/PatternDot"
import { useAccentAmount } from "../../hooks/useAccentAmount"
import { useActions } from "../../hooks/useActions"
import { useMobxGetter, useMobxSelector } from "../../hooks/useMobxSelector"
import { usePatchSelector } from "../../hooks/usePatch"
import {
  useHoveredDot,
  usePointedNoteDot,
  useSelectedDot,
  useSelectedLane,
  useSelectedStep,
  useSelectedVoice,
  useSetSelectedDot,
  useSoloRestore,
} from "../../hooks/useSequencerView"
import { useStepPreview } from "../../hooks/useStepPreview"
import { useStores } from "../../hooks/useStores"
import {
  Format,
  Localized,
  useFormat,
  useLocalization,
} from "../../localize/useLocalization"
import { conditionLabel } from "../Modulation/labels"
import { IconButton } from "../ui/Button"
import { cn } from "../ui/cn"
import { conditionPasses, passesText } from "../ui/PassDots"
import { DotOptions } from "./DotOptions"
import { useLongPress } from "./longPress"
import { bands, cyclesPerStep } from "./reach"
import { COLUMNS, LANE_COLUMNS, VoiceLane } from "./VoiceLane"

const VOICES: VoiceIndex[] = [0, 1, 2, 3]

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
 * patterns line up. A lane's header selects its voice for the Voices panel
 * without touching the pattern; editing one of its dots selects the voice as
 * well.
 */
export const VoiceLanes: FC = () => {
  const voices = usePatchSelector((patch) => patch.voices)
  const size = usePatchSelector((patch) => patch.size)
  const [selected, setSelected] = useSelectedVoice()
  const { player } = useStores()
  const voiceDots = useMobxGetter(player, "voiceDots")
  const position = useMobxGetter(player, "position")
  const { actions } = useActions()
  const { togglePatternDot, editVoice, editVoicesEnabled } = usePatchEditor()
  const { accentAmount } = useAccentAmount()
  const [, setLane] = useSelectedLane()
  const [step] = useSelectedStep()
  // the step the bands are for: the one playing, or the one in the editor
  const bandStep =
    voiceDots !== null && position !== null
      ? viewIndex(position, size, actions.flip)
      : step
  // The dots each voice reaches while the sequencer sits on that step, how
  // many dots its pattern runs to there, and how many times it comes round:
  // the step may modulate its own pace, and the voice's pace and pattern, as
  // it lands.
  const landings = usePatchSelector(
    (patch) =>
      VOICES.map((voice) => {
        const landed = modulatedVoice(patch, voice, bandStep, 0)
        const pace = stepPace(patch, bandStep)
        return {
          reach: dotsPerStep(pace, landed.pace, landed.patternLength),
          patternLength: landed.patternLength,
          cycles: cyclesPerStep(pace, landed.pace, landed.patternLength),
        }
      }),
    [bandStep],
    comparer.structural,
  )

  // The step in the editor as the sequence reaches it — which dots each
  // voice has come round to by then, and what they play, this time round
  // while it sounds — and the voices sounding one key at once on it, each
  // collision numbered in time order.
  const preview = useStepPreview(step)
  const collisions = useMemo(
    () => noteCollisions(preview.notes),
    [preview.notes],
  )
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
  // the dot under the mouse, whose collisions bob wherever they're marked,
  // and whose notes come up out of the piano roll's dimmed ones
  const [hoveredDot, setHoveredDot] = useHoveredDot()
  const bouncing = new Set(
    hoveredDot === null
      ? []
      : (collisionsAt.get(`${hoveredDot.voice}:${hoveredDot.dot}`) ?? []),
  )
  // the dot that played the note pointed at in the piano roll
  const pointedNoteDot = usePointedNoteDot()
  const pointedIn = (voice: VoiceIndex) =>
    pointedNoteDot?.voice === voice ? pointedNoteDot.dot : null

  // Editing a dot brings its voice up: its tab in the Voices panel, and its
  // Velocity tab in the envelope editor if a Velocity tab is what is open
  // there.
  const focusVoice = (voice: VoiceIndex) => {
    setSelected(voice)
    setLane((lane) =>
      lane?.kind === "velocity" ? { kind: "velocity", voice } : lane,
    )
  }
  const { exportPatterns, importPatterns } = usePatternFileActions()
  const localized = useLocalization()
  const format = useFormat()

  // The dot selected for editing, whose voice is open: its dots big, its
  // options under them. Right-clicking or long-pressing a dot selects it, as
  // does its voice's header, which picks the dot that voice last had.
  const selectedDot = useSelectedDot()
  const setSelectedDot = useSetSelectedDot()
  const lastDots = useRef<Partial<Record<VoiceIndex, number>>>({})
  const lanes = useRef<HTMLElement>(null)
  const dotButton = (voice: VoiceIndex, dot: number) =>
    lanes.current?.querySelector<HTMLElement>(`[data-dot-of="${voice}:${dot}"]`)
  const openDot = (voice: VoiceIndex, dot: number) => {
    lastDots.current[voice] = dot
    setSelectedDot({ voice, dot })
    focusVoice(voice)
  }
  const longPress = useLongPress(({ voice, dot }: VoiceDot) =>
    openDot(voice, dot),
  )
  // The open voice goes with the lanes it is open in, so nothing goes on
  // ringing its dot's notes in the roll.
  useEffect(() => () => setSelectedDot(null), [setSelectedDot])
  // Closing hands the keyboard back to the dot that was selected, in its
  // pip row, rather than to nothing as the strip it may be in goes.
  const close = () => {
    if (selectedDot === null) {
      return
    }
    dotButton(selectedDot.voice, selectedDot.dot)?.focus({
      preventScroll: true,
    })
    setSelectedDot(null)
  }
  // Escape closes the open voice — unless it is closing something of its
  // own first, or leaving a field it was typing in.
  const closeRef = useRef(close)
  closeRef.current = close
  const open = selectedDot !== null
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
      closeRef.current()
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [open])
  // In the open voice the arrows move the selection from dot to dot, round
  // the pattern's sixteen, and Home and End to its first and last.
  const onDotKey = (
    event: ReactKeyboardEvent<HTMLElement>,
    voice: VoiceIndex,
    dot: number,
  ) => {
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
    if (next === null || selectedDot?.voice !== voice) {
      return
    }
    event.preventDefault()
    openDot(voice, next)
    dotButton(voice, next)?.focus()
  }

  // Mute and solo are the voices' own Enable settings: a muted voice is one
  // switched off, and a soloed voice the only one on.
  const enabled = voices.map((voice) => voice.enabled)
  const soloed = (voice: VoiceIndex) =>
    enabled.every((on, index) => on === (index === voice))
  const [soloRestore, setSoloRestore] = useSoloRestore()
  const mute = (voice: VoiceIndex) =>
    editVoice(voice, { enabled: !enabled[voice] })
  // Soloing switches the others off, remembering which were on; soloing
  // another voice from a solo keeps what was on before the first. Un-soloing
  // switches them back on, or, with nothing remembered — a solo made by
  // hand, or before a reload — every voice.
  const solo = (voice: VoiceIndex) => {
    if (soloed(voice)) {
      const before =
        soloRestore?.voice === voice
          ? soloRestore.enabled
          : enabled.map(() => true)
      editVoicesEnabled(before.map((on, index) => on || index === voice))
      setSoloRestore(null)
      return
    }
    const other = VOICES.find(soloed)
    setSoloRestore({
      voice,
      enabled:
        other !== undefined && soloRestore?.voice === other
          ? soloRestore.enabled
          : enabled,
    })
    editVoicesEnabled(enabled.map((_, index) => index === voice))
  }

  return (
    <section
      ref={lanes}
      aria-label={localized["sequencer-voice-patterns"]}
      aria-busy={preview.status === "pending"}
      // under the step editor, whose bottom edge is the lanes' top
      className="@container"
    >
      {/* the lanes' own header, in the same columns as the lanes */}
      <div
        className={cn(
          "grid h-7 items-center border-b border-divider",
          LANE_COLUMNS,
        )}
      >
        <span className="truncate pl-3 text-tiny font-semibold uppercase tracking-[0.06em] text-fg-tertiary">
          <Localized name="sequencer-voice-patterns" />
        </span>
        <div className="col-span-2 flex min-w-0 items-center gap-1 pr-1 pl-2">
          <span className="min-w-0 flex-1 truncate text-tiny text-fg-tertiary">
            {preview.status === undefined ? (
              <Localized name="sequencer-dot-hint" />
            ) : (
              localized[
                preview.status === "pending"
                  ? "sequencer-preview-pending"
                  : "sequencer-preview-unavailable"
              ]
            )}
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
        // The dots the voice reaches while the sequencer sits on one step:
        // from the dot it is on when the step playing sounds, or stopped,
        // from the one it will have come round to by the step in the editor.
        const { reach, patternLength, cycles } = landings[voiceIndex]
        const runs = bands(
          (voiceDots ?? preview.voiceDots)[voiceIndex] ?? 0,
          reach,
          patternLength,
        )
        const reached = (dotIndex: number) =>
          runs.some(
            ([first, count]) => dotIndex >= first && dotIndex < first + count,
          )
        const pointedDot = pointedIn(voiceIndex)
        const opened = selectedDot?.voice === voiceIndex ? selectedDot : null
        return (
          <VoiceLane
            key={voiceIndex}
            voiceIndex={voiceIndex}
            voice={voice}
            selected={voiceIndex === selected}
            reach={reach}
            runs={runs}
            cycles={cycles}
            soloed={soloed(voiceIndex)}
            pointedDot={pointedDot}
            open={
              opened === null
                ? null
                : {
                    summary: format("sequencer-voice-summary", {
                      pace: PACE_LABELS[voice.pace],
                      length: voice.patternLength,
                      rule: localized[`sequencer-rule-${voice.rule}`],
                      cycles: cycles.shown,
                    }),
                    options: (
                      <DotOptions
                        voiceIndex={voiceIndex}
                        dotIndex={opened.dot}
                        dot={voice.pattern[opened.dot]}
                      />
                    ),
                    onClose: close,
                  }
            }
            // selects the voice, and opens it on the dot it last had, or
            // closes it again, as its expanded state says
            onSelect={(index) => {
              if (selectedDot?.voice === index) {
                setSelected(index)
                setSelectedDot(null)
              } else {
                openDot(index, lastDots.current[index] ?? 0)
              }
            }}
            onMute={mute}
            onSolo={solo}
          >
            {voice.pattern.map((dot, dotIndex) => {
              // a velocity landing on an accent's shows as that accent
              const accent = shownAccent(voice.velocity, accentAmount, dot)
              const collided =
                collisionsAt.get(`${voiceIndex}:${dotIndex}`) ?? []
              const state = dotState({
                on: dot.on,
                probability: dot.probability,
                accent,
                ratchet: dot.ratchet,
                condition: dot.condition !== "always",
                selected: opened?.dot === dotIndex,
                beyond: dotIndex >= voice.patternLength,
                pointed: pointedDot === dotIndex,
              })
              return (
                <PatternDot
                  // biome-ignore lint/suspicious/noArrayIndexKey: a dot's index is its position in the pattern
                  key={dotIndex}
                  state={state}
                  size={opened === null ? "pip" : "big"}
                  // numbered in the open voice
                  index={opened === null ? undefined : dotIndex}
                  // over the band and the joins, and held without the
                  // page's own long-press menu or selecting text; a big
                  // dot shrinks to keep clear of its neighbours where the
                  // columns are narrow
                  className={cn(
                    "z-[2] select-none [-webkit-touch-callout:none]",
                    opened !== null &&
                      "aspect-square h-auto max-w-[calc(100%-4px)]",
                  )}
                  collisions={collided.map((index) => ({
                    index,
                    bouncing: bouncing.has(index),
                  }))}
                  aria-label={format("sequencer-voice-dot-of", {
                    voice: voiceIndex + 1,
                    dot: dotIndex + 1,
                  })}
                  data-dot-of={`${voiceIndex}:${dotIndex}`}
                  data-reached={reached(dotIndex)}
                  data-articulation={dot.articulation}
                  data-velocity={playedVelocity(
                    voice.velocity,
                    accentAmount,
                    dot,
                  )}
                  data-collisions={
                    collided.length > 0 ? collided.join(" ") : undefined
                  }
                  style={{ gridRow: 1, gridColumn: dotIndex + 1 }}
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
                  {...longPress({ voice: voiceIndex, dot: dotIndex })}
                  onClick={() => {
                    togglePatternDot(voiceIndex, dotIndex)
                    focusVoice(voiceIndex)
                  }}
                  onKeyDown={(event) => onDotKey(event, voiceIndex, dotIndex)}
                  onMouseEnter={() =>
                    setHoveredDot({ voice: voiceIndex, dot: dotIndex })
                  }
                  onMouseLeave={() => setHoveredDot(null)}
                  // the dot's options, in its voice opened, as a
                  // long-press opens them; the menu key does it too
                  onContextMenu={(event) => {
                    event.preventDefault()
                    openDot(voiceIndex, dotIndex)
                  }}
                >
                  <DotPlayhead voice={voiceIndex} dot={dotIndex} />
                </PatternDot>
              )
            })}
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
 * again leaves the marks be.
 */
const DotPlayhead: FC<{ voice: VoiceIndex; dot: number }> = memo(
  ({ voice, dot }) => {
    const { player } = useStores()
    const playing = useMobxSelector(
      () => player.playingDots?.[voice] === dot,
      [player, voice, dot],
    )
    return playing ? <PatternDotPlayhead /> : null
  },
)
