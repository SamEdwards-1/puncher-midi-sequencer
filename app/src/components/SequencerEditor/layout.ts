// The editor's columns, shared with the top bar. A voice's settings are in
// its card among the lanes, so it has no column of its own. A phone is one
// column too narrow for the step under the grid: the step has a tab of its
// own there.
export type Columns = "two" | "one" | "phone"

// Narrower than this, the sequencer's settings give up their own column for
// a tab beside the grid's; narrower still, a phone's, the step leaves the
// grid's tab for its own.
export const TWO_COLUMNS = "(min-width: 1320px)"
export const STEP_UNDER_GRID = "(min-width: 768px)"

export const TWO_COLUMN_TRACKS =
  "grid-cols-[minmax(calc(16rem-25px),calc(20rem-25px))_minmax(0,1fr)]"
