import {
  Accent,
  dotsPerStep,
  GM_PROGRAMS,
  MAX_PATTERN_LENGTH,
  modulatedVoice,
  NoteCollision,
  noteCollisions,
  noteNumberToName,
  PatternStepJSON,
  playedVelocity,
  shownAccent,
  stepPace,
  VOICE_RULES,
  VoiceIndex,
  VoiceSetting,
  viewIndex,
} from "@midiseq/core"
import ArrowCollapseDownIcon from "mdi-react/ArrowCollapseDownIcon"
import ArrowExpandUpIcon from "mdi-react/ArrowExpandUpIcon"
import ChevronRightIcon from "mdi-react/ChevronRightIcon"
import HeadphonesIcon from "mdi-react/HeadphonesIcon"
import LinkVariantIcon from "mdi-react/LinkVariantIcon"
import VolumeHighIcon from "mdi-react/VolumeHighIcon"
import VolumeOffIcon from "mdi-react/VolumeOffIcon"
import { comparer } from "mobx"
import { FC, memo, ReactNode, useMemo, useState } from "react"
import { usePatternFileActions } from "../../actions/file"
import { usePatchEditor } from "../../actions/patch"
import {
  dotState,
  PatternDot,
  PatternDotPlayhead,
} from "../../design-system/PatternDot"
import {
  VoiceNumber,
  voiceStyle,
} from "../../design-system/SequencerPrimitives"
import { useAccentAmount } from "../../hooks/useAccentAmount"
import { useActions } from "../../hooks/useActions"
import { useMobxGetter, useMobxSelector } from "../../hooks/useMobxSelector"
import { usePatchSelector } from "../../hooks/usePatch"
import {
  useHoveredDot,
  usePointedNoteDot,
  useSelectedLane,
  useSelectedStep,
  useSelectedVoice,
  useSoloRestore,
  useSyncInstruments,
} from "../../hooks/useSequencerView"
import { useStepPreview } from "../../hooks/useStepPreview"
import { useStores } from "../../hooks/useStores"
import {
  Format,
  Localized,
  useFormat,
  useLocalization,
} from "../../localize/useLocalization"
import { BUILTIN_OUTPUT } from "../../stores/MIDIDeviceStore"
import { conditionLabel } from "../Modulation/labels"
import { ModulatedField } from "../Modulation/ModulatedField"
import { FitSelect } from "../Scale/ScalePicker"
import { IconButton, IconToggleButton } from "../ui/Button"
import { ComboBox } from "../ui/ComboBox"
import { cn } from "../ui/cn"
import { Field, FieldGroup, Fields } from "../ui/Field"
import { PACE_OPTIONS } from "../ui/PaceIcon"
import { Panel, PanelHeader } from "../ui/Panel"
import { conditionPasses, passesText } from "../ui/PassDots"
import { Slider } from "../ui/Slider"
import { Stepper } from "../ui/Stepper"
import { Toggle } from "../ui/Toggle"
import { patternJoins } from "./joins"
import { StepOptions } from "./StepOptions"

const INSTRUMENT_OPTIONS = GM_PROGRAMS.map((label, value) => ({
  value,
  label,
}))

const TAB =
  "flex h-9 flex-1 items-center justify-center gap-[0.4rem] whitespace-nowrap border-b-[0.15rem] bg-transparent text-body hover:bg-highlight"

const VOICES: VoiceIndex[] = [0, 1, 2, 3]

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

// Points the `voice` colour at one voice's, for the element and whatever is
// inside it.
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

