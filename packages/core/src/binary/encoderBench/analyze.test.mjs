import { readFileSync } from "node:fs"
import { expect, it } from "vitest"
import { summarize } from "./analyze.mjs"

it("preserves the main-only worker qualification when regenerating evidence", () => {
  const data = JSON.parse(
    readFileSync(new URL("./results.json", import.meta.url)),
  )
  expect(data.comparisonQualification).toMatch(/Main-thread/)
  expect(summarize(data).comparisonQualification).toBe(
    data.comparisonQualification,
  )
})
