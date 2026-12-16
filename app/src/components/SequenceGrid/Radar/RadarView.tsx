import { chordOfNotes, gridWidth, stepCount } from "@midiseq/core"
import { ReactNode, RefObject, useMemo } from "react"
import { usePatch } from "../../../hooks/usePatch"
import { useFormat, useLocalization } from "../../../localize/useLocalization"
import { Choices } from "../../Strip/Strip"
import { IntervalDetail, IntervalRadar, sameIntervals } from "./IntervalRadar"
import { intervalScale } from "./intervals"
import { MorphPanel } from "./MorphPanel"
import { MotionDetail, MotionRadar } from "./MotionRadar"
import { PitchDetail, PitchRadar } from "./PitchRadar"
import { ScaleWheel } from "./ScaleWheel"
import { useMorph } from "./useMorph"
import { useRadarAudition } from "./useRadarAudition"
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
  const pair = useMemo(
    () => [
      (selected + stepCount(patch.size) - 1) % stepCount(patch.size),
      selected,
    ],
    [selected, patch.size],
  )
  const audition = useRadarAudition(
    editor.active ? editor.candidate : null,
    pair,
  )
  const onHear = editor.active
    ? (single = false) => audition.play(single ? 1 : 0)
    : null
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
