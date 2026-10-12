// The theme projects saved from the studio (src/theme/themes/*.puncher.json)
// become themes the app can wear, at build time and in the dev server, with
// no export step: `virtual:puncher-themes` gives Theme.ts each one's entry
// for Settings and each one's CSS, by id. Only the theme being worn is put
// in the page (wearSavedTheme): every rule in it is one more for each style
// lookup, which slowed the whole-app tests until it was one theme, not ten.
//
// Built here rather than in the page so the projects (~20 kB of JSON each)
// stay out of the first download: only their resolved tokens ship. The
// studio reads the same files raw for "Start a new theme"
// (src/theme-editor/savedThemes.ts).
//
// Each theme's id is "custom-" + its file's name, not its theme name's slug:
// takes saved under one name are files of their own, and need ids of their
// own. A name shared by several files is labelled with each file's name.

import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import type { Plugin, ViteDevServer } from "vite"
import { parseColour, type RGBA, toHex } from "../src/theme/colour.ts"
import { lift } from "../src/theme/contrast.ts"
import {
  exportCSS,
  type Project,
  parseProject,
  resolveTokens,
} from "../src/theme-editor/model.ts"

const ID = "virtual:puncher-themes"
const RESOLVED = `\0${ID}`
const SUFFIX = ".puncher.json"

export type SavedThemeEntry = {
  id: string
  name: string
  type: "dark" | "light"
  source: "project"
}

/**
 * The project's colors, each lifted to the contrast floors (WCAG 1.4.3 and
 * 1.4.11, theme/contrast.ts) as a theme made from VS Code is, moving only
 * lightness. The project file stays as the studio saved it, so the studio
 * opens it as drawn; only what the app wears is lifted, and themes.test.ts
 * holds it to the floors.
 */
const liftedTokens = (project: Project) => {
  const tokens = resolveTokens(project)
  const lifted = new Map<string, RGBA>()
  lift(
    (name) =>
      lifted.get(name) ??
      (parseColour(tokens[name as keyof typeof tokens] ?? "") as RGBA),
    (name, value) => lifted.set(name, value),
  )
  for (const [name, value] of lifted)
    tokens[name as keyof typeof tokens] = toHex(value)
  return tokens
}

/** The projects in `dir` as Settings entries and a stylesheet each, by id; a file that doesn't parse is left out, with a warning. */
export function savedThemes(
  dir: string,
  warn: (message: string) => void = console.warn,
) {
  const projects = readdirSync(dir)
    .filter((file) => file.endsWith(SUFFIX))
    .sort()
    .flatMap((file) => {
      try {
        const project = parseProject(readFileSync(join(dir, file), "utf8"))
        return [{ file: file.slice(0, -SUFFIX.length), project }]
      } catch (error) {
        warn(`Theme project ${file} left out: ${(error as Error).message}`)
        return []
      }
    })
  const themes: SavedThemeEntry[] = projects.map(({ file, project }) => ({
    id: `custom-${file}`,
    name:
      projects.filter((other) => other.project.name === project.name).length > 1
        ? `${project.name} (${file})`
        : project.name,
    type: project.type,
    source: "project",
  }))
  const css: Record<string, string> = Object.fromEntries(
    projects.map(({ file, project }) => [
      `custom-${file}`,
      exportCSS(project, `custom-${file}`, liftedTokens(project)),
    ]),
  )
  return { themes, css }
}

export function savedThemesPlugin(dir: string): Plugin {
  let server: ViteDevServer | undefined
  return {
    name: "puncher-saved-themes",
    resolveId: (id) => (id === ID ? RESOLVED : undefined),
    load(id) {
      if (id !== RESOLVED) return
      const { themes, css } = savedThemes(dir, (message) => this.warn(message))
      // a project saved or edited in the folder rebuilds the module
      for (const file of readdirSync(dir))
        if (file.endsWith(SUFFIX)) this.addWatchFile(join(dir, file))
      return `export const savedThemes = ${JSON.stringify(themes)}\nexport const savedThemesCSS = ${JSON.stringify(css)}\n`
    },
    configureServer(dev) {
      server = dev
      // a new or removed file isn't one addWatchFile knows: reload for it too
      const changed = (file: string) => {
        if (!file.endsWith(SUFFIX)) return
        const module = server?.moduleGraph.getModuleById(RESOLVED)
        if (!module) return
        server?.moduleGraph.invalidateModule(module)
        server?.ws.send({ type: "full-reload" })
      }
      dev.watcher.add(dir)
      dev.watcher.on("add", changed)
      dev.watcher.on("unlink", changed)
      dev.watcher.on("change", changed)
    },
  }
}
