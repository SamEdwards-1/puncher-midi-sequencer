import { SERVICE_TRANSPORT_SCHEMA, TRANSPORT_SCHEMA, validateServiceObservation, validateTransportObservation } from "../../app/src/performance/boundary/transportObservation.ts"
import { validateDiagnostic } from "../../app/src/performance/boundary/diagnosticFormat.ts"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import {
  distribution,
  median,
} from "../../app/src/performance/boundary/model.ts"
const file = process.argv[2]
if (!file)
  throw new Error(
    "Usage: node performance/boundary/analyze.mjs <results.json> [--freeze <gates.json>] [--compare <gates.json>]",
  )
const data = JSON.parse(readFileSync(file, "utf8"))
if (!data.complete || data.failure || data.errors.length)
  throw new Error("Incomplete or failed measurement")
if (
  (data.info.plan.schema === 2 && data.info.plan.diagnosticSchema !== 1) ||
  (data.info.plan.diagnosticSchema !== undefined && data.info.plan.diagnosticSchema !== 1)
) throw new Error("Unsupported diagnostic adapter schema")
if (data.info.plan.diagnosticSchema === 1) {
  const wasm = data.engine.filter((row) => row.mode === "wasm")
  for (const row of wasm) validateDiagnostic(row)
  if (new Set(wasm.map((row) => row.abiVersion)).size > 1) throw new Error("Mixed diagnostic ABI versions")
}
const groups = new Map()
const add = (key, value) => {
  if (!Number.isFinite(value)) throw new Error(`Invalid metric ${key}`)
  const values = groups.get(key) ?? []
  values.push(value)
  groups.set(key, values)
}
for (const row of data.engine) {
  const runs = row.runs.filter((r) => !r.warmup)
  if (!runs.length || runs.some((r) => !r.parity))
    throw new Error("Missing full parity evidence")
  const key = `engine/${row.fixture}/${row.task}/${row.mode}`
  add(`${key}/coldFirstConstructMs`, row.runs[0].constructMs)
  add(`${key}/coldFirstJobRoundTripMs`, row.runs[0].roundTripMs)
  add(`${key}/emptyPingRoundTripMs`, median(row.pings))
  add(`${key}/initialPatchJSONShapeBytes`, row.initialPatchJSONBytes)
  add(
    `${key}/replyObjectJSONShapeBytes`,
    median(runs.map((r) => r.replyObjectJSONBytes)),
  )
  if (row.mode === "wasm")
    add(
      `${key}/linearMemoryCapacityBytes`,
      Math.max(...runs.map((r) => r.memoryBytes)),
    )
  for (const metric of [
    "constructMs",
    "renderMs",
    "editMs",
    "workerMs",
    "roundTripMs",
  ])
    add(`${key}/${metric}`, median(runs.map((r) => r[metric])))
  for (const metric of ["bootMs", "initMs", "initRoundTripMs"])
    add(`${key}/${metric}`, row[metric])
}
if ((data.info.plan.schema === 2 && data.info.plan.serviceTransportSchema !== SERVICE_TRANSPORT_SCHEMA) || (data.info.plan.serviceTransportSchema !== undefined && data.info.plan.serviceTransportSchema !== SERVICE_TRANSPORT_SCHEMA)) throw new Error("Unsupported service transport schema")
for (const row of data.live) {
  if (data.info.plan.serviceTransportSchema === SERVICE_TRANSPORT_SCHEMA) validateServiceObservation(row.audit, ["scalar", "drag"].includes(row.scenario))
  const key = `live/${row.scenario}/${row.mode}`
  if (
    (data.info.plan.schema === 2 && !row.rounds) ||
    row.worker.backend !== row.mode ||
    !row.worker.batches ||
    row.worker.failures ||
    row.rounds?.failures ||
    row.ticks !== data.info.plan.liveTicks
  )
    throw new Error("Failed live workload")
  add(`${key}/firstBatchMs`, row.firstBatchMs)
  add(`${key}/workerAverageMs`, row.worker.workerMs / row.worker.batches)
  add(`${key}/roundTripAverageMs`, row.worker.roundTripMs / row.worker.batches)
  add(`${key}/routeMs`, row.routeMs)
  for (const metric of ["maxGap", "stalls", "late", "behind"])
    add(`${key}/${metric}`, row.scheduler[metric])
  if (row.scheduler.ticks >= 20) add(`${key}/schedulerP95Ms`, row.scheduler.p95)
  if (row.frameIntervalsMs.count > 0)
    add(`${key}/maxFrameIntervalMs`, row.frameIntervalsMs.max)
  if (row.syntheticInputDelayMs.count > 0)
    add(`${key}/maxSyntheticInputDelayMs`, row.syntheticInputDelayMs.max)
  for (const metric of [
    "pendingRenderHighWater",
    "sentMessages",
    "receivedMessages",
    // Historical schema1 object-shape gates retain their original meaning.
    ...(data.info.plan.serviceTransportSchema === SERVICE_TRANSPORT_SCHEMA ? [] : ["sentObjectJSONBytes", "receivedObjectJSONBytes"]),
  ])
    add(`${key}/${metric}`, row.audit[metric])
}
if (data.appStress?.length && ((data.info.plan.schema === 2 && data.appStressPlan.transportSchema !== TRANSPORT_SCHEMA) || (data.appStressPlan.transportSchema !== undefined && data.appStressPlan.transportSchema !== TRANSPORT_SCHEMA))) throw new Error("Unsupported playback transport schema")
for (const row of data.appStress ?? []) {
  if (data.appStressPlan.transportSchema === TRANSPORT_SCHEMA) validateTransportObservation(row.traffic?.transport)
  const key = `appStress/${row.points}/${row.mode}`
  if (
    (data.info.plan.schema === 2 && !row.roundsBefore) ||
    row.edits !== data.appStressPlan.edits ||
    row.requestedCadenceMs !== data.appStressPlan.cadenceMs ||
    row.finalValue !== data.appStressPlan.edits % 128 ||
    row.workerAtEnd.backend !== row.mode ||
    row.workerAtEnd.failures ||
    row.roundsBefore?.failures ||
    row.whileEditing.rounds.failures ||
    row.afterDrain.rounds.failures ||
    row.visibilityAtStart !== "visible" ||
    row.visibilityAtEnd !== "visible"
  )
    throw new Error("Failed app stress run")
  add(`${key}/elapsedMs`, row.elapsedMs)
  add(`${key}/sendP50Ms`, row.synchronousPatchPostMs.p50)
  add(`${key}/sendP95Ms`, row.synchronousPatchPostMs.p95)
  add(`${key}/totalSendMs`, row.totalPatchPostMs)
  add(`${key}/actualCadenceP50Ms`, row.actualEditIntervalsMs.p50)
  for (const metric of ["stalls", "maxGap", "late", "behind", "max"])
    add(`${key}/scheduler-${metric}`, row.whileEditing.scheduler[metric])
  if (row.whileEditing.scheduler.ticks >= 20)
    add(`${key}/schedulerP95Ms`, row.whileEditing.scheduler.p95)
  if (row.frameIntervalsMs.count >= 20)
    add(`${key}/frameP95Ms`, row.frameIntervalsMs.p95)
  for (const metric of [
    "revisionLagHighWater",
    "supersededRenders",
    "staleReplies",
    "pendingRenderHighWater",
  ])
    add(`${key}/${metric}`, row.traffic[metric])
  add(
    `${key}/acceptedBatchesPerSecond`,
    (row.whileEditing.workerBatches * 1000) / row.elapsedMs,
  )
  for (const metric of [
    "ScriptDuration",
    "RecalcStyleDuration",
    "LayoutDuration",
  ])
    add(`${key}/wholeJob-${metric}Ms`, row.cdpWholeJob[metric] * 1000)
}
const summary = Object.fromEntries(
  [...groups.entries()].map(([key, values]) => [key, distribution(values)]),
)
const getArg = (name) => {
  const index = process.argv.indexOf(name)
  return index < 0 ? null : process.argv[index + 1]
}
const freeze = getArg("--freeze"),
  compare = getArg("--compare")
