// The theme projects kept beside the app's themes (theme/themes/*.puncher.json,
// as Save project writes them), offered under "Start a new theme". The two
// defaults in styles.css were made from two of these (graphite-ink and
// inked-vellum). Bundled raw and parsed here, so a file that no longer
// parses is left out rather than breaking the studio.

import { type Project, parseProject } from "./model"

const files = import.meta.glob<string>("../theme/themes/*.puncher.json", {
  eager: true,
  query: "?raw",
  import: "default",
})

export type SavedTheme = { id: string; label: string; project: Project }

const parsed = Object.entries(files).flatMap(([path, text]) => {
  try {
    const id = path.replace(/^.*\//, "").replace(/\.puncher\.json$/, "")
    return [{ id, project: parseProject(text) }]
  } catch {
    return []
  }
})

/**
 * By name; a name shared by several files (takes saved under one name) is
 * labelled with each file's name too, so they can be told apart.
 */
export const savedThemes: SavedTheme[] = parsed
  .map(({ id, project }) => ({
    id,
    project,
    label:
      parsed.filter((other) => other.project.name === project.name).length > 1
        ? `${project.name} (${id})`
        : project.name,
  }))
  .sort((a, b) => a.label.localeCompare(b.label))