// `header` is left off when the panel sits under a tab that names it.
export const VoicePanel: FC<{ header?: boolean; className?: string }> = ({
  header = true,
  className = "border-l border-divider",
}) => {
  const voices = usePatchSelector((patch) => patch.voices)
  const [selected, setSelected] = useSelectedVoice()
  const { editVoice, editVoicesProgram } = usePatchEditor()
  const localized = useLocalization()
  const voice = voices[selected]
  // with Sync on, a voice's instrument is every voice's
  const [syncInstruments, setSyncInstruments] = useSyncInstruments()
  const setProgram = (program: number) =>
    syncInstruments
      ? editVoicesProgram(program)
      : editVoice(selected, { program })
  // An instrument only means something to the built-in synth: the voice
  // reaches it when it is one of the outputs, or the voice's own. Otherwise
  // it is shown but can't be changed.
  const { midiDeviceStore } = useStores()
  const outputNames = useMobxGetter(midiDeviceStore, "outputNames")
  // the built-in synth's tick among the outputs in MIDI settings
  const builtInOn = outputNames.all.includes(BUILTIN_OUTPUT)
  const playsBuiltIn =
    builtInOn || outputNames.voices[selected] === BUILTIN_OUTPUT
  // a setting of the voice's that a CC can drive
  const target = (setting: VoiceSetting) =>
    ({ kind: "voice", voice: selected, setting }) as const

  return (
    <Panel
      aria-label={localized["sequencer-voices"]}
      scrolls
      className={className}
    >
      {header && (
        <PanelHeader>
          <Localized name="sequencer-voices" />
        </PanelHeader>
      )}

      <div className="flex border-b border-divider">
        {VOICES.map((index) => (
          <button
            key={index}
            type="button"
            data-active={index === selected}
            data-enabled={voices[index].enabled}
            className={cn(
              TAB,
              index === selected
                ? "border-voice text-fg"
                : "border-transparent text-fg-secondary",
              !voices[index].enabled && "opacity-55",
            )}
            style={voiceStyle(index)}
            onClick={() => setSelected(index)}
          >
            {localized["sequencer-voice"]} <VoiceNumber voice={index} />
          </button>
        ))}
      </div>

      <Fields>
        <ModulatedField
          label={localized["sequencer-voice-enable"]}
          target={target("enabled")}
        >
          {(shown) => (
            <Toggle
              label={localized["sequencer-voice-enable"]}
              checked={shown(voice.enabled)}
              onChange={(enabled) => editVoice(selected, { enabled })}
            />
          )}
        </ModulatedField>

        <ModulatedField
          label={localized["sequencer-pace"]}
          target={target("pace")}
        >
          {(shown) => (
            <ComboBox
              value={shown(voice.pace)}
              options={PACE_OPTIONS}
              onChange={(pace) => editVoice(selected, { pace })}
            />
          )}
        </ModulatedField>

        <ModulatedField
          label={localized["sequencer-voice-length"]}
          target={target("length")}
        >
          {(shown) => (
            <Slider
              min={10}
              max={100}
              step={5}
              value={Math.round(shown(voice.length) * 100)}
              aria-label={localized["sequencer-voice-length"]}
              onChange={(event) =>
                editVoice(
                  selected,
                  { length: Number(event.target.value) / 100 },
                  `length-${selected}`,
                )
              }
            />
          )}
        </ModulatedField>

        <ModulatedField
          label={localized["sequencer-voice-rule"]}
          target={target("rule")}
        >
          {(shown) => (
            <ComboBox
              value={shown(voice.rule)}
              options={VOICE_RULES.map((rule) => ({
                value: rule,
                label: localized[`sequencer-rule-${rule}`],
              }))}
              onChange={(rule) => editVoice(selected, { rule })}
            />
          )}
        </ModulatedField>

        <FieldGroup>
          <ModulatedField
            label={localized["sequencer-transpose-amt"]}
            target={target("transposeAmt")}
          >
            {(shown) => (
              <Stepper
                label={localized["sequencer-transpose-amt"]}
                value={shown(voice.transposeAmt)}
                min={-24}
                max={24}
                onChange={(transposeAmt) =>
                  editVoice(selected, { transposeAmt }, `transpose-${selected}`)
                }
              />
            )}
          </ModulatedField>

          <ModulatedField
            label={localized["sequencer-transpose-fit"]}
            target={target("transposeFit")}
          >
            {(shown) => (
              <FitSelect
                value={shown(voice.transposeFit)}
                onChange={(transposeFit) =>
                  editVoice(selected, { transposeFit })
                }
              />
            )}
          </ModulatedField>
        </FieldGroup>

        <Field label={localized["sequencer-voice-velocity"]}>
          <Stepper
            label={localized["sequencer-voice-velocity"]}
            value={voice.velocity}
            min={1}
            max={127}
            onChange={(velocity) =>
              editVoice(selected, { velocity }, `velocity-${selected}`)
            }
          />
        </Field>

        <ModulatedField
          label={localized["sequencer-voice-channel"]}
          target={target("channel")}
        >
          {(shown) => (
            <Stepper
              label={localized["sequencer-voice-channel"]}
              value={shown(voice.channel)}
              min={1}
              max={16}
              onChange={(channel) =>
                editVoice(selected, { channel }, `channel-${selected}`)
              }
            />
          )}
        </ModulatedField>

        <ModulatedField
          label={localized["sequencer-voice-instrument"]}
          target={target("program")}
        >
          {(shown) => (
            <div className="flex min-w-0 items-center gap-1">
              <div className="grid min-w-0 flex-1">
                <ComboBox
                  value={shown(voice.program)}
                  options={INSTRUMENT_OPTIONS}
                  // muted, it has nothing to play the instrument
                  disabled={!playsBuiltIn}
                  onChange={setProgram}
                />
              </div>
              <IconButton
                aria-label={localized["sequencer-voice-sync-instruments"]}
                aria-pressed={syncInstruments}
                title={localized["sequencer-voice-sync-instruments"]}
                active={syncInstruments}
                disabled={!playsBuiltIn}
                onClick={() => {
                  // turned on, the voices take this one's instrument
                  if (
                    !syncInstruments &&
                    voices.some((each) => each.program !== voice.program)
                  ) {
                    editVoicesProgram(voice.program)
                  }
                  setSyncInstruments(!syncInstruments)
                }}
              >
                <LinkVariantIcon size={16} />
              </IconButton>
              <IconButton
                aria-label={localized["sequencer-synth-mute"]}
                aria-pressed={!builtInOn}
                title={localized["sequencer-synth-mute-hint"]}
                active={!builtInOn}
                onClick={() =>
                  midiDeviceStore.toggleOutput(BUILTIN_OUTPUT, !builtInOn)
                }
              >
                {builtInOn ? (
                  <VolumeHighIcon size={16} />
                ) : (
                  <VolumeOffIcon size={16} />
                )}
              </IconButton>
            </div>
          )}
        </ModulatedField>

        <ModulatedField
          label={localized["sequencer-voice-pattern-length"]}
          target={target("patternLength")}
        >
          {(shown) => (
            <Stepper
              label={localized["sequencer-voice-pattern-length"]}
              value={shown(voice.patternLength)}
              min={1}
              max={MAX_PATTERN_LENGTH}
              onChange={(patternLength) =>
                editVoice(selected, { patternLength }, `pattern-${selected}`)
              }
            />
          )}
        </ModulatedField>
      </Fields>

      <Patterns selected={selected} onSelect={setSelected} />
    </Panel>
  )
}

