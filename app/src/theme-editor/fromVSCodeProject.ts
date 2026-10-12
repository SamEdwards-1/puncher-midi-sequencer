// A VS Code colour theme, pasted into the studio, as a project to edit.
//
// The conversion itself is theme/fromVSCode.ts, the same one `npm run theme`
// runs, laid out on the built-in themes in theme/layout.css (`bases`) as that
// script lays it out. It makes colours only, so the rest (radius and the
// other non-colour tokens) comes from `defaults`, the default theme of the
// same kind. Both are passed in rather than imported: the stylesheets are
// read with ?raw in the studio but from disk under vitest, where ?raw CSS
// comes back empty.

import type { TokenOverrides } from "../design-system/tokens"
import {
  type BasePalettes,
  commentedColours,
  parseJSONC,
  type ThemeKind,
  themeFromVSCode,
} from "../theme/fromVSCode"
import { addMissingTokens, createProject, type Project } from "./model"

/** What a pasted theme without a "name" is called until Claude names it. */
export const UNNAMED = "Untitled VS Code theme"

export function projectFromVSCode(
  text: string,
  bases: BasePalettes,
  defaults: (type: ThemeKind) => TokenOverrides,
  type?: ThemeKind,
): { project: Project; notes: string[]; named: boolean } {
  let json: unknown
  try {
    json = parseJSONC(text)
  } catch (error) {
    throw new Error(`That isn't JSON: ${(error as Error).message}`)
  }
  if (!json || typeof json !== "object" || Array.isArray(json))
    throw new Error("Paste a VS Code color theme: a JSON object.")
  const { colors, name } = json as { colors?: unknown; name?: unknown }
  if (!colors || typeof colors !== "object")
    throw new Error('That has no "colors", so it isn\'t a VS Code color theme.')
  const converted = themeFromVSCode(json, bases, {
    type,
    // the colours VS Code writes out commented, for those the theme leaves
    // to it: the voices fall back on them
    commented: commentedColours(text),
  })
  const rest = defaults(converted.type)
  const tokens: Record<string, string> = { ...rest }
  for (const { name, value } of converted.colours) tokens[name] = value
  const named = typeof name === "string" && name.trim() !== ""
  const project = createProject(
    named ? name.trim() : UNNAMED,
    converted.type,
    tokens as TokenOverrides,
  )
  return {
    project: addMissingTokens(project, rest),
    notes: converted.notes,
    named,
  }
}
