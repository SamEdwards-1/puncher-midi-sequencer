import { chordOfNotes, gridWidth } from "@midiseq/core"
import { ReactNode, RefObject, useEffect, useMemo, useRef } from "react"
import { usePatch } from "../../../hooks/usePatch"
import { useFormat, useLocalization } from "../../../localize/useLocalization"
import { ToolbarButton } from "../../ui/Button"
import { PlayIcon } from "../../ui/mdi"
import { IntervalDetail, IntervalRadar, sameIntervals } from "./IntervalRadar"
import { intervalScale } from "./intervals"
import { MorphPanel } from "./MorphPanel"
import { MotionRadar } from "./MotionRadar"
import { PitchDetail, PitchRadar } from "./PitchRadar"
import { useMorph } from "./useMorph"
import { useRadarAudition } from "./useRadarAudition"
import "./radar.css"

import {
  contextFor,
  displayScore,
  type Mark,
  type WheelTab,
} from "./shared/metrics"
import { wheelTab } from "./shared/tabs"
export type Lens = "pitch" | "interval" | WheelTab["id"]

export interface RadarContent {
  name: string
  match: boolean
  graphic: ReactNode
  auditionPad?: () => void
}

interface Props {
  marks: readonly Mark[]
  selected: number
  pageStep: number
  playing: number | null
  busy: boolean
  lens: Lens
  panelId: string
  fifths: boolean
  onFifths: (value: boolean) => void
  onSelect: (index: number) => void
  grid: RefObject<HTMLDivElement | null>
  renderStep: (index: number, content?: RadarContent) => ReactNode
}

export function RadarView({
  marks,
  selected,
  pageStep,
  playing,
  busy,
  lens,
  panelId,
  fifths,
  onFifths,
  onSelect,
  grid,
  renderStep,
}: Props) {
  const localized = useLocalization()
  const format = useFormat()
  const patch = usePatch()
  const tab = wheelTab(lens)
  const editor = useMorph(patch, selected, tab, busy)
  const { successor } = editor.context
  const Detail = editor.metric.Detail
  const { steps } = editor
  const previous = steps[(selected + steps.length - 1) % steps.length]
  const notes = steps[selected]
  const scale = patch.scale
  // The original list already excludes hidden steps, rests and skips.
  // The wheel wraps in both directions. Intervals stops at the grid edges.
  const { original } = editor
  const context = useMemo(() => {
    const order = [selected]
    const before = tab
      ? (selected + original.length - 1) % original.length
      : selected - 1
    const after = tab ? successor : selected + 1
    if (before !== selected && original[before]?.length) order.unshift(before)
    if (after !== selected && original[after]?.length) order.push(after)
    return order
  }, [original, selected, tab, successor])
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
  const onHear = editor.active ? () => audition.play() : null
  const columns = gridWidth(patch.size)
  const rows = Math.ceil(steps.length / columns)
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
    <div
      className="radar-view"
      data-lens={lens}
      data-wheel={!!tab}
      role="tabpanel"
      id={panelId}
      aria-labelledby={`${panelId}-${lens}`}
    >
      <div className="radar-layout">
        {tab ? (
          <div ref={grid} className="radar-orbit">
            <MotionRadar
              marks={marks}
              editor={editor}
              steps={steps}
              pageStep={pageStep}
              selected={selected}
              playing={playing}
              onSelect={onSelect}
              renderStep={pad}
            >
              {(range) => (
                <>
                  <MorphPanel
                    editor={editor}
                    selected={selected}
                    onHear={onHear}
                  />
                  <div className="wheel-inspector">
                    {tab.id !== "harmony" && (
                      <p className="wheel-reading">
                        {format("wheel-reading", {
                          metric: localized[editor.metric.label],
                          inner: displayScore(editor.metric, editor.floor),
                          outer: displayScore(
                            editor.metric,
                            editor.floor + 4 * editor.ring,
                          ),
                        })}
                      </p>
                    )}
                    <Detail
                      {...editor.context}
                      range={range}
                      comparingJump={editor.comparingJump}
                      metric={editor.metric}
                      ring={editor.ring}
                      locks={editor.locks}
                      original={original[selected]}
                      value={editor.metric.score(
                        contextFor(steps, selected, editor.candidate),
                      )}
                    />
                  </div>
                </>
              )}
            </MotionRadar>
          </div>
        ) : (
          <div
            ref={grid}
            dir="ltr"
            className="radar-pads"
            style={{
              gridTemplateColumns: `repeat(${columns}, minmax(0,1fr))`,
              gridAutoRows: `clamp(2.75rem, calc((var(--radar-height) + var(--pad-gap)) / ${rows} - var(--pad-gap)), 5.25rem)`,
              maxWidth: `${columns * 8.25}rem`,
            }}
          >
            {steps.map((_, i) => pad(i))}
          </div>
        )}
        {!tab && (
          <>
            <div className="radar-heading flex min-w-0 flex-wrap items-center gap-strip">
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
    </div>
  )
}
