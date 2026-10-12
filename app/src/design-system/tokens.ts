import type { CSSProperties } from "react"

/** Names only: color values remain in the app's existing theme stylesheets. */
export const tokenGroups = {
  Surfaces: [
    "background",
    "background-secondary",
    "background-dark",
    "editor-background",
    "ruler-background",
    "divider",
    "popup-border",
    "shadow",
    "highlight",
  ],
  Text: ["fg", "fg-secondary", "fg-tertiary", "on-surface", "ruler-label"],
  Actions: ["theme", "record", "green", "red", "yellow", "logo"],
  Steps: [
    "step",
    // an empty step's outline; a theme without one outlines it in `step`
    "step-border",
    "step-rest",
    "step-skip",
    "step-progress",
    "step-ring",
    "grid-dot",
    "envelope",
  ],
  "Piano roll": [
    "roll-white",
    "roll-black",
    "roll-band",
    "piano-octave",
    "piano-white",
    "piano-black",
    "piano-edge",
    "piano-label",
    "editor-grid",
    "editor-grid-secondary",
  ],
  // voice-on-N is the text drawn on voice-N (ratchet counts, note marks,
  // voice numbers, voice-coloured buttons); on-surface where a theme has none
  Voices: [
    "voice-0",
    "voice-1",
    "voice-2",
    "voice-3",
    "voice-on-0",
    "voice-on-1",
    "voice-on-2",
    "voice-on-3",
  ],
  Jumps: [
    "jump-0",
    "jump-1",
    "jump-2",
    "jump-3",
    "jump-4",
    "jump-5",
    "jump-6",
    "jump-7",
  ],
  Collisions: [
    "collision-0",
    "collision-1",
    "collision-2",
    "collision-3",
    "collision-4",
    "collision-5",
  ],
  Scrollbars: ["scrollbar", "scrollbar-hover"],
} as const

export type PaletteToken =
  (typeof tokenGroups)[keyof typeof tokenGroups][number]
export const componentTokens = [
  "focus",
  "radius",
  "control-height",
  "disabled-opacity",
  "font",
  "mono-font",
  "button-bg",
  "button-fg",
  "button-hover",
  "button-active-bg",
  "button-active-fg",
  "button-active-hover",
  "icon-toggle-fg",
  "icon-toggle-hover",
  "icon-toggle-active",
  "field-bg",
  "field-hover",
  "field-fg",
  "field-border",
  "panel-bg",
  "tooltip-bg",
  "tooltip-fg",
  "tooltip-border",
  "toggle-track",
  "toggle-thumb",
  "toggle-active",
  "popover-bg",
  "popover-fg",
  "popover-border",
  "popover-hover",
  "dialog-bg",
  "dialog-backdrop",
  "slider-track",
  "slider-thumb",
  "roll-note-opacity",
  "step-selected",
  "step-selected-label",
  "step-playing",
  "step-label",
  "voice",
  "voice-on",
] as const
export type DesignToken = PaletteToken | (typeof componentTokens)[number]
export type TokenOverrides = Partial<Record<DesignToken, string>>
export type TokenStyle = CSSProperties & {
  [key: `--midiseq-${string}`]: string | number | undefined
}

export const tokenStyle = (tokens: TokenOverrides): TokenStyle =>
  Object.fromEntries(
    Object.entries(tokens).map(([key, value]) => [`--midiseq-${key}`, value]),
  )

/** The selector is deliberately fixed; values may be any valid CSS color notation. */
export const exportThemeCSS = (tokens: TokenOverrides) =>
  `.midiseq-theme {\n${Object.entries(tokens)
    .filter(([, value]) => value !== undefined && value.trim() !== "")
    .map(([key, value]) => `  --midiseq-${key}: ${value};`)
    .join("\n")}\n}\n`
