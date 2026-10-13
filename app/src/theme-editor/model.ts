import {
  componentTokens,
  type DesignToken,
  type TokenOverrides,
  tokenGroups,
} from "../design-system/tokens.ts"
import {
  contrast,
  fromOKLCH,
  isInGamut,
  type OKLCH,
  over,
  parseColour,
  toHex,
  toOKLCH,
} from "../theme/colour.ts"

export type PaletteColor = OKLCH & {
  id: string
  name: string
  group: string
  /** Kept in its group, but it no longer follows the group's moves. */
  unlinked?: boolean
  /** Where the color began, so Reset can put it back. */
  start?: OKLCH
}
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
// Text on each voice's colour. A theme without them falls back to on-surface
// (voiceStyle), so the studio starts them as on-surface's role, on its
// color: pointing one at a dark color gives a bright voice dark text.
const voiceTextTokens = tokenGroups.Voices.filter((key) =>
  key.startsWith("voice-on-"),
)
// An empty step's outline falls back to `divider` (components.css), and no
// built-in theme sets a color of its own (styles.css gives
// var(--midiseq-divider)), so the studio starts it as a color of its own at
// step's value, linked with the surfaces so it moves with step until it is
// moved apart.
const stepBorder = "step-border"
const bounded = (value: number, min = 0, max = 1) =>
  Math.max(min, Math.min(max, value))
export const slug = (name: string) =>
  `custom-${
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "theme"
  }`

// What moves together by default: the colors that do one job. Overlays at
// the ends of the scale (shadows, scrollbars, white on the accent) stay
// unlinked, or a rigid move of their group could go neither lighter nor
// darker. The grid's dot pattern stays unlinked too: it sits a hair off the
// background, and a surfaces move would carry it into the pads. The selected
// step's ring starts as the accent (fromVSCode.ts), so it moves with it.
const roleGroups = new Map(
  Object.entries({
    Surfaces: [
      "background",
      "background-secondary",
      "background-dark",
      "editor-background",
      "ruler-background",
      "divider",
      "popup-border",
      "highlight",
      "step",
      "step-border",
      "step-rest",
      "step-skip",
    ],
    Text: ["fg", "fg-secondary", "fg-tertiary", "ruler-label"],
    "Piano roll": [
      "roll-white",
      "roll-black",
      "piano-octave",
      "piano-white",
      "piano-black",
      "piano-edge",
      "piano-label",
      "editor-grid",
      "editor-grid-secondary",
    ],
    Accent: ["theme", "step-ring", "envelope", "logo"],
    Status: ["record", "green", "red", "yellow"],
    Voices: ["voice-0", "voice-1", "voice-2", "voice-3"],
    Markers: [...tokenGroups.Jumps, ...tokenGroups.Collisions],
  }).flatMap(([group, keys]) => keys.map((key) => [key, group] as const)),
)

/** The link group a token's color starts in; blank for one that moves alone. */
export const roleGroup = (key: string) => roleGroups.get(key) ?? ""

/**
 * Puts every color named after a token back in its role's group, linked.
 * Colors added by hand are left as they are.
 */
