import {
  addEnvelope,
  createDefaultPatch,
  ModulationJSON,
  modulationCC,
  ScaleFit,
  ScaleJSON,
  setStepNotes,
} from "@midiseq/core"
import { describe, expect, it } from "vitest"
import {
  areaPath,
  cellAt,
  hitBar,
  hitPoint,
  hitSegment,
  hitVertex,
  isBlackKey,
  keyRange,
  linePath,
  Plot,
  patchNoteKeys,
  pianoRows,
  pointsWithin,
  stepCorners,
  timeAtX,
  toX,
  toY,
  valueAtY,
} from "./envelopeGeometry"

const C_MAJOR: ScaleJSON = {
  tonic: 0,
  name: "major",
  steps: [0, 2, 4, 5, 7, 9, 11],
  fit: "up",
}

// 100 by 127 inside a 10 pixel inset, so a unit of time or value is easy
const plot: Plot = { width: 120, height: 147, pad: 10 }
const ramp = [
  { time: 0.2, value: 27 },
  { time: 0.8, value: 127 },
]

describe("envelope geometry", () => {
  it("maps the step across and the CC value up, inside the inset", () => {
    expect(toX(plot, 0)).toBe(10)
    expect(toX(plot, 1)).toBe(110)
    expect(toY(plot, 127)).toBe(10)
    expect(toY(plot, 0)).toBe(137)
    expect(timeAtX(plot, toX(plot, 0.3))).toBeCloseTo(0.3)
    expect(valueAtY(plot, toY(plot, 90))).toBeCloseTo(90)
  })

  it("spreads the stretch zoomed in on across the plot", () => {
    const zoomed: Plot = { ...plot, view: { start: 0.25, end: 0.75 } }
    expect(toX(zoomed, 0.25)).toBe(10)
    expect(toX(zoomed, 0.5)).toBe(60)
    expect(toX(zoomed, 0.75)).toBe(110)
    expect(timeAtX(zoomed, 60)).toBeCloseTo(0.5)
    // what lies outside the view is still on the step
    expect(timeAtX(zoomed, 500)).toBe(1)
  })

  it("draws a stepped line flat to each point, then straight up or down", () => {
    // 27 from the step's start to the jump at 0.8, then 127 to the end
    expect(linePath(ramp, plot, "steps")).toBe(
      "M10,110 L30,110 L90,110 L90,10 L110,10",
    )
    // the jump's lower end gets a handle of its own, the 27's
    expect(stepCorners(ramp)).toEqual([{ time: 0.8, value: 27, index: 0 }])
  })

  it("finds a stepped line's flat stretches, each belonging to its point", () => {
    // the held 27, well after the slope would have left it
    expect(hitSegment(ramp, plot, toX(plot, 0.7), toY(plot, 27), "steps")).toBe(
      0,
    )
    expect(
      hitSegment(ramp, plot, toX(plot, 0.7), toY(plot, 27), "ramps"),
    ).toBeNull()
  })

  it("keeps a position outside the plot inside the step and the CC range", () => {
    expect(timeAtX(plot, -50)).toBe(0)
    expect(timeAtX(plot, 500)).toBe(1)
    expect(valueAtY(plot, -50)).toBe(127)
    expect(valueAtY(plot, 500)).toBe(0)
  })

  it("finds the point under the mouse, the later of two overlapping", () => {
    expect(hitPoint(ramp, plot, toX(plot, 0.2) + 3, toY(plot, 27))).toBe(0)
    expect(hitPoint(ramp, plot, toX(plot, 0.5), toY(plot, 77))).toBeNull()

    const stacked = [
      { time: 0.5, value: 60 },
      { time: 0.5, value: 60 },
    ]
    expect(hitPoint(stacked, plot, toX(plot, 0.5), toY(plot, 60))).toBe(1)
  })

  it("finds a vertex of the line as drawn, a stepped jump's corner too", () => {
    expect(hitVertex(ramp, plot, toX(plot, 0.8), toY(plot, 127))).toBe(1)
    // the jump's foot belongs to the 27 held up to it
    expect(hitVertex(ramp, plot, toX(plot, 0.8), toY(plot, 27), "steps")).toBe(
      0,
    )
    // a ramp has no corner there
    expect(hitVertex(ramp, plot, toX(plot, 0.8), toY(plot, 27))).toBeNull()
    // nor has a step that holds its value through a point
    const level = [
      { time: 0.2, value: 27 },
      { time: 0.8, value: 27 },
    ]
    expect(
      hitVertex(level, plot, toX(plot, 0.8) - 3, toY(plot, 27), "steps"),
    ).toBe(1)
  })

  it("finds the segment under the mouse, numbered as moveSegment counts", () => {
    // halfway along the slope
    expect(hitSegment(ramp, plot, toX(plot, 0.5), toY(plot, 77))).toBe(0)
    // the flat stretch into the first point, and out of the last
    expect(hitSegment(ramp, plot, toX(plot, 0.05), toY(plot, 27))).toBe(-1)
    expect(hitSegment(ramp, plot, toX(plot, 0.95), toY(plot, 127))).toBe(1)
    // and nothing well away from the line
    expect(hitSegment(ramp, plot, toX(plot, 0.5), toY(plot, 10))).toBeNull()
    expect(hitSegment([], plot, 50, 50)).toBeNull()
  })

  it("finds the note under the mouse, the later of two overlapping", () => {
    const bars = [
      { x: 10, y: 20, width: 40, height: 10 },
      { x: 30, y: 20, width: 40, height: 10 },
    ]
    expect(hitBar(bars, 15, 25)).toBe(0)
    // where they overlap, the one drawn on top
    expect(hitBar(bars, 40, 25)).toBe(1)
    // and nothing past their ends, or above or below them
    expect(hitBar(bars, 75, 25)).toBeNull()
    expect(hitBar(bars, 40, 35)).toBeNull()
    expect(hitBar([], 40, 25)).toBeNull()
  })

  it("reaches out from a note too short or thin to point at exactly", () => {
    // a pixel wide and two high, so it reaches 2.5 sideways and 2 up or down
    const sliver = [{ x: 50, y: 50, width: 1, height: 2 }]
    expect(hitBar(sliver, 50.5, 48)).toBe(0)
    expect(hitBar(sliver, 50.5, 47)).toBeNull()
    expect(hitBar(sliver, 53.5, 51)).toBe(0)
    expect(hitBar(sliver, 54, 51)).toBeNull()
    // between two thin rows, the nearer
    const rows = [
      { x: 0, y: 10, width: 40, height: 3 },
      { x: 0, y: 14, width: 40, height: 3 },
    ]
    expect(hitBar(rows, 20, 13.4)).toBe(0)
    expect(hitBar(rows, 20, 13.7)).toBe(1)
    // a bar big enough to point at reaches no further than itself
    expect(hitBar([{ x: 0, y: 10, width: 40, height: 8 }], 20, 9)).toBeNull()
  })

  it("draws the line flat to both ends of the step", () => {
    expect(linePath(ramp, plot)).toBe("M10,110 L30,110 L90,10 L110,10")
    expect(areaPath(ramp, plot)).toBe(
      "M10,110 L30,110 L90,10 L110,10 L110,137 L10,137 Z",
    )
    expect(linePath([], plot)).toBe("")
  })

  it("finds the grid cell a time falls in", () => {
    const grid = [0, 0.25, 0.5, 0.75, 1]
    expect(cellAt(grid, 0)).toBe(0)
    expect(cellAt(grid, 0.3)).toBe(1)
    expect(cellAt(grid, 0.75)).toBe(3)
    // the step's end belongs to the last cell
    expect(cellAt(grid, 1)).toBe(3)
  })

  it("spans the notes of every step, not just the one on show", () => {
    let patch = setStepNotes(createDefaultPatch(), 0, [60, 64])
    patch = setStepNotes(patch, 9, [48])
    patch = setStepNotes(patch, 40, [79])
    // only voice 1 plays, untransposed
    expect(keyRange(patchNoteKeys(patch))).toEqual({ low: 48, high: 79 })
  })

  it("reaches as far as the playing voices' transposes take the keys", () => {
    const patch = setStepNotes(createDefaultPatch(), 0, [60, 64])
    patch.voices[0].enabled = true
    patch.voices[1].enabled = true
    patch.voices[1].transposeAmt = -24
    patch.voices[2].transposeAmt = 36
    patch.voices[3].enabled = true
    patch.voices[3].transposeAmt = 12
    // voice 3 is off, so its three octaves up play nothing
    expect(keyRange(patchNoteKeys(patch))).toEqual({ low: 36, high: 76 })
  })

  it("collapses the scale to the keys the grid plays, top first", () => {
    let patch = setStepNotes(createDefaultPatch(), 0, [60, 64])
    patch = setStepNotes(patch, 1, [67])
    patch.voices[1].enabled = true
    patch.voices[1].transposeAmt = 12
    // voice 2 plays an octave up as well
    expect(patchNoteKeys(patch)).toEqual([60, 64, 67, 72, 76, 79])
    expect(pianoRows(patch, true)).toEqual([79, 76, 72, 67, 64, 60])
    // uncollapsed, every key between
    const all = pianoRows(patch, false)
    expect(all).toHaveLength(79 - 60 + 1)
    expect([all[0], all[all.length - 1]]).toEqual([79, 60])
  })

  it("reaches the transposes a step modulates a voice to, on that step alone", () => {
    let patch = setStepNotes(createDefaultPatch(), 0, [60])
    patch = setStepNotes(patch, 1, [62])
    patch = addEnvelope(
      {
        ...patch,
        modulations: [
          {
            target: { kind: "voice", voice: 0, setting: "transposeAmt" },
            cc: 3,
            from: 0,
            to: 12,
          },
        ],
      },
      1,
      { cc: 3, channel: 1, shape: "steps", points: [{ time: 0, value: 127 }] },
    )
    // step 2's D an octave up, and only there, as nothing plays it where it
    // is; step 1's C where it is
    expect(patchNoteKeys(patch)).toEqual([60, 74])
  })

  it("follows the playing voices' fits into the scale", () => {
    const patch = setStepNotes(createDefaultPatch(), 0, [61, 64])
    patch.scale = C_MAJOR
    const fitted = (fit: ScaleFit) => {
      patch.voices[0].transposeFit = fit
      return patchNoteKeys(patch)
    }
    // C# up to D, or down to C, though nothing transposes it
    expect(fitted("up")).toEqual([62, 64])
    expect(fitted("down")).toEqual([60, 64])
    // left out, it has no row, collapsed or not
    expect(fitted("exclude")).toEqual([64])
    expect(pianoRows(patch, false)).toEqual([64])
    expect(fitted("ignore")).toEqual([61, 64])
    // with no scale, nothing to fit to
    patch.scale = null
    expect(fitted("exclude")).toEqual([61, 64])
  })

  it("reaches the fits and scales a step modulates to, on that step alone", () => {
    let patch = setStepNotes(createDefaultPatch(), 0, [61])
    patch = setStepNotes(patch, 1, [63])
    patch = setStepNotes(patch, 2, [63])
    patch.scale = C_MAJOR
    patch.voices[0].transposeFit = "exclude"
    const fits: ModulationJSON = {
      target: { kind: "voice", voice: 0, setting: "transposeFit" },
      cc: 3,
      from: "up",
      to: "ignore",
    }
    const scales: ModulationJSON = {
      target: { kind: "sequencer", setting: "scale" },
      cc: 4,
      from: "major",
      to: "minor",
    }
    patch = { ...patch, modulations: [fits, scales] }
    const fitsOn = (shape: "steps" | "ramps") =>
      addEnvelope(patch, 1, {
        cc: 3,
        channel: 1,
        shape,
        points: [
          { time: 0, value: modulationCC(fits, "up") },
          { time: 0.5, value: modulationCC(fits, "ignore") },
        ],
      })
    // step 1's C# left out; step 2's D# up to E, then let be
    expect(patchNoteKeys(fitsOn("steps"))).toEqual([63, 64])
    // ramping, it passes through down to D, and exclude, on the way
    expect(patchNoteKeys(fitsOn("ramps"))).toEqual([62, 63, 64])
    // step 3's D#, left out of C major, is in C minor
    expect(patchNoteKeys(patch)).toEqual([])
    patch = addEnvelope(patch, 2, {
      cc: 4,
      channel: 1,
      points: [{ time: 0, value: modulationCC(scales, "minor") }],
    })
    expect(patchNoteKeys(patch)).toEqual([63])
  })

  it("reaches the keys Transpose moves the notes to while it is on", () => {
    const patch = setStepNotes(createDefaultPatch(), 0, [61, 76])
    patch.scale = C_MAJOR
    patch.transposeAmt = 12
    expect(patchNoteKeys(patch)).toEqual([62, 76])
    // an octave up, then fitted as the voice says, and only there
    expect(patchNoteKeys(patch, true)).toEqual([74, 88])
    expect(pianoRows(patch, false, { transposing: true })[0]).toBe(88)
  })

  it("takes a step's envelope for Transpose over its button", () => {
    let patch = setStepNotes(createDefaultPatch(), 0, [60])
    patch = setStepNotes(patch, 1, [62])
    const action: ModulationJSON = {
      target: { kind: "action", setting: "transpose" },
      cc: 5,
      from: false,
      to: true,
    }
    patch = { ...patch, modulations: [action], transposeAmt: 12 }
    patch = addEnvelope(patch, 0, {
      cc: 5,
      channel: 1,
      points: [{ time: 0, value: modulationCC(action, true) }],
    })
    patch = addEnvelope(patch, 1, {
      cc: 5,
      channel: 1,
      points: [{ time: 0, value: modulationCC(action, false) }],
    })
    // step 1 transposes with the button off; step 2 doesn't with it on
    expect(patchNoteKeys(patch)).toEqual([62, 72])
    expect(patchNoteKeys(patch, true)).toEqual([62, 72])
  })

  it("reaches the notes past the limit a step raises it to", () => {
    let patch = setStepNotes(createDefaultPatch(), 0, [60, 62, 64])
    const limit: ModulationJSON = {
      target: { kind: "sequencer", setting: "maxNotesPerStep" },
      cc: 6,
      from: 1,
      to: 4,
    }
    patch = { ...patch, modulations: [limit], maxNotesPerStep: 1 }
    expect(patchNoteKeys(patch)).toEqual([60])
    patch = addEnvelope(patch, 0, {
      cc: 6,
      channel: 1,
      points: [{ time: 0, value: modulationCC(limit, 3) }],
    })
    expect(patchNoteKeys(patch)).toEqual([60, 62, 64])
  })

  it("always has rows for the notes drawn", () => {
    // a round played live, or the picture from before an edit, can sound
    // where the grid as it is now doesn't reach
    const patch = setStepNotes(createDefaultPatch(), 0, [60, 64])
    expect(pianoRows(patch, true, { shown: [61, 64] })).toEqual([64, 61, 60])
    const all = pianoRows(patch, false, { shown: [72] })
    expect([all[0], all[all.length - 1]]).toEqual([72, 60])
  })

  it("keeps the whole range when there is nothing to collapse to", () => {
    const patch = createDefaultPatch()
    expect(pianoRows(patch, true)).toEqual(pianoRows(patch, false))
  })

  it("never reaches past the MIDI keys", () => {
    const patch = setStepNotes(createDefaultPatch(), 0, [120])
    patch.voices[0].enabled = true
    patch.voices[0].transposeAmt = 24
    expect(Math.max(...patchNoteKeys(patch))).toBe(127)
  })

  it("leaves out notes no voice can play", () => {
    // past the step's note limit, and on a step outside a small grid
    let patch = setStepNotes(createDefaultPatch(), 0, [60, 62, 64, 65, 96])
    patch = setStepNotes(patch, 20, [20])
    patch = { ...patch, size: 16 }
    expect(patchNoteKeys(patch)).toEqual([60, 62, 64, 65])
    expect(patchNoteKeys(createDefaultPatch())).toEqual([])
  })

  it("shows exactly the lowest key to the highest, nothing either side", () => {
    // G4 at the bottom, C6 at the top
    expect(keyRange([67, 72, 84])).toEqual({ low: 67, high: 84 })
    // a single key fills the roll
    expect(keyRange([60])).toEqual({ low: 60, high: 60 })
    // with nothing to show, the octave around middle C
    expect(keyRange([])).toEqual({ low: 54, high: 66 })
  })

  it("knows the black keys", () => {
    expect([60, 61, 62, 63, 64, 65, 66].map(isBlackKey)).toEqual([
      false,
      true,
      false,
      true,
      false,
      false,
      true,
    ])
  })
})

