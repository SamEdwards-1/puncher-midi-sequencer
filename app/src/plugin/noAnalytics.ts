/**
 * services/analytics.ts for the plugin editor: the same exports, reporting
 * nothing. The plugin build swaps it in for the real module wherever that is
 * imported (vite.plugin.config.ts), so the editor sends no analytics. Typed
 * against the real module so the two can't drift.
 */
import type * as Analytics from "../services/analytics"

export type { EventParams, ModulationVia } from "../services/analytics"

export const track: typeof Analytics.track = () => {}
export const trackModulationSet: typeof Analytics.trackModulationSet = () => {}
export const trackModulations: typeof Analytics.trackModulations = () => {}
export const trackFailure: typeof Analytics.trackFailure = () => {}
export const trackUncaughtErrors: typeof Analytics.trackUncaughtErrors =
  () => () => {}
