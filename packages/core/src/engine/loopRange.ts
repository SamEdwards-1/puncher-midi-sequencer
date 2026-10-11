import { GridSize, PatchJSON, StepIndex, StepJSON } from "../entities/types"

// The grid is as near square as the steps allow, filled a row at a time, so
// 16 steps sit 4 × 4 and 64 sit 8 × 8.
export const gridWidth = (size: GridSize): number => Math.ceil(Math.sqrt(size))

export const gridRows = (size: GridSize): number =>
  Math.ceil(size / gridWidth(size))

export const stepCount = (size: GridSize): number => size

export const maxStepIndex = (size: GridSize): number => stepCount(size) - 1

/**
 * Flip reads the loop a column at a time rather than a row at a time, over
 * exactly the steps in the loop: it plays the steps it plays unflipped, only
 * in another order. The loop always runs from the first step to `loopEnd`
 * (see `loopEndIndex`), so it covers whole rows and perhaps the start of one
 * more. Flipped, it goes down each column of the grid as far as the loop
 * reaches, then on to the next column; the columns past the end of a part
 * row are a step shorter. On a grid 4 wide, numbering steps from 1 as the
 * grid does:
 *
 *   loop 1–8, two rows          1 5 2 6 3 7 4 8
 *   loop 1–6, a row and a half  1 5 2 6 3 4
 *   loop 1–3, part of a row     1 2 3, as unflipped
 *   loop 1–16, the whole grid   1 5 9 13 2 6 10 14 …
 *
 * Positions past the loop end are left as they are, so a step outside the
 * loop behaves as it does with Flip off, the mapping stays a permutation of
 * the whole grid, and `positionOf` undoes it everywhere. The width is the
 * grid's (`gridWidth(size)`), never the loop's, so a column is one the user
 * sees.
 */
export const viewIndex = (
  index: StepIndex,
  size: GridSize,
  flip: boolean,
  loopEnd: StepIndex,
): StepIndex => {
  const length = loopLength(size, loopEnd)
  if (!flip || index >= length) {
    return index
  }
  const { width, rows, tall } = loopColumns(size, length)
  if (index < tall * rows) {
    return (index % rows) * width + Math.floor(index / rows)
  }
  const past = index - tall * rows
  return (past % (rows - 1)) * width + tall + Math.floor(past / (rows - 1))
}

/**
 * Where in the sequence's order a stored step comes: the exact inverse of
 * `viewIndex` for the same size and loop end. Positions are what the
 * sequencer counts through; steps are what the grid shows, selects and
 * jumps to. Anything the UI names (a step to start from, to queue, a jump
 * target) goes through here to become a position, so Flip changes one order
 * that playback and the grid share. A step outside the loop keeps its own
 * position, as with Flip off.
 */
export const positionOf = (
  step: StepIndex,
  size: GridSize,
  flip: boolean,
  loopEnd: StepIndex,
): StepIndex => {
  const length = loopLength(size, loopEnd)
  if (!flip || step >= length) {
    return step
  }
  const { width, rows, tall } = loopColumns(size, length)
  const row = Math.floor(step / width)
  const col = step % width
  if (col < tall) {
    return col * rows + row
  }
  return tall * rows + (col - tall) * (rows - 1) + row
}

// How many steps the loop holds: up to and including `loopEnd`, within the
// grid.
const loopLength = (size: GridSize, loopEnd: StepIndex): number =>
  Math.min(Math.max(loopEnd, 0), size - 1) + 1

// The loop's columns: how many rows it reaches into, and how many columns,
// from the left, run that full height before the rest stop a row short. A
// loop inside one row makes every column a single step, which reads as
// unflipped (and never divides by `rows - 1`).
const loopColumns = (size: GridSize, length: number) => {
  const width = gridWidth(size)
  const rows = Math.ceil(length / width)
  return { width, rows, tall: length - (rows - 1) * width }
}

/**
 * The stored step after `step` in the order the sequencer reads the grid,
 * row by row or, flipped, column by column within the loop; from the last,
 * the first.
 */
export const stepAfter = (
  step: StepIndex,
  size: GridSize,
  flip: boolean,
  loopEnd: StepIndex,
): StepIndex =>
  viewIndex(
    (positionOf(step, size, flip, loopEnd) + 1) % size,
    size,
    flip,
    loopEnd,
  )

// An envelope with no points sends nothing, so it is not content.
export const hasContent = (step: StepJSON): boolean =>
  step.notes.length > 0 ||
  step.envelopes.some((envelope) => envelope.points.length > 0) ||
  step.state === "rest"

export const loopEndIndex = (patch: PatchJSON): StepIndex => {
  const max = maxStepIndex(patch.size)
  switch (patch.loop.mode) {
    case "all":
      return max
    case "custom":
      return Math.min(Math.max(patch.loop.end, 0), max)
    case "recorded": {
      for (let i = max; i >= 0; i--) {
        if (hasContent(patch.steps[i])) {
          return i
        }
      }
      return 0
    }
  }
}

// Step positions the sequencer may visit, in ascending order. Skips are left
// out, and flip is applied when deciding what each position holds. Flipped
// or not, the positions are the loop's, 0 to its end, and `viewIndex` maps
// them onto the same stored steps, so Flip changes the order the loop plays
// in and never which steps it plays.
export const playableSteps = (patch: PatchJSON, flip: boolean): StepIndex[] => {
  const end = loopEndIndex(patch)
  const steps: StepIndex[] = []
  for (let i = 0; i <= end; i++) {
    if (patch.steps[viewIndex(i, patch.size, flip, end)].state !== "skip") {
      steps.push(i)
    }
  }
  return steps
}
