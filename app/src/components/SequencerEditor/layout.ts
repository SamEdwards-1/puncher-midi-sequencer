// The editor's columns, shared with the top bar so the transport can end
// where the grid's column does. A phone is one column too narrow for the
// step under the grid: the step has a tab of its own there.
export type Columns = "three" | "two" | "one" | "phone"

// Narrower than this, the sequencer's settings give up their own column and
// share the voices'; narrower still, everything shares one; narrower still,
// a phone's, the step leaves the grid's tab for its own.
export const THREE_COLUMNS = "(min-width: 1650px)"
export const TWO_COLUMNS = "(min-width: 1320px)"
export const STEP_UNDER_GRID = "(min-width: 768px)"

export const THREE_COLUMN_TRACKS =
  "grid-cols-[minmax(calc(16rem-25px),calc(20rem-25px))_minmax(0,1fr)_minmax(calc(18rem+100px),calc(22rem+100px))]"
export const TWO_COLUMN_TRACKS =
  "grid-cols-[minmax(calc(18rem+100px),calc(22rem+100px))_minmax(0,1fr)]"
