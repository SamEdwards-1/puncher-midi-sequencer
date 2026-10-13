import { readdirSync, readFileSync } from "node:fs"
import { resolve } from "node:path"
import { savedThemes, savedThemesCSS } from "virtual:puncher-themes"
import { describe, expect, it } from "vitest"
import { parseColour, type RGBA } from "./colour.ts"
import { shortfalls } from "./contrast.ts"
import { builtInPalettes, paletteOf } from "./fromVSCode.ts"
import {
  activeTheme,
  DEFAULT_THEME_CHOICE,
  generatedThemes,
  themeChoiceFrom,
} from "./Theme"

// read from disk: Vitest empties CSS, even ?raw
const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, path), "utf8")
const sheets = Object.fromEntries(
  readdirSync(resolve(import.meta.dirname, "themes"))
    .filter((file) => file.endsWith(".css"))
    .map((file) => [`./themes/${file}`, read(`./themes/${file}`)]),
)

const { dark } = builtInPalettes(read("./layout.css"))
const colourNames = Object.keys(dark).filter(
  (name) => parseColour(dark[name]) !== null,
)

const fromVSCode = generatedThemes.filter(({ source }) => source !== "project")

describe("the themes made from VS Code themes", () => {
  it("are each listed, with a stylesheet", () => {
    expect(Object.keys(sheets).sort()).toEqual(
      fromVSCode.map(({ id }) => `./themes/${id}.css`).sort(),
    )
  })

  // A colour added to the built-in themes and not to these would show the
  // dark one's in them: pnpm theme --all makes them again.
  it.each(
    fromVSCode.map(({ id }) => id),
  )("%s has every colour the built-in themes have", (id) => {
    const palette = paletteOf(
      sheets[`./themes/${id}.css`],
      `:root[data-theme="${id}"]`,
    )
    if (generatedThemes.find((theme) => theme.id === id)?.source === "native") {
      // Native themes can also override component tokens and typography.
      expect(Object.keys(palette)).toEqual(expect.arrayContaining(colourNames))
    } else {
      // colours only: voice-on-N is var(--midiseq-on-surface) (themeCSS)
      expect(
        Object.keys(palette)
          .filter((name) => parseColour(palette[name]) !== null)
          .sort(),
      ).toEqual([...colourNames].sort())
    }
  })
})

describe("the theme projects saved from the studio", () => {
  it("are each offered in Settings, under an id of their own", () => {
    const ids = savedThemes.map(({ id }) => id)
    expect(ids.length).toBeGreaterThan(0)
    expect(new Set(ids).size).toBe(ids.length)
    expect(generatedThemes).toEqual(expect.arrayContaining(savedThemes))
  })

  // A light project missing one would wear the default dark's value of it
  // (styles.css's :root), and any project the default's on its own kind.
  it.each(
    savedThemes.map(({ id }) => id),
  )("%s has every colour the built-in themes have", (id) => {
    const palette = paletteOf(savedThemesCSS[id], `:root[data-theme="${id}"]`)
    expect(Object.keys(palette)).toEqual(expect.arrayContaining(colourNames))
  })
})

// WCAG 1.4.3 and 1.4.11 (#300): every theme, the built-in two in styles.css,
// each made from a VS Code theme and each saved from the studio, keeps its
// text at 4.5:1 and its field edges and focus ring at 3:1 on the surfaces
// they're drawn on (the pairs in contrast.ts).
describe("every theme's contrast", () => {
  const styles = read("../styles.css")
  const themes: [string, string, string][] = [
    ["dark", styles, ":root"],
    ["light", styles, ':root[data-theme="light"]'],
    ...fromVSCode.map(({ id }): [string, string, string] => [
      id,
      sheets[`./themes/${id}.css`],
      `:root[data-theme="${id}"]`,
    ]),
    ...savedThemes.map(({ id }): [string, string, string] => [
      id,
      savedThemesCSS[id],
      `:root[data-theme="${id}"]`,
    ]),
  ]
  it.each(themes)("%s keeps its text and edges legible", (_, css, selector) => {
    const palette = paletteOf(css, selector)
    const colour = (name: string) => parseColour(palette[name]) as RGBA
    const failing = shortfalls(colour).map(
      ({ fore, ground, minimum, ratio }) =>
        `${fore} on ${ground}: ${ratio.toFixed(2)} < ${minimum}`,
    )
    expect(failing).toEqual([])
  })
})

describe("the theme chosen", () => {
  it("wears the mode's theme, or the computer's way on System", () => {
    const choice = { mode: "system", dark: "dark", light: "light" } as const
    expect(activeTheme(choice, true)).toBe("dark")
    expect(activeTheme(choice, false)).toBe("light")
    expect(activeTheme({ ...choice, mode: "light" }, true)).toBe("light")
  })

  it("reads back whole, whatever was saved", () => {
    expect(themeChoiceFrom(null)).toEqual(DEFAULT_THEME_CHOICE)
    expect(themeChoiceFrom({ mode: "system" })).toEqual({
      ...DEFAULT_THEME_CHOICE,
      mode: "system",
    })
    // a theme of the other kind, or none at all, gives way to the default
    expect(
      themeChoiceFrom({ mode: "neon", dark: "light", light: "gone" }),
    ).toEqual(DEFAULT_THEME_CHOICE)
  })

  it("takes the one theme saved before there were modes", () => {
    expect(themeChoiceFrom({ themeType: "light" })).toEqual({
      mode: "light",
      dark: "dark",
      light: "light",
    })
  })
})
