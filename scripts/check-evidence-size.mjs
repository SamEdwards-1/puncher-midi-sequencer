// Fails when a tracked file under performance/ is over 1 MB (issue #386).
// Raw capture JSON for the #343 evidence lives in the `evidence-343` release
// asset, not in git history; see performance/boundary/validation-343/EVIDENCE-LOCATION.md.
// ALLOWED: fixtures that tests read from the tree. Add to it only with a reason.
import { execFileSync } from "node:child_process"
import { statSync } from "node:fs"

const LIMIT = 1024 * 1024
const ALLOWED = new Map([
  [
    "performance/boundary/baseline/results.json",
    "read by performance/boundary/analyze.test.mjs as the mutation fixture",
  ],
])

const files = execFileSync("git", ["ls-files", "-z", "performance"], { encoding: "utf8" })
  .split("\0")
  .filter(Boolean)
const bad = files.filter((f) => statSync(f).size > LIMIT && !ALLOWED.has(f))
for (const f of bad) {
  console.error(`${f}: ${(statSync(f).size / 1048576).toFixed(1)} MB; keep captures out of the tree (limit 1 MB)`)
}
process.exit(bad.length ? 1 : 0)
