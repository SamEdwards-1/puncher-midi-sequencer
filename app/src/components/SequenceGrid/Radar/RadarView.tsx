import { chordOfNotes, gridWidth, PatchJSON, stepCount } from "@midiseq/core"
import { ReactNode, RefObject, useEffect, useMemo, useRef } from "react"
import { usePatch } from "../../../hooks/usePatch"
import { useStores } from "../../../hooks/useStores"
import { useFormat, useLocalization } from "../../../localize/useLocalization"
import { Choices } from "../../Strip/Strip"
import { IntervalDetail, IntervalRadar, sameIntervals } from "./IntervalRadar"
import { intervalScale } from "./intervals"
import { MorphPanel } from "./MorphPanel"
import { MotionDetail, MotionRadar } from "./MotionRadar"
import { PitchDetail, PitchRadar } from "./PitchRadar"
import { ScaleWheel } from "./ScaleWheel"
import { useMorph } from "./useMorph"
import "./radar.css"

export type Lens = "pitch" | "interval" | "motion" | "scale"

export interface RadarContent {
  name: string
  match: boolean
  graphic: ReactNode
}

interface Props {
  selected: number
  pageStep: number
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
function useHearChange(
  selected: number,
  enabled: boolean,
  candidate: PatchJSON,
) {
  const { player, recorder, sequencerStore } = useStores()
  const patch = usePatch()
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const owned = useRef<number | undefined>(undefined)
  // biome-ignore lint/correctness/useExhaustiveDependencies: A selection or patch change cancels the old pair.
  useEffect(() => {
    if (!enabled) return
    return () => {
      clearTimeout(timer.current)
      if (
        player.preview?.request === owned.current &&
        !player.isPlaying &&
        owned.current !== undefined
      )
        player.stopPreview()
      owned.current = undefined
    }
  }, [enabled, selected, patch, player, candidate])
  if (!enabled) return null
  return (single = false) => {
    if (player.isPlaying || recorder.isRecording) return
    clearTimeout(timer.current)
    const previous =
      (selected + stepCount(patch.size) - 1) % stepCount(patch.size)
    player.previewStep(single ? selected : previous, candidate)
    const first = player.preview
    owned.current = first?.request
    if (!first || single) return
    const advance = () => {
      const preview = player.preview
      if (
        player.isPlaying ||
        recorder.isRecording ||
        preview?.request !== first.request ||
        sequencerStore.patch !== patch
      )
        return
      // A stalled ticker can move the end of the first step after scheduling.
      const remaining = preview.end - performance.now()
      if (remaining > 0) {
        timer.current = setTimeout(advance, Math.ceil(remaining))
        return
      }
      player.previewStep(selected, candidate)
      owned.current = player.preview?.request
    }
    timer.current = setTimeout(advance, first.msPerBeat * first.lengthBeats)
  }
}

export function RadarView({
  selected,
  pageStep,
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
  const editor = useMorph(patch, selected, lens === "motion", busy)
  const { steps } = editor
  const previous = steps[(selected + steps.length - 1) % steps.length]
  const notes = steps[selected]
  const scale = patch.scale
  const onHear = useHearChange(selected, editor.active, editor.candidate)
  const columns = gridWidth(patch.size)
  const rings = useMemo(
    () => (lens === "interval" ? intervalScale(steps) : 1),
    [steps, lens],
  )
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
        <IntervalRadar notes={pitches} scale={rings} />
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
            { value: "scale", text: localized["wheel-title"] },
          ]}
        />
      </div>
      {lens === "scale" && (
        <ScaleWheel
          key={JSON.stringify(scale)}
          scale={scale}
          steps={steps}
          selected={selected}
          busy={busy}
          fifths={fifths}
          onFifths={onFifths}
        />
      )}
      <div
        className={lens === "scale" ? "wheel-grid mt-panel" : "radar-layout"}
      >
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
              editor={editor}
              steps={steps}
              pageStep={pageStep}
              selected={selected}
              playing={playing}
              onSelect={onSelect}
              renderStep={pad}
            />
          ) : (
            steps.map((_, i) => pad(i))
          )}
        </div>
        {lens !== "scale" && (
          <div className="radar-detail">
            {lens === "motion" ? (
              <>
                <MorphPanel
                  editor={editor}
                  selected={selected}
                  onHear={onHear}
                />
                <MotionDetail steps={steps} selected={selected} />
              </>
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
        )}
      </div>
    </div>
  )
}
