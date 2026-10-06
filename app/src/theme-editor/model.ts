import {
  componentTokens,
  type DesignToken,
  type TokenOverrides,
  tokenGroups,
} from "../design-system/tokens"
import {
  contrast,
  fromOKLCH,
  type OKLCH,
  over,
  parseColour,
  toHex,
  toOKLCH,
} from "../theme/colour"

export type PaletteColor = OKLCH & { id: string; name: string; group: string }
export type Assignment = { source: string; lightness: number; alpha: number }
export type Project = {
  format: "puncher-theme-project"
  version: 1
  name: string
  type: "dark" | "light"
  palette: PaletteColor[]
  roles: Partial<Record<DesignToken, Assignment>>
  overrides: TokenOverrides
}
export const knownTokens = new Set<string>([
  ...Object.values(tokenGroups).flat(),
  ...componentTokens,
])
const bounded = (value: number, min = 0, max = 1) =>
  Math.max(min, Math.min(max, value))
export const slug = (name: string) =>
  `custom-${
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "theme"
  }`

export function createProject(
  name: string,
  type: Project["type"],
  tokens: TokenOverrides,
): Project {
  const palette: PaletteColor[] = []
  const roles: Project["roles"] = {}
  const overrides: TokenOverrides = {}
  for (const [key, value] of Object.entries(tokens)) {
    if (!knownTokens.has(key) || !value) continue
    const color = parseColour(value)
    if (!color) {
      overrides[key as DesignToken] = value
      continue
    }
    const lch = toOKLCH(color)
    palette.push({
      id: key,
      name: key,
      group: lch.c < 0.065 ? "Neutrals" : "Accents",
      ...lch,
    })
    roles[key as DesignToken] = { source: key, lightness: 0, alpha: color.a }
  }
  return {
    format: "puncher-theme-project",
    version: 1,
    name,
    type,
    palette,
    roles,
    overrides,
  }
}

export function resolveTokens(project: Project): TokenOverrides {
  const tokens: TokenOverrides = {}
  for (const [key, assignment] of Object.entries(project.roles)) {
    const color = project.palette.find(({ id }) => id === assignment.source)
    if (color)
      tokens[key as DesignToken] = toHex(
        fromOKLCH(
          { ...color, l: bounded(color.l + assignment.lightness) },
          assignment.alpha,
        ),
      )
  }
  return { ...tokens, ...project.overrides }
}

/** Shared OKLCH deltas retain relationships; rigid boundaries stop the entire group. */
export function movePalette(
  project: Project,
  id: string,
  next: OKLCH,
  linked: boolean,
  all: boolean,
  rigid: boolean,
): Project {
  const anchor = project.palette.find((color) => color.id === id)
  if (!anchor) return project
  const moves = (color: PaletteColor) =>
    color.id === id ||
    (linked && (all || (anchor.group !== "" && color.group === anchor.group)))
  const targets = project.palette.filter(moves)
  let dl = next.l - anchor.l
  let dc = next.c - anchor.c
  const dh = ((next.h - anchor.h + 540) % 360) - 180
  if (rigid) {
    dl = bounded(
      dl,
      -Math.min(...targets.map((c) => c.l)),
      1 - Math.max(...targets.map((c) => c.l)),
    )
    dc = bounded(
      dc,
      -Math.min(...targets.map((c) => c.c)),
      0.4 - Math.max(...targets.map((c) => c.c)),
    )
  }
  return {
    ...project,
    palette: project.palette.map((color) =>
      moves(color)
        ? {
            ...color,
            l: bounded(color.l + dl),
            c: bounded(color.c + dc, 0, 0.4),
            h: (color.h + dh + 360) % 360,
          }
        : color,
    ),
  }
}

export function exportCSS(project: Project) {
  return `/* Puncher theme: ${project.name.replaceAll("*/", "").replace(/[\r\n]/g, " ")} */\n:root[data-theme="${slug(project.name)}"] {\n  color-scheme: ${project.type};\n${Object.entries(
    resolveTokens(project),
  )
    .map(([key, value]) => `  --midiseq-${key}: ${value};`)
    .join("\n")}\n}\n`
}

export function parseProject(text: string): Project {
  const data = JSON.parse(text) as Project
  const fail = (): never => {
    throw new Error(
      "This is not a valid Puncher theme project. Import a project saved by this studio.",
    )
  }
  if (
    !data ||
    data.format !== "puncher-theme-project" ||
    data.version !== 1 ||
    typeof data.name !== "string" ||
    !["dark", "light"].includes(data.type) ||
    !Array.isArray(data.palette) ||
    data.palette.length === 0 ||
    data.palette.length > 300 ||
    !data.roles ||
    typeof data.roles !== "object" ||
    Array.isArray(data.roles) ||
    !data.overrides ||
    typeof data.overrides !== "object" ||
    Array.isArray(data.overrides)
  )
    fail()
  const ids = new Set<string>()
  for (const color of data.palette) {
    if (
      !color ||
      typeof color.id !== "string" ||
      ids.has(color.id) ||
      typeof color.name !== "string" ||
      typeof color.group !== "string" ||
      !Number.isFinite(color.l) ||
      color.l < 0 ||
      color.l > 1 ||
      !Number.isFinite(color.c) ||
      color.c < 0 ||
      color.c > 0.4 ||
      !Number.isFinite(color.h) ||
      color.h < 0 ||
      color.h > 360
    )
      fail()
    ids.add(color.id)
  }
  for (const [key, role] of Object.entries(data.roles)) {
    if (
      !knownTokens.has(key) ||
      !role ||
      !ids.has(role.source) ||
      !Number.isFinite(role.lightness) ||
      Math.abs(role.lightness) > 1 ||
      !Number.isFinite(role.alpha) ||
      role.alpha < 0 ||
      role.alpha > 1
    )
      fail()
  }
  for (const [key, value] of Object.entries(data.overrides)) {
    if (
      !knownTokens.has(key) ||
      typeof value !== "string" ||
      value.length > 300 ||
      /[;{}<>]|\/\*|url\s*\(/i.test(value)
    )
      fail()
  }
  return data
}

export function contrastChecks(tokens: TokenOverrides) {
  return [
    ["Main text", "fg", "background", 4.5],
    ["Secondary text", "fg-secondary", "background", 4.5],
    ["Button label", "on-surface", "theme", 4.5],
    ["Selected step", "step-selected", "step", 3],
    ["Piano labels", "piano-label", "piano-white", 4.5],
  ].map(([label, fg, bg, minimum]) => {
    const foreground = parseColour(
      tokens[fg as DesignToken] ?? tokens.fg ?? "#ffffff",
    )
    const background = parseColour(tokens[bg as DesignToken] ?? "#000000")
    return {
      label: String(label),
      minimum: Number(minimum),
      ratio:
        foreground && background
          ? contrast(over(foreground, background), background)
          : null,
    }
  })
}
