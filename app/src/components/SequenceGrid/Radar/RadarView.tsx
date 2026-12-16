import { chordOfNotes, gridWidth } from "@midiseq/core"
import { ReactNode, RefObject, useEffect, useMemo, useRef } from "react"
import { usePatch } from "../../../hooks/usePatch"
import { useFormat, useLocalization } from "../../../localize/useLocalization"
import { Choices } from "../../Strip/Strip"
import { ToolbarButton } from "../../ui/Button"
import { PlayIcon } from "../../ui/mdi"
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
  auditionPad?: () => void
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
  // The original list already excludes hidden steps, rests and skips.
  // Only the incoming Voice leading comparison wraps at the grid boundary.
  const { original } = editor
  const context = useMemo(() => {
    const order = [selected]
    if (lens === "motion") {
      order.unshift((selected + original.length - 1) % original.length)
    } else if (original[selected - 1]?.length) {
      order.unshift(selected - 1)
    }
    if (original[selected + 1]?.length) order.push(selected + 1)
    return order
  }, [original, selected, lens])
  const intervals = lens === "interval" && !busy
  const audition = useRadarAudition(
    editor.active ? editor.candidate : intervals ? patch : null,
    context,
  )
  // A newly clicked pad needs its own context after selection commits.
  const pendingPad = useRef<number | null>(null)
  const auditionPad = (index: number) => {
    if (index === selected) audition.play(context.indexOf(selected))
    else pendingPad.current = index
  }
  useEffect(() => {
    if (intervals && pendingPad.current === selected)
      audition.play(context.indexOf(selected))
    pendingPad.current = null
  }, [intervals, selected, audition, context])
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
    return renderStep(index, {
      name,
      match,
      graphic,
      auditionPad:
        intervals && steps[index + 1]?.length
          ? () => auditionPad(index)
          : undefined,
    })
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
                <div className="mb-strip flex flex-wrap items-center gap-strip">
                  <span className="text-small text-fg-secondary">
                    {format("sequencer-step-number", {
                      step: String(selected + 1).padStart(2, "0"),
                    })}
                  </span>
                  <strong className="text-lg" dir="auto">
                    {chordOfNotes(notes)?.name ??
                      localized["sequencer-step-chord-none"]}
                  </strong>
                  {lens === "interval" && (
                    <ToolbarButton
                      className="ms-auto"
                      type="button"
                      disabled={!intervals || !notes.length}
                      onClick={() => audition.play()}
                    >
                      <PlayIcon size={16} />
                      {localized["motion-hear"]}
                    </ToolbarButton>
                  )}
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
