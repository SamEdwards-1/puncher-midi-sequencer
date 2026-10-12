// Storybook only. Read the real CSS so examples cannot drift from the app.
import css from "../styles.css?raw"
import { paletteOf } from "../theme/fromVSCode"
import type { TokenOverrides } from "./tokens"

export const themePresets: {
  id: string
  name: string
  type: "dark" | "light"
  tokens: TokenOverrides
}[] = [
  {
    id: "dark",
    name: "Default dark · Graphite Ink",
    type: "dark",
    tokens: paletteOf(css, ":root"),
  },
  {
    id: "light",
    name: "Default light · Inked Vellum",
    type: "light",
    tokens: paletteOf(css, ':root[data-theme="light"]'),
  },
]

export const presetById = (id: string) =>
  themePresets.find((preset) => preset.id === id) ?? themePresets[0]
