import { createHash } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"

const median = (values) => {
  const sorted = values.slice().sort((a, b) => a - b),
    mid = sorted.length >> 1
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}
export const summarize = (data) => {
  const pairs = data.plan.pairs
  if (
    data.schema !== "cold343-attribution-v1" ||
    data.errors.length ||
    !Number.isInteger(pairs) ||
    pairs < 1 ||
    data.cases.length !== pairs * 4
  )
    throw Error("Invalid capture matrix/health")
  const seen = new Set(),
    measurements = []
  for (const c of data.cases) {
    const key = `${c.pair}:${c.variant}:${c.points}`
    if (
      seen.has(key) ||
      c.pair < 1 ||
      c.pair > pairs ||
      !["baseline", "candidate"].includes(c.variant) ||
      ![2, 256].includes(c.points) ||
      c.backend !== "typescript" ||
      c.visibility !== "visible" ||
      c.jobs.length !== 6 ||
      c.phases.length !== 7
    )
      throw Error("Invalid case support/visibility/backend")
    seen.add(key)
    const reference = data.cases.find(
      (x) =>
        x.pair === c.pair && x.points === c.points && x.variant === "baseline",
    )
    if (!reference) throw Error("Missing baseline")
    for (const task of ["preview", "midi"])
      for (let index = 0; index < 3; index++) {
        const rows = c.jobs.filter((x) => x.task === task && x.index === index),
          ref = reference.jobs.find((x) => x.task === task && x.index === index)
        if (
          rows.length !== 1 ||
          !ref ||
          rows[0].hash !== ref.hash ||
          ![rows[0].syncMs, rows[0].totalMs].every(
            (x) => Number.isFinite(x) && x >= 0,
          )
        )
          throw Error("Cold job parity/support failure")
      }
    for (let index = 0; index < 7; index++) {
      const rows = c.phases.filter((x) => x.index === index),
        ref = reference.phases[index]
      if (
        rows.length !== 1 ||
        rows[0].lifetime !== (index < 2 ? "warmup" : "measured") ||
        rows[0].hash !== ref.hash ||
        rows[0].bytes !== ref.bytes ||
        !["encodeMs", "snapshotColdMs", "snapshotWarmMs", "objectPostMs"].every(
          (k) => Number.isFinite(rows[0][k]) && rows[0][k] >= 0,
        )
      )
        throw Error("Diagnostic parity/support failure")
    }
  }
  for (const points of [2, 256]) {
    const metrics = [
      "encodeMs",
      "snapshotColdMs",
      "snapshotWarmMs",
      "objectPostMs",
      "preview_syncMs",
      "preview_totalMs",
      "midi_syncMs",
      "midi_totalMs",
    ]
    for (const metric of metrics) {
      const values = (variant) =>
        data.cases
          .filter((c) => c.points === points && c.variant === variant)
          .sort((a, b) => a.pair - b.pair)
          .map((c) => {
            if (metric.includes("_")) {
              const [task, key] = metric.split("_")
              return median(
                c.jobs.filter((x) => x.task === task).map((x) => x[key]),
              )
            }
            return median(
              c.phases
                .filter((x) => x.lifetime === "measured")
                .map((x) => x[metric]),
            )
          })
      const b = values("baseline"),
        c = values("candidate")
      measurements.push({
        points,
        metric,
        baselinePageMedians: b,
        candidatePageMedians: c,
        medianBaseline: median(b),
        medianCandidate: median(c),
        medianPairedRatio: b.some((x) => x === 0)
          ? null
          : median(c.map((x, i) => x / b[i])),
      })
    }
  }
  return {
    source: data.source,
    comparisonQualification: data.comparisonQualification ?? null,
    sampleSupport: `${pairs} independent pages per variant/fixture; page medians of3 fresh-owner jobs or5 additive diagnostics; samples withinpage correlated`,
    measurements,
  }
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === resolve(import.meta.filename)
) {
  const path = process.argv[2]
  if (!path)
    throw Error("Usage: node analyze.mjs <capture.json> [summary.json]")
  const bytes = readFileSync(path),
    data = JSON.parse(bytes),
    result = summarize(data)
  // Regenerating from committed results.json must not drop the main-thread-only
  // qualification (replaces the former analyze.test.mjs, which tested a data file).
  if (data.comparisonQualification !== result.comparisonQualification)
    throw Error("summarize() altered comparisonQualification")
  result.captureSHA256 = createHash("sha256").update(bytes).digest("hex")
  if (process.argv[3])
    writeFileSync(process.argv[3], JSON.stringify(result, null, 2) + "\n")
  console.log(
    `Validated ${data.cases.length} cases, complete sample support, hashes and health`,
  )
  for (const row of result.measurements)
    console.log(
      `${row.points} ${row.metric}: ${row.medianBaseline.toFixed(3)} -> ${row.medianCandidate.toFixed(3)}ms; median paired ratio ${row.medianPairedRatio?.toFixed(3) ?? "N/A"}`,
    )
}
