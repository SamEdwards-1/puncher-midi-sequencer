// What "Fix with Claude" sends (the draft, its resolved tokens and contrast
// checks, and the designer's direction) and how its answer becomes the
// draft; and asking Claude to name a theme that came without one. The answer
// is untrusted: it may name colours or tokens that don't exist or stray out of
// range, or change what the direction said to keep, so only known ids and
// tokens are taken, kept parts are left alone, numbers are clamped, and the
// result goes through parseProject like an imported file. The calls are made
// by the dev server (scripts/themeClaude.ts), which holds the API key.

import type { DesignToken } from "../design-system/tokens"
import {
  contrastChecks,
  knownTokens,
  type Project,
  parseProject,
  resolveTokens,
} from "./model"

// served by scripts/themeClaude.ts (its ROUTE and NAME_ROUTE), only under
// `vite serve`
export const FIX_ROUTE = "/theme/api/fix-with-claude"
export const NAME_ROUTE = "/theme/api/name-theme"

export type ClaudeFix = {
  name?: string
  type?: string
  summary: string
  palette: { id: string; l: number; c: number; h: number }[]
  roles: { token: string; source: string; lightness: number; alpha: number }[]
}

// === DIRECTION ===

/** What the designer asks of Claude, from the panel under the button. */
export type Direction = {
  // 0–100 each, read in fifths (SLIDERS)
  change: number
  drama: number
  temperature: number
  colour: number
  moods: string[]
  brief: string
  keep: { accent: boolean; voices: boolean; name: boolean }
  // the kind of theme to come back with; unset, the draft's own. Not
  // remembered between visits, so the toggle always opens on the draft's.
  kind?: Project["type"]
  // how many takes to ask for at once, run side by side
  variations: 1 | 3
}

export const MOODS = [
  "Studio",
  "Club",
  "Paper and ink",
  "Sunset",
  "Ocean",
  "Forest",
  "Retro synth",
  "Brutalist",
]

export const defaultDirection: Direction = {
  change: 30,
  drama: 50,
  temperature: 50,
  colour: 50,
  moods: [],
  brief: "",
  keep: { accent: true, voices: false, name: false },
  variations: 3,
}

type Slider = "change" | "drama" | "temperature" | "colour"
/**
 * Each slider read in fifths: the word the panel shows, and what Claude is
 * told. Change matters most: the system prompt's "keep its character" only
 * holds at its low end.
 */
export const SLIDERS: {
  key: Slider
  label: string
  ends: [string, string]
  steps: [word: string, says: string][]
}[] = [
  {
    key: "change",
    label: "Change",
    ends: ["Polish", "Reinvent"],
    steps: [
      [
        "Polish only",
        "Polish only: fix what's wrong and keep every colour close to where it is.",
      ],
      ["Gentle", "Refine gently, keeping its hues and character."],
      [
        "Rework",
        "Rework it: hues and lightness may move noticeably, keeping its spirit.",
      ],
      [
        "Bold rework",
        "Rethink the palette freely; only the kept parts must stay.",
      ],
      ["Reinvent", "Reinvent it: treat the current colours as a blank slate."],
    ],
  },
  {
    key: "drama",
    label: "Drama",
    ends: ["Calm", "Dramatic"],
    steps: [
      [
        "Flat",
        "Drama: flat. Surfaces sit close together in lightness, separated softly.",
      ],
      ["Calm", "Drama: calm. Gentle lightness steps between surfaces."],
      ["Balanced", "Drama: balanced."],
      [
        "Deep",
        "Drama: deep. Wide lightness steps between surfaces, strong separation.",
      ],
      [
        "Theatrical",
        "Drama: theatrical. The deepest surface steps and the strongest contrast between surfaces and the accent.",
      ],
    ],
  },
  {
    key: "temperature",
    label: "Temperature",
    ends: ["Cool", "Warm"],
    steps: [
      ["Icy", "Temperature: icy. Neutrals lean clearly blue to cyan."],
      ["Cool", "Temperature: cool. Neutrals lean a little blue."],
      ["Neutral", "Temperature: neutral. Neutrals nearly grey."],
      ["Warm", "Temperature: warm. Neutrals lean a little amber."],
      ["Hot", "Temperature: hot. Neutrals lean clearly amber to red."],
    ],
  },
  {
    key: "colour",
    label: "Colour",
    ends: ["Muted", "Vivid"],
    steps: [
      [
        "Greyscale",
        "Colour: greyscale. Near-zero chroma everywhere except the status colours, and just enough in the voices to tell them apart.",
      ],
      ["Muted", "Colour: muted. Low chroma, a dusty accent and voices."],
      ["Natural", "Colour: natural."],
      ["Rich", "Colour: rich. A saturated accent and voices."],
      [
        "Neon",
        "Colour: neon. Chroma as high as sRGB allows for the accent and voices.",
      ],
    ],
  },
]

export const sliderStep = (value: number) =>
  Math.min(4, Math.max(0, Math.floor(value / 20)))

