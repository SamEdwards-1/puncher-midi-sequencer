/**
 * The built-in presets table in the voices guide
 * (site/content/docs/voices.md, "The built-in presets") is generated from
 * the core's RHYTHM_PRESETS by this file, so the guide can't drift from the
 * presets the app offers. The site doesn't depend on @midiseq/core, which is
 * why the generator lives on the app's side.
 *
 * After changing a preset, rewrite the table with
 *   $env:UPDATE_PRESETS_TABLE = "1"; pnpm --dir app test:all src/components/VoiceLanes/presetsTable.test.ts
 * (PowerShell; in bash, `UPDATE_PRESETS_TABLE=1 pnpm --dir app ...`), then
 * read the diff. The table is found by its header row and runs to the first
 * line that isn't a table row, so keep a blank line after it.
 */
import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import {
  PACE_LABELS,
  RHYTHM_PRESET_SECTIONS,
  RHYTHM_PRESETS,
  RhythmPreset,
} from "@midiseq/core"
import { expect, it } from "vitest"
import en from "../../localize/en"
import { presetGroupName, presetName } from "./presets"

// From the app's own directory, where vitest runs: under jsdom,
// import.meta.url isn't a file URL.
const GUIDE = join(process.cwd(), "..", "site", "content", "docs", "voices.md")

const HEADER = "| Preset | Group | Dots | Pace | Rule |"

// Drawn as the conditions table draws passes: ● on (accents and ghost
// notes too), ○ off, and – a dot held on from the one before (`~`).
const GLYPHS: Record<string, string> = {
  x: "●",
  X: "●",
  o: "●",
  ".": "○",
  "~": "–",
}

const dotsCell = (preset: RhythmPreset) => {
  const dots = [...preset.dots].map((char) => GLYPHS[char]).join(" ")
  const { condition } = preset
  if (!condition) return dots
  const first = condition.from + 1
  const last = preset.dots.length
  const range = first === last ? `dot ${first}` : `dots ${first}–${last}`
  return `${dots} (${range} on ${condition.value})`
}

/** The table, in the panel's order: Percussion's groups, then Melody's. */
const presetsTable = (): string => {
  const rows = RHYTHM_PRESET_SECTIONS.flatMap(({ groups }) => groups).flatMap(
    (group) =>
      RHYTHM_PRESETS.filter((preset) => preset.group === group).map(
        (preset) =>
          `| ${presetName(en, preset)} | ${presetGroupName(en, group)} | ${dotsCell(preset)} | ${PACE_LABELS[preset.pace]} | ${preset.rule ? en[`sequencer-rule-${preset.rule}`] : ""} |`,
      ),
  )
  return [HEADER, "| --- | --- | --- | --- | --- |", ...rows].join("\n")
}

it("the voices guide's presets table lists the built-in presets as they are", () => {
  const guide = readFileSync(GUIDE, "utf8")
  const lines = guide.split(/\r?\n/)
  const start = lines.indexOf(HEADER)
  expect(start, `no "${HEADER}" in voices.md`).toBeGreaterThanOrEqual(0)
  let end = start
  while (end < lines.length && lines[end].startsWith("|")) end++
  const table = presetsTable()

  if (process.env.UPDATE_PRESETS_TABLE) {
    const eol = guide.includes("\r\n") ? "\r\n" : "\n"
    lines.splice(start, end - start, ...table.split("\n"))
    writeFileSync(GUIDE, lines.join(eol))
    return
  }
  expect(lines.slice(start, end).join("\n")).toBe(table)
})