if (freeze || compare) {
  if (
    data.live.some(
      (row) =>
        row.visibilityAtStart !== "visible" ||
        row.visibilityAtEnd !== "visible",
    )
  )
    throw new Error("Uncontrolled live-page visibility")
  if (
    data.engine.length !==
      data.independentWorkerPairs *
        2 *
        data.info.fixtures.length *
        data.info.tasks.length ||
    data.live.length !==
      data.independentWorkerPairs * 2 * data.info.scenarios.length
  )
    throw new Error("Unexpected worker matrix size")
  const seen = new Set()
  for (const row of data.engine) {
    const key = `${row.pair}/${row.fixture}/${row.task}/${row.mode}`
    if (
      seen.has(key) ||
      row.runs.filter((r) => !r.warmup).length !== data.info.plan.samples ||
      row.runs.filter((r) => r.warmup).length !== data.info.plan.warmups
    )
      throw new Error(`Duplicate worker or changed sample count ${key}`)
    seen.add(key)
  }
  const liveSeen = new Set(
    data.live.map((row) => `${row.pair}/${row.scenario}/${row.mode}`),
  )
  for (let pair = 0; pair < data.independentWorkerPairs; pair++)
    for (const mode of ["typescript", "wasm"]) {
      for (const fixture of data.info.fixtures)
        for (const task of data.info.tasks)
          if (!seen.has(`${pair}/${fixture}/${task}/${mode}`))
            throw new Error("Incomplete engine matrix")
      for (const scenario of data.info.scenarios)
        if (!liveSeen.has(`${pair}/${scenario}/${mode}`))
          throw new Error("Incomplete live matrix")
    }
  if (data.appStressPlan) {
    if (
      data.appStress.length !==
      data.independentWorkerPairs * 2 * data.appStressPlan.points.length
    )
      throw new Error("Unexpected app stress matrix size")
    const seenApp = new Set(
      (data.appStress ?? []).map(
        (row) => `${row.pair}/${row.points}/${row.mode}`,
      ),
    )
    for (let pair = 0; pair < data.independentWorkerPairs; pair++)
      for (const points of data.appStressPlan.points)
        for (const mode of ["typescript", "wasm"])
          if (!seenApp.has(`${pair}/${points}/${mode}`))
            throw new Error("Incomplete app stress matrix")
    if (seenApp.size !== data.appStress.length)
      throw new Error("Duplicate app stress workers")
  }
  if (liveSeen.size !== data.live.length)
    throw new Error("Duplicate live workers")
}
if (freeze) {
  if (
    data.info.plan.schema !== 2 ||
    (data.appStressPlan && data.appStressPlan.schema !== 2)
  )
    throw new Error(
      "Freeze requires reviewed harness schema 2; retain legacy evidence and recapture a paired baseline",
    )
  if (existsSync(freeze))
    throw new Error(
      "Refusing to overwrite frozen gates; choose a fresh timestamped file",
    )
  if (data.independentWorkerPairs < 5)
    throw new Error("Freeze requires at least five independent pairs")
  const thresholds = Object.fromEntries(
    Object.entries(summary).map(([key, values]) => {
      const counter =
        /(?:\/|scheduler-)(stalls|late|behind|pendingRenderHighWater)$/.test(
          key,
        )
      // Operational guardrails from measured independent-worker spread, not CIs.
      const limit = counter
        ? values.max
        : Math.max(
            values.p50 * 1.5,
            values.max * 1.2,
            values.p50 +
              (/Ms$|\/maxGap$|scheduler-(maxGap|max)$/.test(key) ? 0.5 : 1),
          )
      return [
        key,
        {
          baseline: values,
          direction: key.endsWith("acceptedBatchesPerSecond")
            ? "minimum"
            : "maximum",
          limit: key.endsWith("acceptedBatchesPerSecond")
            ? Math.min(
                values.p50 * 0.5,
                values.max === 0 ? 0 : Math.min(...groups.get(key)) * 0.8,
              )
            : limit,
        },
      ]
    }),
  )
  writeFileSync(
    freeze,
    JSON.stringify(
      {
        schema: 2,
        harnessSchema: data.info.plan.schema,
        baselineRevision: data.revision,
        environment: data.environment,
        appStressPlan: data.appStressPlan ?? null,
        phaseConditions: data.phaseConditions,
        plan: data.info.plan,
        matrix: {
          fixtures: data.info.fixtures,
          tasks: data.info.tasks,
          scenarios: data.info.scenarios,
        },
        independentWorkerPairs: data.independentWorkerPairs,
        thresholds,
      },
      null,
      2,
    ) + "\n",
  )
}
if (compare) {
  const gates = JSON.parse(readFileSync(compare, "utf8"))
  if (gates.schema !== 1 && gates.schema !== 2)
    throw new Error("Unsupported comparison gate schema")
  const harnessSchema = gates.schema === 1 ? 1 : gates.harnessSchema
  if (
    harnessSchema !== data.info.plan.schema ||
    (data.appStressPlan && data.appStressPlan.schema !== harnessSchema)
  )
    throw new Error(
      "Incompatible harness schema; retain the old gates and recapture a paired pre-binary baseline",
    )
  if (
    JSON.stringify(gates.appStressPlan ?? null) !==
      JSON.stringify(data.appStressPlan ?? null) ||
    JSON.stringify(gates.phaseConditions) !==
      JSON.stringify(data.phaseConditions) ||
    JSON.stringify(gates.matrix) !==
      JSON.stringify({
        fixtures: data.info.fixtures,
        tasks: data.info.tasks,
        scenarios: data.info.scenarios,
      }) ||
    JSON.stringify(gates.plan) !== JSON.stringify(data.info.plan) ||
    data.independentWorkerPairs < gates.independentWorkerPairs ||
    data.environment.cpu !== gates.environment.cpu ||
    data.environment.browserVersion.product !==
      gates.environment.browserVersion.product
  )
    throw new Error(
      "Incompatible plan, independent-worker count, CPU or browser; recapture a paired baseline",
    )
  const failures = []
  for (const [key, gate] of Object.entries(gates.thresholds)) {
    const actual = summary[key]
    if (!actual || actual.count < gate.baseline.count)
      failures.push(`${key}: missing workers`)
    else if (
      gate.direction === "minimum"
        ? actual.p50 < gate.limit
        : actual.p50 > gate.limit
    )
      failures.push(
        `${key}: ${actual.p50} ${gate.direction === "minimum" ? "<" : ">"} ${gate.limit}`,
      )
  }
  if (failures.length) {
    process.stderr.write(failures.join("\n") + "\n")
    process.exitCode = 1
  }
}
process.stdout.write(
  JSON.stringify(
    {
      revision: data.revision,
      harnessSchema: data.info.plan.schema,
      independentWorkerPairs: data.independentWorkerPairs,
      aggregation:
        "median of per-worker medians; live metrics median of independent runs; p95 >=20 independent workers, p99 >=100; exploratory order statistics",
      summary,
    },
    null,
    2,
  ) + "\n",
)
