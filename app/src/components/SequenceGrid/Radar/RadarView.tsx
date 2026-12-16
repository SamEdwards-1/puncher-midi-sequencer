import { chordOfNotes, gridWidth, stepCount } from "@midiseq/core"
import { ReactNode, RefObject, useEffect, useMemo, useRef } from "react"
import { usePatch } from "../../../hooks/usePatch"
import { useStores } from "../../../hooks/useStores"
import { useFormat, useLocalization } from "../../../localize/useLocalization"
import { Choices } from "../../Strip/Strip"
import { IntervalDetail, IntervalRadar, sameIntervals } from "./IntervalRadar"
import { MotionDetail, MotionRadar } from "./MotionRadar"
import { PitchDetail, PitchRadar } from "./PitchRadar"
import "./radar.css"

export type Lens = "pitch" | "interval" | "motion"

export interface RadarContent {
  name: string
  match: boolean
  graphic: ReactNode
}

interface Props {
  selected: number
  playing: number | null
  busy: boolean
  lens: Lens
  onLens: (lens: Lens) => void
  fifths: boolean
  onFifths: (value: boolean) => void
  onSelect: (index: number) => void
  grid: RefObject<HTMLDivElement | null>
  renderStep: (index: number, content?: RadarContent) => ReactNode
}

// Preview a pair using the current patch as a candidate. The candidate route
// produces a preview synchronously, so we can recognize it if another step,
// Stop or the transport takes over before the second note is due.
function useHearChange(selected: number, enabled: boolean) {
  const { player, recorder, sequencerStore } = useStores()
  const patch = usePatch()
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const owned = useRef<typeof player.preview>(null)
  useEffect(() => {
    if (!enabled) return
    const from = selected
    return () => {
      clearTimeout(timer.current)
      if (
        owned.current &&
        player.preview === owned.current &&
        !player.isPlaying &&
        (owned.current.step === from ||
          owned.current.step ===
            (from + stepCount(patch.size) - 1) % stepCount(patch.size))
      )
        player.stopPreview()
      owned.current = null
    }
  }, [enabled, selected, patch, player])
  if (!enabled) return null
  return () => {
    if (player.isPlaying || recorder.isRecording) return
    clearTimeout(timer.current)
    player.previewStep(
      (selected + stepCount(patch.size) - 1) % stepCount(patch.size),
      patch,
    )
    const first = player.preview
    owned.current = first
    if (!first) return
    timer.current = setTimeout(() => {
      if (
        player.isPlaying ||
        recorder.isRecording ||
        player.preview !== first ||
        sequencerStore.patch !== patch
      )
        return
      player.previewStep(selected, patch)
      owned.current = player.preview
    }, first.msPerBeat * first.lengthBeats)
  }
}

export function RadarView({
  selected,
  playing,
  busy,
  lens,
  onLens,
  fifths,
  onFifths,
  onSelect,
  grid,
  renderStep,
}: Props) {
  const localized = useLocalization()
  const format = useFormat()
  const patch = usePatch()
  const steps = useMemo(
    () =>
      patch.steps
        .slice(0, stepCount(patch.size))
        .map((step) => (step.state === "normal" ? step.notes : [])),
    [patch.steps, patch.size],
  )
  const previous = steps[(selected + steps.length - 1) % steps.length]
  const notes = steps[selected]
  const scale = patch.scale
  const onHear = useHearChange(selected, lens === "motion" && !busy)
  const columns = gridWidth(patch.size)
  const pad = (index: number) => {
    const pitches = steps[index]
    const name = chordOfNotes(pitches)?.name
    if (!name) return renderStep(index)
    const match =
      lens === "interval" && index !== selected && sameIntervals(notes, pitches)
    const graphic =
      lens === "pitch" ? (
        <PitchRadar notes={pitches} scale={scale} fifths={fifths} />
      ) : lens === "interval" ? (
        <IntervalRadar notes={pitches} steps={steps} />
      ) : null
    return renderStep(index, { name, match, graphic })
  }

  return (
    <div className="radar-view" data-lens={lens}>
      <div className="flex justify-center pb-panel">
        <Choices<Lens>
          label={localized["sequencer-radar"]}
          value={lens}
          onPick={onLens}
          options={[
            { value: "pitch", text: localized["sequencer-radar-pitch"] },
            { value: "interval", text: localized["sequencer-radar-interval"] },
            { value: "motion", text: localized["sequencer-radar-motion"] },
          ]}
        />
      </div>
      <div className="radar-layout">
        <div
          ref={grid}
          dir="ltr"
          className={lens === "motion" ? "radar-orbit" : "radar-pads"}
          style={
            lens === "motion"
              ? undefined
              : {
                  gridTemplateColumns: `repeat(${columns}, minmax(0,1fr))`,
                  maxWidth: `${columns * 12}rem`,
                }
          }
        >
          {lens === "motion" ? (
            <MotionRadar
              steps={steps}
              selected={selected}
              playing={playing}
              onSelect={onSelect}
              renderStep={pad}
            />
          ) : (
            steps.map((_, i) => pad(i))
          )}
        </div>
        <div className="radar-detail">
          {lens === "motion" ? (
            <MotionDetail steps={steps} selected={selected} onHear={onHear} />
          ) : (
            <>
              <div className="mb-strip flex items-center gap-strip">
                <span className="text-small text-fg-secondary">
                  {format("sequencer-step-number", {
                    step: String(selected + 1).padStart(2, "0"),
                  })}
                </span>
                <strong className="text-lg" dir="auto">
                  {chordOfNotes(notes)?.name ??
                    localized["sequencer-step-chord-none"]}
                </strong>
              </div>
              {lens === "pitch" ? (
                <PitchDetail
                  notes={notes}
                  scale={scale}
                  fifths={fifths}
                  onFifths={onFifths}
                  previous={previous}
                />
              ) : (
                <IntervalDetail selected={selected} steps={steps} />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
