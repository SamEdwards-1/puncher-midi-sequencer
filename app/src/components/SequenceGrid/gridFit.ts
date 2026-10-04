/**
 * How much bigger the playing step is drawn than its cell. The grid hands it
 * to styles.css as --step-playing-scale, so the room left round the grid for
 * it and the size it grows to never part.
 */
export const PLAYING_SCALE = 1.12

/**
 * How far the playing step reaches out of its cell on each side, in a grid
 * `grid` across with `columns` steps to a row: half what it grows by. A cell
 * is a little narrower than its column, for the gaps between them, so this
 * errs wide, and up to the whole pixel.
 */
export const playingReach = (grid: number, columns: number) =>
  Math.ceil((((PLAYING_SCALE - 1) / 2) * grid) / columns)

/**
 * The largest grid that fits `room` with the playing step's reach left
 * clear on every side, so the steps shrink a little rather than the playing
 * one being cut off at the edge.
 */
export const fitGrid = (room: number, columns: number) =>
  room - 2 * playingReach(room / (1 + (PLAYING_SCALE - 1) / columns), columns)
