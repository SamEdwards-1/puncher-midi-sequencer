/** biome-ignore-all lint/suspicious/noArrayIndexKey: Grid slots and sorted voice ranks are stable identities, including repeated pitches. */

import { atom, useAtom } from "jotai"
import { ReactNode, useEffect, useRef, useState } from "react"
import { useMediaQuery } from "../../../hooks/useMediaQuery"
import { useFormat, useLocalization } from "../../../localize/useLocalization"
import { Button } from "../../ui/Button"
import { LabeledToggle } from "../../ui/Toggle"
import { type Option } from "./morph"
import { motionInto } from "./motion"
import {
  contextFor,
  displayScore,
  type Mark,
  type VisibleRange,
} from "./shared/metrics"
import { useStepWindow, WheelPages } from "./shared/StepWindow"
import { type Slot, useWheelMotion } from "./shared/useWheelMotion"
import {
  position,
  ringSpacing,
  WheelLinks,
  zeroRadius,
} from "./shared/WheelLinks"
import type { MorphEditor } from "./useMorph"
import { movement } from "./voiceLeading"
import "./motion.css"

export { MotionDetail } from "./voiceLeading/MotionDetail"

export type MotionRadarProps = {
  children?: (range: VisibleRange) => ReactNode
  marks?: readonly Mark[]
  editor?: MorphEditor
  steps: readonly (readonly number[])[]
  selected: number
  pageStep?: number
  playing: number | null
  renderStep: (index: number) => ReactNode
  onSelect: (index: number) => void
}