/**
 * The runs of dots `reach` long from `start`, as [first, count] grid spans.
 * A run that passes the end of the pattern carries on from its first dot, as
 * the voice does, so it comes back as two.
 */
const bands = (
  start: number,
  reach: number,
  patternLength: number,
): [number, number][] => {
  const first = start % patternLength
  const beforeEnd = Math.min(reach, patternLength - first)
  return beforeEnd === reach
    ? [[first, reach]]
    : [
        [first, beforeEnd],
        [0, reach - beforeEnd],
      ]
}

/**
 * Every voice's pattern at once, one row each and every dot editable, so the
 * voices can be written against each other without flipping through tabs.
 * A row's number selects its voice for the fields above without touching the
 * pattern; editing one of its dots selects the voice as well.
 */
const Patterns: FC<{
  selected: VoiceIndex
  onSelect: (index: VoiceIndex) => void
}> = ({ selected, onSelect }) => {
  const voices = usePatchSelector((patch) => patch.voices)
  const size = usePatchSelector((patch) => patch.size)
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
  // The dots each voice reaches while the sequencer sits on that step, and
  // how many dots its pattern runs to there: the step may modulate its own
  // length, and the voice's pace and pattern, as it lands.
  const landings = usePatchSelector(
    (patch) =>
      VOICES.map((voice) => {
        const landed = modulatedVoice(patch, voice, bandStep, 0)
        return {
          reach: dotsPerStep(
            stepPace(patch, bandStep),
            landed.pace,
            landed.patternLength,
          ),
          patternLength: landed.patternLength,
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
  const isPointed = (voice: VoiceIndex, dot: number) =>
    pointedNoteDot?.voice === voice && pointedNoteDot.dot === dot

  // Editing a dot brings its voice up: its tab in the fields above, and its
  // Velocity tab in the step editor if a Velocity tab is what is open there.
  const focusVoice = (voice: VoiceIndex) => {
    onSelect(voice)
    setLane((lane) =>
      lane?.kind === "velocity" ? { kind: "velocity", voice } : lane,
    )
  }
  const { exportPatterns, importPatterns } = usePatternFileActions()
  const localized = useLocalization()
  const format = useFormat()
  const [options, setOptions] = useState<{
    voiceIndex: VoiceIndex
    dotIndex: number
    at: { x: number; y: number }
  } | null>(null)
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
      aria-label={localized["sequencer-voice-patterns"]}
      aria-busy={preview.status === "pending"}
      // 0.75rem each side, the right less the panel's scrollbar, though
      // never less than the 0.25rem a band hangs past its dots
      className="flex flex-col gap-[1.1rem] border-t border-divider pr-[max(0.25rem,calc(0.75rem-var(--scrollbar-gutter,0px)))] pt-3 pl-3"
    >
      {preview.status !== undefined && (
        <span className="text-small text-fg-tertiary">
          {
            localized[
              preview.status === "pending"
                ? "sequencer-preview-pending"
                : "sequencer-preview-unavailable"
            ]
          }
        </span>
      )}
      {VOICES.map((voiceIndex) => {
        const voice = voices[voiceIndex]
        // The dots the voice reaches while the sequencer sits on one step:
        // from the dot it is on when the step playing sounds, or stopped,
        // from the one it will have come round to by the step in the editor.
        const { reach, patternLength } = landings[voiceIndex]
        const runs = bands(
          (voiceDots ?? preview.voiceDots)[voiceIndex] ?? 0,
          reach,
          patternLength,
        )
        const reached = (dotIndex: number) =>
          runs.some(
            ([first, count]) => dotIndex >= first && dotIndex < first + count,
          )
        return (
          <fieldset
            key={voiceIndex}
            aria-label={format("sequencer-voice-pattern", {
              voice: voiceIndex + 1,
            })}
            aria-current={voiceIndex === selected}
            data-enabled={voice.enabled}
            data-reach={reach}
            className="m-0 flex min-w-0 flex-col gap-[0.6rem] border-0 px-0 py-[0.4rem]"
            style={voiceStyle(voiceIndex)}
          >
            <div
              className={cn(
                "flex min-w-0 items-center gap-2",
                !voice.enabled && "opacity-55",
              )}
            >
              <button
                type="button"
                aria-label={format("sequencer-voice-select", {
                  voice: voiceIndex + 1,
                })}
                aria-pressed={voiceIndex === selected}
                className="flex h-5 w-5 flex-none items-center justify-center rounded text-tiny text-voice hover:bg-highlight hover:brightness-125"
                onClick={() => onSelect(voiceIndex)}
              >
                {voiceIndex === selected ? (
                  <ChevronRightIcon size={14} />
                ) : (
                  voiceIndex + 1
                )}
              </button>
              {/* dots fill the column, up to a size that still reads as a
                row of dots when the panel has the whole window */}
              <span className="grid flex-1 grid-cols-[repeat(16,minmax(0,1.75rem))] gap-[0.3rem]">
                {/* a band the pattern's end cuts in two is square where it
                    breaks off and where it carries on, round at its ends */}
                {runs.map(([first, count], run) => (
                  <span
                    key={first}
                    aria-hidden
                    data-band
                    data-cut={
                      runs.length === 1
                        ? undefined
                        : run === 0
                          ? "end"
                          : "start"
                    }
                    className={cn(
                      "-m-[0.25rem] border-[1.5px] border-theme",
                      runs.length === 1
                        ? "rounded-full"
                        : run === 0
                          ? "rounded-l-full"
                          : "rounded-r-full",
                    )}
                    style={{
                      gridRow: 1,
                      gridColumn: `${first + 1} / span ${count}`,
                    }}
                  />
                ))}
                {/* a hold or a tie, drawn into its dot from the one before,
                    behind them both: a bridge for a hold, a slur for a tie */}
                {patternJoins(voice.pattern, voice.patternLength).map(
                  ({ dot, articulation, from, cut }) => (
                    <span
                      key={`join-${dot}-${cut ?? "whole"}`}
                      aria-hidden
                      data-join={articulation}
                      data-cut={cut}
                      className={cn(
                        JOIN[articulation][cut ?? "whole"],
                        // dimmed with its dot
                        dot >= voice.patternLength &&
                          !isPointed(voiceIndex, dot)
                          ? "opacity-25"
                          : articulation === "hold" && "opacity-90",
                      )}
                      style={joinPlace(from, cut)}
                    />
                  ),
                )}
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
                    selected:
                      options?.voiceIndex === voiceIndex &&
                      options.dotIndex === dotIndex,
                    beyond: dotIndex >= voice.patternLength,
                    pointed: isPointed(voiceIndex, dotIndex),
                  })
                  return (
                    <PatternDot
                      // biome-ignore lint/suspicious/noArrayIndexKey: a dot's index is its position in the pattern
                      key={dotIndex}
                      state={state}
                      fluid
                      collisions={collided.map((index) => ({
                        index,
                        bouncing: bouncing.has(index),
                      }))}
                      aria-label={format("sequencer-voice-dot-of", {
                        voice: voiceIndex + 1,
                        dot: dotIndex + 1,
                      })}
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
                          describeCollision(
                            collisions[index],
                            voiceIndex,
                            format,
                          ),
                        ),
                      ]
                        .filter((part) => part !== "")
                        .join("\n")}
                      onClick={() => {
                        togglePatternDot(voiceIndex, dotIndex)
                        focusVoice(voiceIndex)
                      }}
                      onMouseEnter={() =>
                        setHoveredDot({ voice: voiceIndex, dot: dotIndex })
                      }
                      onMouseLeave={() => setHoveredDot(null)}
                      onContextMenu={(event) => {
                        event.preventDefault()
                        focusVoice(voiceIndex)
                        setOptions({
                          voiceIndex,
                          dotIndex,
                          at: { x: event.clientX, y: event.clientY },
                        })
                      }}
                    >
                      <DotPlayhead voice={voiceIndex} dot={dotIndex} />
                    </PatternDot>
                  )
                })}
              </span>
            </div>
            {/* under the dots, lined up with the first */}
            <VoiceButtons
              voice={voiceIndex}
              muted={!voice.enabled}
              soloed={soloed(voiceIndex)}
              onMute={mute}
              onSolo={solo}
            />
          </fieldset>
        )
      })}
      <div className="flex items-center gap-1 pt-1 pb-4 pl-1">
        <span className="flex-1 text-tiny text-fg-tertiary">
          <Localized name="sequencer-dot-hint" />
        </span>
        <PatternFileButton
          label={localized["sequencer-patterns-import"]}
          onClick={importPatterns}
        >
          <ArrowCollapseDownIcon size={16} />
        </PatternFileButton>
        <PatternFileButton
          label={localized["sequencer-patterns-export"]}
          onClick={exportPatterns}
        >
          <ArrowExpandUpIcon size={16} />
        </PatternFileButton>
      </div>

      {options !== null && (
        <StepOptions
          voiceIndex={options.voiceIndex}
          dotIndex={options.dotIndex}
          dot={voices[options.voiceIndex].pattern[options.dotIndex]}
          at={options.at}
          onClose={() => setOptions(null)}
        />
      )}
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

