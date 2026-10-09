// The editor's layout, shared with the top bar. The editor is the window's
// one column at every width: the sequencer's settings are a row over the
// grid, and a voice's are in its card among the lanes. A phone is too narrow
// for the step under the grid or the row over it: the step, the sequencer's
// settings and the voices' have a tab each there.
export type Columns = "one" | "phone"

// Narrower than this, a phone's
export const STEP_UNDER_GRID = "(min-width: 768px)"
// Narrower than this, the transport's buttons have no room for their names.
export const TRANSPORT_NAMES = "(min-width: 1320px)"