const showJumpChordsAtom = atom(false)
const stepNumber = (i: number) => String(i + 1).padStart(2, "0")
export const MotionRadar = ({
  marks = [],
  children,
  editor,
  steps,
  selected,
  pageStep = selected,
  playing,
  renderStep,
  onSelect,
}: MotionRadarProps) => {
  const text = useLocalization()
  const [showJumpChords, setShowJumpChords] = useAtom(showJumpChordsAtom)
  const format = useFormat()
  const range = useStepWindow(steps.length, pageStep, onSelect)
  const { start, end } = range
  const count = end - start + 1
  const metric = editor?.metric ?? movement
  const floor = editor?.floor ?? 0
  const values = steps.map((_, i) =>
    editor
      ? metric.score(contextFor(steps, i, editor.candidate))
      : (motionInto(steps, i)?.total ?? null),
  )
  const center = displayScore(metric, values[selected])
  const projected = (end + 1) % steps.length
  const ring =
    editor?.ring ??
    Math.max(1, Math.ceil(Math.max(0, ...values.map((v) => v ?? 0)) / 4))
  const ceiling = floor + 4 * ring
  // For small integer scales (Gravity 0–3), put a ring at each attainable score.
  const divisions = Math.min(4, Math.max(1, Math.ceil(ceiling - floor)))
  const radius = (value: number | null) =>
    value === null ? null : zeroRadius + (ringSpacing * (value - floor)) / ring
  const radii = values.slice(start, end + 1).map(radius)
  const pads = radii.map((_, i) => renderStep(start + i))
  const [grabbing, setGrabbing] = useState(false)
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)", false)
  const drag = useRef<{
    pointer: number
    index: number
    x: number
    y: number
    value: number
    last: Option
    options: Option[]
  } | null>(null)
  useEffect(() => {
    if (!editor?.active || drag.current?.index !== selected) {
      drag.current = null
      setGrabbing(false)
    }
  }, [editor?.active, selected])
  useEffect(() => {
    const endDrag = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        drag.current = null
        setGrabbing(false)
      }
    }
    window.addEventListener("keydown", endDrag)
    return () => window.removeEventListener("keydown", endDrag)
  }, [])
  return (
    <section
      className="motion-radar"
      aria-label={text[editor?.tab?.label ?? "motion-title"]}
    >
      <div className="motion-tools">
        {editor && (
          <fieldset
            aria-label={text[editor?.tab?.label ?? "motion-title"]}
            className="m-0 flex min-w-0 flex-wrap gap-strip border-0 p-0"
          >
            {editor.tab?.metrics.map((value) => (
              <Button
                key={value.id}
                size="pill"
                active={value === metric}
                aria-pressed={value === metric}
                onClick={() => {
                  if (value !== metric) editor.selectMetric(value.id)
                }}
              >
                {text[value.label]}
              </Button>
            ))}
          </fieldset>
        )}
        <LabeledToggle
          className="flex-row-reverse text-small"
          label={text["wheel-jump-chords"]}
          checked={showJumpChords}
          onChange={setShowJumpChords}
        />
      </div>
      <p className="sr-only">
        {text[metric.explanation]} {text["motion-grid-order"]}
      </p>
      <div className="wheel-column" dir="ltr">
        <div className="motion-orbit">
          <AnimatedOrbit
            target={{
              identities:
                editor?.candidate.steps.map((step) => step.notes) ?? steps,
              start,
              radii,
              projection: radius(values[projected]),
              metric: metric.id,
              direct: range.dragging || grabbing,
              reduced,
            }}
          >
            {({ slots, exits, projection }) => {
              const points = slots.map((s) =>
                s.radius === null ? null : position(s, s.radius),
              )
              return (
                <>
                  <svg
                    viewBox="0 0 600 600"
                    aria-hidden="true"
                    className="motion-chart"
                  >
                    {Array.from({ length: divisions + 1 }, (_, n) => (
                      <circle
                        key={n}
                        cx="300"
                        cy="300"
                        r={zeroRadius + (n * 4 * ringSpacing) / divisions}
                        className="motion-ring"
                      />
                    ))}
                    <WheelLinks
                      range={range}
                      marks={showJumpChords ? marks : []}
                      selected={selected}
                      points={points}
                      values={values}
                      slots={slots}
                      projection={projection}
                    />
                    {points.map((point, i) => {
                      const slot = slots[i]
                      const outer = position(slot, 186)
                      const next = points[(i + 1) % count]
                      const connect = i < count - 1
                      return (
                        <g key={slot.key}>
                          <line
                            x1={300 + slot.offset}
                            y1="300"
                            x2={outer[0]}
                            y2={outer[1]}
                            className="motion-ring"
                            style={{ opacity: 0.22 * slot.opacity }}
                          />
                          {point && next && connect && (
                            <path
                              d={`M${point[0]},${point[1]} L${next[0]},${next[1]}`}
                              className="motion-trace"
                              opacity={Math.min(
                                slot.opacity,
                                slots[i + 1].opacity,
                              )}
                            />
                          )}
                          {start + i === selected && (
                            <line
                              x1={300 + slot.offset}
                              y1="300"
                              x2={outer[0]}
                              y2={outer[1]}
                              className="motion-selected"
                            />
                          )}
                          {start + i === playing && (
                            <circle
                              className="motion-playing"
                              cx={outer[0]}
                              cy={outer[1]}
                              r={6}
                            />
                          )}
                          {point && (
                            <circle
                              opacity={slot.opacity}
                              cx={point[0]}
                              cy={point[1]}
                              r={start + i === selected ? 7 : 4}
                              className={
                                start + i === selected
                                  ? "motion-point motion-point-selected"
                                  : "motion-point"
                              }
                            />
                          )}
                          {!point && (
                            <path
                              d={`M${outer[0] - 4},${outer[1] - 4}l8,8m-8,0l8,-8`}
                              className="motion-gap"
                              opacity={slot.opacity}
                            />
                          )}
                        </g>
                      )
                    })}
                    <circle
                      cx="300"
                      cy="300"
                      r="27"
                      className="motion-center"
                    />
                    <text
                      x="300"
                      y="307"
                      textAnchor="middle"
                      className="motion-total"
                      style={{ fontSize: Math.min(22, 72 / center.length) }}
                    >
                      {center}
                    </text>
                    {editor?.active &&
                      editor.options[selected]?.map((o, i, stops) => {
                        const current = values[selected]
                        // Keep crowded octave and fractional choices off the selected ring.
                        const spacing = ringSpacing / ring
                        const nearest = Math.min(
                          o.value - (stops[i - 1]?.value ?? -Infinity),
                          (stops[i + 1]?.value ?? Infinity) - o.value,
                        )
                        const radius =
                          o.notes === editor.original[selected]
                            ? 6
                            : Math.min(3, (nearest * spacing) / 3)
                        if (
                          selected < start ||
                          selected >= start + count ||
                          current === null ||
                          Math.abs(o.value - current) * spacing < 9 + radius
                        )
                          return null
                        const [x, y] = position(
                          slots[selected - start],
                          zeroRadius + (ringSpacing * (o.value - floor)) / ring,
                        )
                        return (
                          <circle
                            key={o.value}
                            cx={x}
                            cy={y}
                            r={Math.max(1, radius)}
                            style={radius < 3 ? { strokeWidth: 1 } : undefined}
                            className="morph-stop"
                          />
                        )
                      })}
                  </svg>
                  {editor?.active &&
                    points.map((point, i) => {
                      const index = start + i
                      if (!point || !metric.candidates) return null
                      // Unselected fixed-scale points only need edits on pointer down.
                      if (
                        (index === selected || !metric.limits) &&
                        editor.options[index].length < 2
                      )
                        return null
                      return (
                        <div
                          key={index}
                          aria-hidden="true"
                          className="morph-hit"
                          style={{
                            left: `${point[0] / 6}%`,
                            top: `${point[1] / 6}%`,
                          }}
                          onPointerDown={(event) => {
                            if (event.button !== 0 || drag.current) return
                            const choices = editor.options[index]
                            const current = choices.find(
                              (o) => o.value === values[index],
                            )
                            if (index !== selected) onSelect(index)
                            if (!current || choices.length < 2) return
                            event.currentTarget.setPointerCapture(
                              event.pointerId,
                            )
                            setGrabbing(true)
                            drag.current = {
                              pointer: event.pointerId,
                              index,
                              x: event.clientX,
                              y: event.clientY,
                              value: current.value,
                              last: current,
                              options: choices,
                            }
                          }}
                          onPointerMove={(event) => {
                            const d = drag.current
                            if (
                              !d ||
                              d.pointer !== event.pointerId ||
                              d.index !== index ||
                              d.options !== editor.options[index] ||
                              selected !== index
                            )
                              return
                            const width =
                              event.currentTarget.parentElement?.getBoundingClientRect()
                                .width
                            if (!width) return
                            // Project the pointer delta onto this spoke only. Grabbing
                            // an edge of the hit area must not change the starting value.
                            const [x, y] = position(slots[i], 1)
                            const delta =
                              (event.clientX - d.x) * (x - 300) +
                              (event.clientY - d.y) * (y - 300)
                            const target =
                              d.value +
                              (((delta * 600) / width) * ring) / ringSpacing
                            const nearest = d.options.reduce((a, b) =>
                              Math.abs(b.value - target) <
                              Math.abs(a.value - target)
                                ? b
                                : a,
                            )
                            if (nearest === d.last) return
                            d.last = nearest
                            editor.preview(index, nearest)
                          }}
                          onPointerUp={(event) => {
                            if (drag.current?.pointer === event.pointerId) {
                              drag.current = null
                              setGrabbing(false)
                            }
                          }}
                          onLostPointerCapture={(event) => {
                            if (drag.current?.pointer === event.pointerId) {
                              drag.current = null
                              setGrabbing(false)
                              editor.cancel()
                            }
                          }}
                        />
                      )
                    })}
                  {exits.map((slot) => (
                    <div
                      className="motion-departure"
                      aria-hidden="true"
                      key={slot.key}
                      style={padStyle(slot)}
                    />
                  ))}
                  {slots.map((slot, i) => (
                    <div
                      key={start + i}
                      className="motion-pad"
                      style={padStyle(
                        slot,
                        start + i === selected || start + i === playing,
                      )}
                      data-selected={start + i === selected}
                      data-playing={start + i === playing}
                    >
                      {pads[i]}
                    </div>
                  ))}
                </>
              )
            }}
          </AnimatedOrbit>
        </div>
        <div className="polar-navigation">
          <WheelPages range={range} />
        </div>
      </div>
      <p className="sr-only">
        {metric === movement
          ? format("motion-rings", { count: ring })
          : `${(ceiling - floor) / divisions} ${text[metric.unit]} × ${divisions}`}
      </p>
      <ol className="sr-only">
        {radii.map((_, i) => (
          <li key={start + i}>
            {format("sequencer-step-number", { step: stepNumber(start + i) })} ·{" "}
            {text[metric.label]}{" "}
            {values[start + i] === null
              ? text["wheel-gap"]
              : `${displayScore(metric, values[start + i])} ${text[metric.unit]}`}
          </li>
        ))}
      </ol>
      <p className="sr-only">
        {end + 1} → {projected + 1} ·{" "}
        {values[projected] === null
          ? text["wheel-gap"]
          : displayScore(metric, values[projected])}
      </p>
      {children?.(range)}
    </section>
  )
}

// Keep the frame clock below scoring, candidate ranking and pad construction.
function AnimatedOrbit({
  target,
  children,
}: {
  target: Parameters<typeof useWheelMotion>[0]
  children: (frame: ReturnType<typeof useWheelMotion>) => ReactNode
}) {
  return children(useWheelMotion(target))
}
function padStyle(slot: Slot, emphasized = false) {
  const [x, y] = position(slot, 246)
  return {
    left: x / 6 + "%",
    top: y / 6 + "%",
    opacity: emphasized ? 1 : slot.opacity,
    transform:
      "translate(-50%, -50%) rotate(" +
      slot.tilt +
      "deg) scale(" +
      (emphasized ? 1 : slot.scale) +
      ")",
  }
}