// one spin per take, so takes asked for side by side don't come back alike
const SPINS = [
  "the most faithful, expected reading of this direction",
  "a clearly different reading from the obvious one: build the surfaces on another hue family, or the contrast another way, than the first take would",
  "the boldest, most surprising reading that still fits the direction",
]

/** The direction as instructions for Claude, one per line. */
export function directionText(
  direction: Direction,
  type: Project["type"],
  variation?: { index: number; of: number },
  image = false,
) {
  const lines = SLIDERS.map(
    ({ key, steps }) => steps[sliderStep(direction[key])][1],
  )
  const moods = direction.moods.filter((mood) => MOODS.includes(mood))
  if (moods.length) lines.push(`Mood: ${moods.join(", ")}.`)
  const brief = direction.brief.replace(/\s+/g, " ").trim().slice(0, 300)
  if (brief) lines.push(`The designer's brief: "${brief}"`)
  if (image)
    lines.push(
      "A reference image is attached: draw the palette's hues, mood and contrast from it.",
    )
  const { keep } = direction
  if (keep.accent)
    lines.push("Keep the accent (the theme token's colour) exactly as it is.")
  if (keep.voices)
    lines.push("Keep the four voice colours exactly as they are.")
  const kind = direction.kind ?? type
  lines.push(
    kind === type
      ? `It stays a ${type} theme.`
      : `Make it a ${kind} theme (it is ${type} now): rebuild the surfaces, text, roll and steps for a ${kind} ground, and set type to "${kind}".`,
  )
  if (keep.name) lines.push("Keep its name.")
  if (variation && variation.of > 1)
    lines.push(
      `This is take ${variation.index + 1} of ${variation.of}: ${SPINS[variation.index % SPINS.length]}.`,
    )
  return lines.join("\n")
}

export const fixRequest = (
  project: Project,
  direction?: string,
  image?: { media_type: string; data: string },
) => {
  const tokens = resolveTokens(project)
  return {
    direction,
    image,
    project,
    tokens,
    contrast: contrastChecks(tokens).map((check) => ({
      ...check,
      ratio: check.ratio && Math.round(check.ratio * 100) / 100,
      passes: (check.ratio ?? 0) >= check.minimum,
    })),
  }
}

// a name to show in the studio and export as the theme's: one line, of a
// length the name field and the exported selector's slug handle, or null
const NAME_LENGTH = 40
export const cleanName = (value: unknown) => {
  if (typeof value !== "string") return null
  const name = value
    .replace(/[\p{Cc}"'`<>{};]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, NAME_LENGTH)
    .trim()
  return /[\p{L}\p{N}]/u.test(name) ? name : null
}

/**
 * A name for the draft from Claude (a fast model, a second or two), or null
 * when there's no key or it fails: naming is a nicety, never in the way.
 */
export async function nameFromClaude(project: Project) {
  try {
    const response = await fetch(NAME_ROUTE, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: project.type,
        tokens: resolveTokens(project),
      }),
    })
    return response.ok ? cleanName((await response.json()).name) : null
  } catch {
    return null
  }
}

const clamp = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback

export function applyClaudeFix(
  project: Project,
  fix: ClaudeFix,
  keep: Partial<Direction["keep"]> = {},
  // the kind the designer asked for, whatever Claude's answer says
  kind: Project["type"] = project.type,
): Project {
  // what the direction said to keep, by token and by the palette colour
  // behind it: Claude is asked to leave them, and this makes sure
  const keptTokens = new Set<string>([
    ...(keep.accent ? ["theme"] : []),
    ...(keep.voices ? ["voice-0", "voice-1", "voice-2", "voice-3"] : []),
  ])
  const keptColors = new Set(
    [...keptTokens].flatMap((token) => {
      const source = project.roles[token as DesignToken]?.source
      return source ? [source] : []
    }),
  )
  const changes = new Map(
    (Array.isArray(fix.palette) ? fix.palette : [])
      .filter((color) => !keptColors.has(color?.id))
      .map((color) => [color.id, color]),
  )
  const palette = project.palette.map((color) => {
    const change = changes.get(color.id)
    if (!change) return color
    return {
      ...color,
      l: clamp(change.l, 0, 1, color.l),
      c: clamp(change.c, 0, 0.37, color.c),
      // a hue wraps round rather than stopping at the ends
      h: ((clamp(change.h, -Infinity, Infinity, color.h) % 360) + 360) % 360,
    }
  })
  const ids = new Set(palette.map(({ id }) => id))
  const roles = { ...project.roles }
  for (const role of Array.isArray(fix.roles) ? fix.roles : []) {
    const token = role.token as DesignToken
    const was = roles[token]
    if (
      !knownTokens.has(token) ||
      keptTokens.has(token) ||
      !ids.has(role.source) ||
      !was
    )
      continue
    roles[token] = {
      source: role.source,
      lightness: clamp(role.lightness, -0.5, 0.5, was.lightness),
      alpha: clamp(role.alpha, 0, 1, was.alpha),
    }
  }
  const name = (!keep.name && cleanName(fix.name)) || project.name
  return parseProject(
    JSON.stringify({ ...project, name, type: kind, palette, roles }),
  )
}
