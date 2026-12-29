/** biome-ignore-all lint/suspicious/noArrayIndexKey: Source step indices identify jump rules. */

import { useLocalization } from "../../../../localize/useLocalization"
import type { Mark } from "./metrics"
import type { Slot } from "./useWheelMotion"
export const zeroRadius = 80
export const ringSpacing = 24
export const position = ({ turn, offset }: Slot, radius: number, delta = 0) => {
  const angle = (turn + delta) * 2 * Math.PI - Math.PI / 2
  return [
    300 + offset + Math.cos(angle) * radius,
    300 + Math.sin(angle) * radius,
  ]
}
// The projected score uses grid order and the same scale as the real points.
// Jump rules show possible routes independently of which one playback takes.
export function WheelLinks({
  range,
  marks,
  selected,
  points,
  values,
  slots,
  projection,
}: {
  range: { start: number; end: number }
  marks: readonly Mark[]
  selected: number
  points: (number[] | null)[]
  values: (number | null)[]
  slots: Slot[]
  projection: number | null
}) {
  const text = useLocalization()
  const { start, end } = range
  const count = points.length
  const next = (end + 1) % values.length
  const value = values[next]
  const last = points[count - 1]
  const from = last ?? position(slots[count - 1], 186)
  const to = position(slots[0], projection ?? 186)
  const path =
    count === 1
      ? `M${from} C${from[0] + 32},${from[1] + 22} ${to[0] + 32},${to[1] - 22} ${to}`
      : count === 2
        ? `M${from} Q400,300 ${to}`
        : `M${from} L${to}`
  return (
    <>
      <g className="wheel-links" fill="none">
        {marks.slice(start, end + 1).map(({ source }, i) => {
          if (!source || source.to < start || source.to > end) return null
          const j = source.to - start
          const active = selected === start + i || selected === source.to
          const { curve, tail, tip, angle } = jumpCurve(
            i,
            j,
            slots,
            marks[source.to]?.source?.to === i + start,
          )
          return (
            <g
              key={i}
              data-jump-link={`${start + i + 1}-${source.to + 1}`}
              color={`var(--midiseq-jump-${source.colour})`}
              opacity={
                (active ? 1 : 0.65) *
                Math.min(slots[i].opacity, slots[j].opacity)
              }
            >
              <path
                d={curve}
                stroke="currentColor"
                strokeWidth={active ? 2.6 : 2}
              />
              <circle
                cx={tail[0]}
                cy={tail[1]}
                r="4"
                fill="var(--midiseq-background)"
                stroke="currentColor"
                strokeWidth="2"
              />
              <path
                transform={`translate(${tip}) rotate(${angle})`}
                d="M2 0 -10 -5 -8 0 -10 5 Z"
                fill="currentColor"
              />
            </g>
          )
        })}
      </g>
      <g
        data-continuation={next + 1}
        opacity={Math.min(slots[0].opacity, slots[count - 1].opacity)}
        fill="none"
        stroke="var(--midiseq-fg-secondary)"
        strokeWidth="2.5"
      >
        <title>
          {end + 1} → {next + 1} · {value ?? text["wheel-gap"]}
        </title>
        <path
          d={path}
          strokeDasharray="6 5"
          opacity={last && value != null ? 0.95 : 0.45}
        />
        {value != null ? (
          <circle
            cx={to[0]}
            cy={to[1]}
            r="10"
            fill="var(--midiseq-background)"
          />
        ) : (
          <path d={`M${to[0] - 5},${to[1] - 5}l10,10m-10,0l10,-10`} />
        )}
      </g>
    </>
  )
}

function jumpCurve(i: number, j: number, slots: Slot[], reciprocal: boolean) {
  const loop = i === j
  const source = slots[i],
    target = slots[j]
  const tail = position(source, 185, loop ? -0.012 : 0)
  const tip = position(target, 187, loop ? 0.012 : 0)
  const distance = Math.abs(source.turn - target.turn) % 1
  const separation = Math.min(distance, 1 - distance)
  // Pull short links inward. Bow long ones around the score in the hub.
  const radius = loop ? 136 : Math.min(148, 52 + separation * 280)
  const a = position(source, radius, loop ? -0.07 : 0)
  const b = position(target, radius, loop ? 0.07 : 0)
  if (!loop) {
    const mid = Math.cos(Math.PI * separation) * (46.5 + 0.75 * radius)
    const offset =
      reciprocal && i > j
        ? mid < 90
          ? -(mid + 64) / 0.75
          : -42
        : Math.max(0, (64 - mid) / 0.75)
    const delta = target.turn - source.turn
    const normal =
      Math.PI *
      (2 * source.turn +
        (Math.abs(delta) <= 0.5 ? delta : delta - Math.round(delta)))
    for (const p of [a, b]) {
      p[0] += Math.sin(normal) * offset
      p[1] -= Math.cos(normal) * offset
    }
  }
  const angle = (Math.atan2(tip[1] - b[1], tip[0] - b[0]) * 180) / Math.PI
  return { curve: `M${tail} C${a} ${b} ${tip}`, tail, tip, angle }
}
