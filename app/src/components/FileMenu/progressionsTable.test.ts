/**
 * The chord progressions table in the patches guide
 * (site/content/docs/import-and-save.md, "Import a chord progression") is
 * generated from the core's CHORD_PROGRESSIONS by this file, so the guide can't
 * drift from the set the app offers. The site doesn't depend on @midiseq/core,
 * which is why the generator lives on the app's side.
 *
 * After changing a progression, rewrite the table with
 *   $env:UPDATE_PROGRESSIONS_TABLE = "1"; pnpm --dir app test:all src/components/FileMenu/progressionsTable.test.ts
 * (PowerShell; in bash, `UPDATE_PROGRESSIONS_TABLE=1 pnpm --dir app ...`), then
 * read the diff. The table is found by its header row and runs to the first
 * line that isn't a table row, so keep a blank line after it. The translated
 * guides carry their own copies, by hand.
 */
import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import {
  CHORD_PROGRESSIONS,
  chordName,
  chordNumeral,
  progressionChords,
} from "@midiseq/core"
import { expect, it } from "vitest"
import en from "../../localize/en"
import type { Format, LocalizationKey } from "../../localize/useLocalization"
import { scaleNameLabel } from "../../theory/scales"

// From the app's own directory, where vitest runs: under jsdom,
// import.meta.url isn't a file URL.
const GUIDE = join(
  process.cwd(),
  "..",
  "site",
  "content",
  "docs",
  "import-and-save.md",
)

const HEADER = "| Progression | Group | Chords | Scale | In C |"

const say: Format = (key) => en[key]

const progressionsTable = (): string => {
  const rows = CHORD_PROGRESSIONS.map((progression) => {
    const name =
      en[
        `sequencer-chord-progression-name-${progression.id}` as LocalizationKey
      ]
    const group =
      en[
        `sequencer-chord-progression-group-${progression.group}` as LocalizationKey
      ]
    const numerals = progression.chords.split(" ").map(chordNumeral).join(" ")
    const scale =
      progression.scale === null
        ? "none"
        : scaleNameLabel(progression.scale, say)
    const inC = progressionChords(progression)
      .map((chord) => chordName(0, chord))
      .join(" ")
    return `| ${name} | ${group} | ${numerals} | ${scale} | ${inC} |`
  })
  return [HEADER, "| --- | --- | --- | --- | --- |", ...rows].join("\n")
}

it("the guide's progressions table lists the set as it is", () => {
  const guide = readFileSync(GUIDE, "utf8")
  const lines = guide.split(/\r?\n/)
  const start = lines.indexOf(HEADER)
  expect(start, `no "${HEADER}" in import-and-save.md`).toBeGreaterThanOrEqual(
    0,
  )
  let end = start
  while (end < lines.length && lines[end].startsWith("|")) end++
  const table = progressionsTable()

  if (process.env.UPDATE_PROGRESSIONS_TABLE) {
    const eol = guide.includes("\r\n") ? "\r\n" : "\n"
    lines.splice(start, end - start, ...table.split("\n"))
    writeFileSync(GUIDE, lines.join(eol))
    return
  }
  expect(lines.slice(start, end).join("\n")).toBe(table)
})