// A hold's bridge, low and solid, and a tie's slur, an arch over the gap;
// where the pattern's end cuts one in two, each half is square, or half the
// arch, where it breaks off and where it carries on.
const BRIDGE = "h-[0.3rem] self-center bg-voice"
const SLUR = "-mt-[0.2rem] h-[45%] self-start border-2 border-b-0 border-voice"
const JOIN = {
  hold: {
    whole: cn(BRIDGE, "rounded-full"),
    end: cn(BRIDGE, "rounded-l-full"),
    start: cn(BRIDGE, "rounded-r-full"),
  },
  tie: {
    whole: cn(SLUR, "rounded-[50%_50%_0_0/100%_100%_0_0]"),
    end: cn(SLUR, "rounded-tl-[100%] border-r-0"),
    start: cn(SLUR, "rounded-tr-[100%] border-l-0"),
  },
} as const

/**
 * Where a join sits in the row of dots: from the middle of its dot to the
 * middle of the next or, cut by the pattern's end, from the middle of the
 * last out past its edge as far as the gap between two dots, and in from
 * there to the middle of the first. A grid item's margins are shares of the
 * cells it spans, so a quarter of the two cells less the gap is half a dot.
 */
const joinPlace = (from: number, cut?: "end" | "start") =>
  cut === undefined
    ? {
        gridRow: 1,
        gridColumn: `${from + 1} / span 2`,
        marginInline: "calc((100% - 0.3rem) / 4)",
      }
    : {
        gridRow: 1,
        gridColumn: from + 1,
        marginLeft: cut === "end" ? "50%" : "-0.3rem",
        marginRight: cut === "end" ? "-0.3rem" : "50%",
      }

