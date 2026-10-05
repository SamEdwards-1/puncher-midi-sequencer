import { Fragment, useId, useLayoutEffect, useRef, useState } from "react"
import { bandBeats, rulerMarks } from "../components/StepEditor/rulerView"
import { ComboBox } from "../components/ui/ComboBox"

const TOTAL_BEATS = 64
const KEY_WIDTH = 35
const RULER_HEIGHT = 24
const ROW_HEIGHT = 24
const rows = ["C4", "B3", "A♯3", "A3", "G♯3", "G3"]
const height = RULER_HEIGHT + rows.length * ROW_HEIGHT
const noteStarts = Array.from({ length: TOTAL_BEATS * 4 }, (_, i) => i / 4)

const beatLabel = (beats: number) =>
  beats >= 4
    ? `${beats / 4} ${beats === 4 ? "bar" : "bars"}`
    : `${beats === 0.25 ? "¼" : beats === 0.5 ? "½" : beats} ${beats <= 1 ? "beat" : "beats"}`

/** Catalog specimen, using the production ruler's zoom-dependent band spacing. */
export function PianoRollPreview({
  visibleBeats = 4,
}: {
  visibleBeats?: number
}) {
  const svg = useRef<SVGSVGElement>(null)
  const clipId = useId()
  const [width, setWidth] = useState(640)
  useLayoutEffect(() => {
    const element = svg.current
    if (!element) return
    const measure = () => {
      const measured = element.getBoundingClientRect().width
      if (measured > 0) setWidth(measured)
    }
    measure()
    if (typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const beats = Math.max(0.5, Math.min(TOTAL_BEATS, visibleBeats))
  const view = { start: 0, end: beats / TOTAL_BEATS }
  const plotWidth = Math.max(1, width - KEY_WIDTH)
  const perBeat = plotWidth / beats
  const band = bandBeats(view, TOTAL_BEATS, plotWidth)
  const bands = Array.from(
    { length: Math.ceil(beats / band) },
    (_, i) => i,
  ).filter((i) => i % 2 === 1)
  const { marks } = rulerMarks(view, TOTAL_BEATS, plotWidth)
  // Match the production roll: thin subdivisions give way to beats, then bars.
  const gridBeats = perBeat * 0.25 >= 8 ? 0.25 : perBeat >= 8 ? 1 : 4
  const lines = Array.from(
    { length: Math.ceil(beats / gridBeats) },
    (_, i) => i * gridBeats,
  )
  const x = (beat: number) => KEY_WIDTH + beat * perBeat

  return (
    <div className="ds-roll-preview">
      <p className="ds-mini-label" aria-live="polite">
        {beatLabel(beats)} visible · tint every {beatLabel(band)}
      </p>
      <svg
        ref={svg}
        width="100%"
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`Piano roll, ${beatLabel(beats)} visible, alternating tint every ${beatLabel(band)}`}
        data-band-beats={band}
      >
        <title>Zoom-aware piano roll column tint</title>
        <defs>
          <clipPath id={clipId}>
            <rect
              x={KEY_WIDTH}
              y={RULER_HEIGHT}
              width={plotWidth}
              height={height - RULER_HEIGHT}
            />
          </clipPath>
        </defs>
        <rect
          width={width}
          height={height}
          fill="var(--midiseq-editor-background)"
        />
        {rows.map((note, row) => (
          <Fragment key={note}>
            <rect
              x={KEY_WIDTH}
              y={RULER_HEIGHT + row * ROW_HEIGHT}
              width={plotWidth}
              height={ROW_HEIGHT}
              fill={`var(--midiseq-roll-${note.includes("♯") ? "black" : "white"})`}
            />
            <rect
              y={RULER_HEIGHT + row * ROW_HEIGHT}
              width={KEY_WIDTH}
              height={ROW_HEIGHT}
              fill={`var(--midiseq-piano-${note.includes("♯") ? "black" : "white"})`}
              stroke="var(--midiseq-piano-edge)"
            />
            <text
              x={4}
              y={RULER_HEIGHT + row * ROW_HEIGHT + 16}
              fill="var(--midiseq-piano-label)"
              fontSize={9}
            >
              {note}
            </text>
          </Fragment>
        ))}
        <g clipPath={`url(#${clipId})`}>
          {/* Tint overlays both key-row colors, but stays below the grid and notes. */}
          {bands.map((index) => (
            <rect
              key={index}
              data-roll-band
              x={x(index * band)}
              y={RULER_HEIGHT}
              width={band * perBeat}
              height={height - RULER_HEIGHT}
              fill="var(--midiseq-roll-band)"
            />
          ))}
          {lines.map((beat) => (
            <line
              key={beat}
              x1={x(beat)}
              x2={x(beat)}
              y1={RULER_HEIGHT}
              y2={height}
              stroke={`var(--midiseq-editor-grid${Number.isInteger(beat) ? "" : "-secondary"})`}
            />
          ))}
          {rows.map((note, row) => (
            <g key={note}>
              <line
                x1={KEY_WIDTH}
                x2={width}
                y1={RULER_HEIGHT + row * ROW_HEIGHT}
                y2={RULER_HEIGHT + row * ROW_HEIGHT}
                stroke="var(--midiseq-editor-grid-secondary)"
              />
              {noteStarts
                .filter(
                  (beat) =>
                    beat < beats && (Math.round(beat * 4) + row * 3) % 7 === 0,
                )
                .map((beat) => (
                  <rect
                    key={beat}
                    x={x(beat) + 1}
                    y={RULER_HEIGHT + row * ROW_HEIGHT + 6}
                    width={Math.max(1, 0.4 * perBeat - 2)}
                    height={12}
                    rx={2}
                    fill={`var(--midiseq-voice-${row % 4})`}
                    fillOpacity="var(--midiseq-roll-note-opacity, 0.25)"
                  />
                ))}
            </g>
          ))}
        </g>
        <rect
          width={width}
          height={RULER_HEIGHT}
          fill="var(--midiseq-ruler-background)"
        />
        {marks
          .filter(({ beat }) => x(beat) < width - 16)
          .map(({ beat, label }) => (
            <text
              key={beat}
              x={x(beat) + 4}
              y={16}
              fill="var(--midiseq-ruler-label)"
              fontSize={10}
            >
              {label}
            </text>
          ))}
      </svg>
    </div>
  )
}

export function PianoRollDemo() {
  const [beats, setBeats] = useState(4)
  return (
    <section style={{ marginTop: 20 }} aria-label="Piano roll preview">
      <div className="ds-row">
        <span className="ds-mini-label">Piano roll zoom</span>
        <ComboBox
          aria-label="Piano roll zoom"
          value={beats}
          onChange={setBeats}
          options={[64, 16, 4, 1, 0.5].map((value) => ({
            value,
            label: `${beatLabel(value)} visible`,
          }))}
        />
      </div>
      <PianoRollPreview visibleBeats={beats} />
    </section>
  )
}
