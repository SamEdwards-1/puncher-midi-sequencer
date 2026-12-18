/**
 * The sequence grid's scroll geometry, as pure functions (#335).
 *
 * SequenceGrid's scroll handler runs once per animation frame and reads all
 * the geometry it needs BEFORE writing the grid's CSS variables, so a scroll
 * costs at most one layout and never a forced one between a write and a
 * read. The action-row threshold still has to be judged against the grid as
 * the write is about to place it, not where the last frame left it, so
 * `gridBottomAfter` works the new bottom out from the bounds just read.
 * That arithmetic holds only while the frame is laid out as SequenceGrid
 * draws it: `top: -lift` inside a layer of fixed height, and
 * `height: max(smallest, full - scroll)`. Change one, change the other.
 */

/** What the grid's CSS variables are set to for a scroll. */
export interface GridPlacement {
  /** --grid-scroll, px: the column's scroll, never negative */
  scroll: number
  /** --grid-lift, px: how far the grid has gone up with the editors */
  lift: number
  /** the frame's height those give, px */
  height: number
}

export const gridPlacement = (
  scrollTop: number,
  givesWayAt: number,
  smallestLayer: number,
  fullLayer: number,
  railExtension = 0,
): GridPlacement => {
  const scroll = Math.max(0, scrollTop)
  // in whole pixels, so a fraction left over where it all fits doesn't
  // move the grid, and the steps aren't drawn between pixels
  const lift = Math.min(
    smallestLayer + railExtension,
    Math.max(0, Math.round(scroll - givesWayAt)),
  )
  return { scroll, lift, height: Math.max(smallestLayer, fullLayer - scroll) }
}

/**
 * The frame's bottom once `next` is written, from its bottom as read with
 * `prev` in place: the lift moves the whole frame up, the height its bottom.
 */
export const gridBottomAfter = (
  bottomRead: number,
  prev: GridPlacement,
  next: GridPlacement,
) => bottomRead - (next.lift - prev.lift) + (next.height - prev.height)

/** Whether the action row is mostly under the grid or the sticky row. */
export const actionsUnder = (
  actions: { top: number; height: number },
  gridBottom: number,
  rowBottom: number,
) => actions.top + actions.height / 2 < Math.max(gridBottom, rowBottom)