export const groupByRole = (project: Project): Project => ({
  ...project,
  palette: project.palette.map(({ unlinked, ...color }) =>
    knownTokens.has(color.id)
      ? { ...color, group: roleGroup(color.id) }
      : { ...color, ...(unlinked && { unlinked }) },
  ),
})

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
      // the default voice-on-N is var(--midiseq-on-surface), and
      // step-border var(--midiseq-divider): each becomes editable below,
      // rather than raw CSS
      if (!key.startsWith("voice-on-") && key !== stepBorder)
        overrides[key as DesignToken] = value
      continue
    }
    const lch = toOKLCH(color)
    palette.push({
      id: key,
      name: key,
      group: roleGroup(key),
      ...lch,
      start: lch,
    })
    roles[key as DesignToken] = { source: key, lightness: 0, alpha: color.a }
  }
  for (const key of voiceTextTokens)
    if (!roles[key] && roles["on-surface"])
      roles[key] = { ...roles["on-surface"] }
  const step = parseColour(tokens.step ?? "")
  if (!roles[stepBorder] && step) {
    const lch = toOKLCH(step)
    palette.push({
      id: stepBorder,
      name: stepBorder,
      group: roleGroup(stepBorder),
      ...lch,
      start: lch,
    })
    roles[stepBorder] = { source: stepBorder, lightness: 0, alpha: step.a }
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

/**
 * Gives a draft saved before a palette token existed (grid-dot, step-ring)
 * a color for it, so its export doesn't fall back to the default theme's.
 * The ring takes the accent's resolved color, in the accent's group, and the
 * step border step's, with the surfaces; any other token takes `defaults`'
 * value, unlinked unless its role has a group.
 * Run on drafts as they open, not in parseProject, so a project round trips.
 */
export function addMissingTokens(
  project: Project,
  defaults: TokenOverrides,
): Project {
  const resolved = resolveTokens(project)
  const ids = new Set(project.palette.map(({ id }) => id))
  const palette = [...project.palette]
  const roles = { ...project.roles }
  for (const key of Object.values(tokenGroups).flat()) {
    // a draft from the day step-border shared step's color gets its own too
    const sharedStep =
      key === stepBorder &&
      !ids.has(stepBorder) &&
      roles[key]?.source === roles.step?.source
    if ((roles[key] && !sharedStep) || project.overrides[key]) continue
    if (key.startsWith("voice-on-")) {
      if (roles["on-surface"]) roles[key] = { ...roles["on-surface"] }
      continue
    }
    const accent = key === "step-ring" && resolved.theme
    const color = parseColour(
      accent || (key === stepBorder ? resolved.step : defaults[key]) || "",
    )
    if (!color) continue
    if (!ids.has(key)) {
      const lch = toOKLCH(color)
      const theme = palette.find(({ id }) => id === roles.theme?.source)
      palette.push({
        id: key,
        name: key,
        group: accent && theme ? theme.group : roleGroup(key),
        ...lch,
        start: lch,
      })
      ids.add(key)
    }
    roles[key] = { source: key, lightness: 0, alpha: color.a }
  }
  return palette.length === project.palette.length &&
    Object.keys(roles).length === Object.keys(project.roles).length
    ? project
    : { ...project, palette, roles }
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

/** The colors that move with an anchor. An unlinked color moves only itself. */
export function followers(
  project: Project,
  id: string,
  linked: boolean,
  all: boolean,
): Set<string> {
  const anchor = project.palette.find((color) => color.id === id)
  if (!anchor || !linked || anchor.unlinked) return new Set()
  return new Set(
    project.palette
      .filter(
        (color) =>
          color.id !== id &&
          !color.unlinked &&
          (all || (anchor.group !== "" && color.group === anchor.group)),
      )
      .map((color) => color.id),
  )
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
  const following = followers(project, id, linked, all)
  const moves = (color: PaletteColor) =>
    color.id === id || following.has(color.id)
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

const editColor = (
  project: Project,
  id: string,
  edit: (color: PaletteColor) => PaletteColor,
): Project => ({
  ...project,
  palette: project.palette.map((color) =>
    color.id === id ? edit(color) : color,
  ),
})

/** Unlinks a color from its group's moves, or links it back to the same group. */
export const setLinked = (project: Project, id: string, linked: boolean) =>
  editColor(project, id, ({ unlinked: _, ...color }) =>
    linked ? color : { ...color, unlinked: true },
  )

/** Puts one color back where it started; its group stays where it is. */
export const resetColor = (project: Project, id: string) =>
  editColor(project, id, (color) =>
    color.start ? { ...color, ...color.start } : color,
  )

/** Whether a color has moved from where it started. */
export const changed = ({ l, c, h, start }: PaletteColor) =>
  start !== undefined &&
  (Math.abs(l - start.l) > 5e-4 ||
    Math.abs(c - start.c) > 5e-4 ||
    (Math.min(c, start.c) > 2e-3 &&
      Math.abs(((h - start.h + 540) % 360) - 180) > 0.5))

/** Whether sRGB has to give up some of a color's chroma to show it. */
export const outOfGamut = (color: OKLCH) => !isInGamut(color)

/** How many roles take each palette color. */
export function usage(project: Project) {
  const counts = new Map<string, number>()
  for (const { source } of Object.values(project.roles))
    counts.set(source, (counts.get(source) ?? 0) + 1)
  return counts
}

/**
 * The theme as the app wears it. `id` is its data-theme: the name's slug for
 * a download, the file's for the saved projects the build loads
 * (scripts/savedThemes.ts), where several files can share a name. `tokens`
 * stand in for the project's own: the build's are lifted to the contrast
 * floors (theme/contrast.ts) first.
 */
export function exportCSS(
  project: Project,
  id = slug(project.name),
  tokens: TokenOverrides = resolveTokens(project),
) {
  return `/* Puncher theme: ${project.name.replaceAll("*/", "").replace(/[\r\n]/g, " ")} */\n:root[data-theme="${id}"] {\n  color-scheme: ${project.type};\n${Object.entries(
    tokens,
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
  const valid = (color: OKLCH) =>
    Boolean(color) &&
    Number.isFinite(color.l) &&
    color.l >= 0 &&
    color.l <= 1 &&
    Number.isFinite(color.c) &&
    color.c >= 0 &&
    color.c <= 0.4 &&
    Number.isFinite(color.h) &&
    color.h >= 0 &&
    color.h <= 360
  const ids = new Set<string>()
  for (const color of data.palette) {
    if (
      !color ||
      typeof color.id !== "string" ||
      ids.has(color.id) ||
      typeof color.name !== "string" ||
      typeof color.group !== "string" ||
      !valid(color) ||
      (color.unlinked !== undefined && typeof color.unlinked !== "boolean") ||
      (color.start !== undefined && !valid(color.start))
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
  // a project saved before colors kept their start starts where it opens
  return {
    ...data,
    palette: data.palette.map((color) =>
      color.start
        ? color
        : { ...color, start: { l: color.l, c: color.c, h: color.h } },
    ),
  }
}

export function contrastChecks(tokens: TokenOverrides) {
  return [
    ["Main text", "fg", "background", 4.5],
    ["Secondary text", "fg-secondary", "background", 4.5],
    ["Button label", "on-surface", "theme", 4.5],
    ["Selected step", "step-selected", "step", 3],
    // a non-text indicator (WCAG 2.2 SC 1.4.11), drawn over the grid's surface
    ["Selected step ring", "step-ring", "background", 3],
    ["Piano labels", "piano-label", "piano-white", 4.5],
    // counts and marks on filled dots, at the 3:1 the VS Code converter
    // keeps voices to against on-surface (theme/fromVSCode.ts)
    ...[0, 1, 2, 3].map((voice) => [
      `Voice ${voice + 1} text`,
      `voice-on-${voice}`,
      `voice-${voice}`,
      3,
    ]),
  ].map(([label, fg, bg, minimum]) => {
    const foreground = parseColour(
      tokens[fg as DesignToken] ??
        // as voiceStyle falls back
        (String(fg).startsWith("voice-on-") ? tokens["on-surface"] : null) ??
        tokens.fg ??
        "#ffffff",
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
