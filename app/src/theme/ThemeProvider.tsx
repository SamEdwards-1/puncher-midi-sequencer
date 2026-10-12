import { ReactNode, useEffect } from "react"
import { useMediaQuery } from "../hooks/useMediaQuery"
import { useSettings } from "../hooks/useSettings"
import { luminance, parseColour } from "./colour"
import { activeTheme, kindOfTheme, wearSavedTheme } from "./Theme"

// The theme's surfaces and edges, among which its darkest colour is found
const DARKEST_CANDIDATES = [
  "--midiseq-background",
  "--midiseq-background-secondary",
  "--midiseq-background-dark",
  "--midiseq-editor-background",
  "--midiseq-ruler-background",
  "--midiseq-roll-white",
  "--midiseq-roll-black",
  "--midiseq-divider",
  "--midiseq-popup-border",
]

/**
 * A theme is a set of CSS variables selected by an attribute on the root
 * element, so changing it is an attribute swap rather than a re-render of
 * anything that draws. Its kind goes on the root too, for what dark themes
 * and light ones draw differently, and so does its darkest colour, which no
 * one variable names.
 */
export const ThemeProvider = ({ children }: { children: ReactNode }) => {
  const { themeChoice } = useSettings()
  // where the browser can't say, as in tests, dark
  const systemIsDark = useMediaQuery("(prefers-color-scheme: dark)", true)
  const theme = activeTheme(themeChoice, systemIsDark)

  useEffect(() => {
    const root = document.documentElement
    wearSavedTheme(theme)
    root.dataset.theme = theme
    root.dataset.themeKind = kindOfTheme(theme)
    root.style.removeProperty("--midiseq-darkest")
    const style = getComputedStyle(root)
    const darkest = DARKEST_CANDIDATES.map((name) =>
      style.getPropertyValue(name).trim(),
    )
      .filter((value) => parseColour(value)?.a === 1)
      .sort((a, b) => luminanceOf(a) - luminanceOf(b))[0]
    if (darkest !== undefined) {
      root.style.setProperty("--midiseq-darkest", darkest)
    }
  }, [theme])

  return <>{children}</>
}

const luminanceOf = (value: string) => {
  const colour = parseColour(value)
  return colour === null ? 1 : luminance(colour)
}
