import type { EngineActions } from "./Engine"

// Pending ticks per render: a sequencer landing, envelope sample, voice dot,
// or note ending. Longer steps continue in a later bounded render.
export const RENDER_BUDGET = 4096
export const createActions = (): EngineActions => ({
  hold: false,
  sync: false,
  flip: false,
  transpose: false,
})