const VoiceButtons: FC<{
  voice: VoiceIndex
  muted: boolean
  soloed: boolean
  onMute: (voice: VoiceIndex) => void
  onSolo: (voice: VoiceIndex) => void
}> = ({ voice, muted, soloed, onMute, onSolo }) => {
  const localized = useLocalization()
  const format = useFormat()
  const buttons = [
    {
      label: localized["sequencer-voice-mute"],
      named: "sequencer-voice-mute-of" as const,
      on: muted,
      onClick: onMute,
      icon: <VolumeOffIcon size={16} aria-hidden="true" />,
    },
    {
      label: localized["sequencer-voice-solo"],
      named: "sequencer-voice-solo-of" as const,
      on: soloed,
      onClick: onSolo,
      icon: <HeadphonesIcon size={16} aria-hidden="true" />,
    },
  ]
  return (
    // the select button's width and the gap after it
    <div className="ml-7 flex self-start gap-1">
      {buttons.map(({ label, named, on, onClick, icon }) => (
        <IconToggleButton
          key={label}
          type="button"
          active={on}
          aria-pressed={on}
          aria-label={format(named, { voice: voice + 1 })}
          title={label}
          onClick={() => onClick(voice)}
        >
          {icon}
        </IconToggleButton>
      ))}
    </div>
  )
}

const PatternFileButton: FC<{
  label: string
  onClick: () => void
  children: ReactNode
}> = ({ label, onClick, children }) => (
  <IconButton aria-label={label} title={label} onClick={onClick}>
    {children}
  </IconButton>
)