// Hit tests search only the points near the pointer (#103); these are the
// cases a windowed search gets wrong where the full scan didn't.
describe("culled hit testing", () => {
  const zoomed: Plot = {
    width: 400,
    height: 200,
    pad: 8,
    view: { start: 0.4, end: 0.5 },
  }

  it("keeps a run of points at one time whole at the window's edge", () => {
    const points = [
      { time: 0.1, value: 0 },
      { time: 0.4, value: 10 },
      { time: 0.4, value: 90 },
      { time: 0.4, value: 50 },
      { time: 0.9, value: 0 },
    ]
    expect(pointsWithin(points, 0.4, 0.5)).toEqual([1, 4])
    expect(pointsWithin(points, 0.2, 0.4)).toEqual([1, 4])
  })

  it("hits a ramp whose two ends both lie outside the zoomed view", () => {
    const points = [
      { time: 0, value: 0 },
      { time: 1, value: 127 },
    ]
    const x = toX(zoomed, 0.45)
    const y = toY(zoomed, 0.45 * 127)
    expect(hitSegment(points, zoomed, x, y)).toBe(0)
    expect(hitSegment(points, zoomed, x, toY(zoomed, 0), "steps")).toBe(0)
  })

  it("hits a point kept past a shortened step's end", () => {
    const plot: Plot = { ...zoomed, view: { start: 0.95, end: 1.05 } }
    const points = [{ time: 1.02, value: 64 }]
    expect(hitPoint(points, plot, toX(plot, 1.02), toY(plot, 64))).toBe(0)
  })
})

describe("hit testing a plot with no width", () => {
  it("still hits points and segments where the old full scan did", () => {
    const plot: Plot = { width: 12, height: 140, pad: 6 }
    const points = [
      { time: 0, value: 0 },
      { time: 1, value: 127 },
    ]
    expect(hitPoint(points, plot, 6, 134)).toBe(0)
    expect(hitVertex(points, plot, 6, 134)).toBe(0)
    expect(hitSegment(points, plot, 6, 70)).toBe(0)
  })
})
