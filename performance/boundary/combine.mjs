import { SERVICE_TRANSPORT_SCHEMA, TRANSPORT_SCHEMA, validateServiceObservation, validateTransportObservation } from "../../app/src/performance/boundary/transportObservation.ts"
/** Joins separately captured engine/live phases without hiding setup failures. */
import { readFileSync, writeFileSync } from "node:fs"
import { basename } from "node:path"
import { isDeepStrictEqual } from "node:util"
const [enginePath, livePath, outPath, appPath] = process.argv.slice(2)
if (!enginePath || !livePath || !outPath)
  throw new Error(
    "Usage: node performance/boundary/combine.mjs <engine-phase.json> <live-phase.json> <combined.json>",
  )
const engine = JSON.parse(readFileSync(enginePath, "utf8"))
const live = JSON.parse(readFileSync(livePath, "utf8"))
for (const key of ["revision", "independentWorkerPairs"])
  if (engine[key] !== live[key]) throw new Error(`Incompatible ${key}`)
for (const key of ["plan", "fixtures", "tasks", "scenarios"])
  if (JSON.stringify(engine.info[key]) !== JSON.stringify(live.info[key]))
    throw new Error(`Incompatible ${key}`)
// Phase-specific browser flags are recorded in phases, not compared as machine identity.
const sameEnvironment = (left, right) => isDeepStrictEqual(
  { ...left, flags: undefined },
  { ...right, flags: undefined },
)
if (!sameEnvironment(engine.environment, live.environment))
  throw new Error("Different environments")
if (!engine.complete || engine.failure) throw new Error("Invalid engine phase")
if ((engine.info.plan.schema === 2 && engine.info.plan.serviceTransportSchema !== SERVICE_TRANSPORT_SCHEMA) || (engine.info.plan.serviceTransportSchema !== undefined && engine.info.plan.serviceTransportSchema !== SERVICE_TRANSPORT_SCHEMA)) throw new Error("Unsupported service transport schema")
if (engine.info.plan.serviceTransportSchema === SERVICE_TRANSPORT_SCHEMA) for (const row of live.live) validateServiceObservation(row.audit, ["scalar", "drag"].includes(row.scenario))
if (
  live.live.some(
    (row) =>
      (engine.info.plan.schema === 2 && !row.rounds) ||
      row.worker.backend !== row.mode ||
      row.rounds?.failures ||
      row.visibilityAtStart !== "visible" ||
      row.visibilityAtEnd !== "visible",
  )
)
  throw new Error("Live visibility was not controlled")
if (
  engine.errors.length ||
  live.errors.length ||
  !live.complete ||
  live.failure ||
  live.engine.length ||
  engine.live.length
)
  throw new Error("Invalid phase capture")
const engineSeen = new Set(
  engine.engine.map((r) => `${r.pair}/${r.fixture}/${r.task}/${r.mode}`),
)
const liveSeen = new Set(
  live.live.map((r) => `${r.pair}/${r.scenario}/${r.mode}`),
)
if (
  engine.engine.length !==
    engine.independentWorkerPairs *
      2 *
      engine.info.fixtures.length *
      engine.info.tasks.length ||
  live.live.length !==
    live.independentWorkerPairs * 2 * live.info.scenarios.length ||
  engineSeen.size !== engine.engine.length ||
  liveSeen.size !== live.live.length
)
  throw new Error("Duplicate worker")
for (let pair = 0; pair < engine.independentWorkerPairs; pair++)
  for (const mode of ["typescript", "wasm"]) {
    for (const fixture of engine.info.fixtures)
      for (const task of engine.info.tasks)
        if (!engineSeen.has(`${pair}/${fixture}/${task}/${mode}`))
          throw new Error("Incomplete engine phase")
    for (const scenario of live.info.scenarios)
      if (!liveSeen.has(`${pair}/${scenario}/${mode}`))
        throw new Error("Incomplete live phase")
  }
const phase = (data, path, kind) => ({
  kind,
  source: basename(path),
  capturedAt: data.capturedAt,
  finishedAt: data.finishedAt ?? null,
  visibility: data.info.visibility,
  flags: data.environment.flags,
  extraction: data.phaseExtraction ?? null,
})
const combined = {
  ...live,
  phaseConditions: {
    engineVisibility: engine.info.visibility,
    liveVisibility: live.info.visibility,
    liveFocusEmulation: live.environment.flags.includes("focus emulation"),
  },
  capturedAt: engine.capturedAt,
  engine: engine.engine,
  phases: [phase(engine, enginePath, "engine"), phase(live, livePath, "live")],
  complete: true,
}
if (appPath) {
  const app = JSON.parse(readFileSync(appPath, "utf8"))
  if (
    !app.complete ||
    app.failure ||
    app.errors.length ||
    app.revision !== engine.revision ||
    app.appStressPlan.schema !== engine.info.plan.schema ||
    app.independentWorkerPairs !== engine.independentWorkerPairs
  )
    throw new Error("Invalid app stress phase")
  if (!sameEnvironment(app.environment, engine.environment))
    throw new Error("Different app stress environment")
  if ((engine.info.plan.schema === 2 && app.appStressPlan.transportSchema !== TRANSPORT_SCHEMA) || (app.appStressPlan.transportSchema !== undefined && app.appStressPlan.transportSchema !== TRANSPORT_SCHEMA)) throw new Error("Unsupported playback transport schema")
  if (app.appStressPlan.transportSchema === TRANSPORT_SCHEMA) for (const row of app.appStress) validateTransportObservation(row.traffic?.transport)
  const seen = new Set(
    app.appStress.map((row) => `${row.pair}/${row.points}/${row.mode}`),
  )
  if (
    app.appStress.length !==
      app.independentWorkerPairs * 2 * app.appStressPlan.points.length ||
    seen.size !== app.appStress.length ||
    app.appStress.some(
      (row) =>
        (engine.info.plan.schema === 2 && !row.roundsBefore) ||
        row.workerAtEnd.backend !== row.mode ||
        row.roundsBefore?.failures ||
        row.whileEditing.rounds.failures ||
        row.afterDrain.rounds.failures ||
        row.requestedCadenceMs !== app.appStressPlan.cadenceMs ||
        row.visibilityAtStart !== "visible" ||
        row.visibilityAtEnd !== "visible" ||
        row.edits !== app.appStressPlan.edits ||
        row.finalValue !== app.appStressPlan.edits % 128,
    )
  )
    throw new Error("Invalid app stress workload")
  for (let pair = 0; pair < app.independentWorkerPairs; pair++)
    for (const points of app.appStressPlan.points)
      for (const mode of ["typescript", "wasm"])
        if (!seen.has(`${pair}/${points}/${mode}`))
          throw new Error("Incomplete app stress matrix")
  combined.appStress = app.appStress
  combined.appStressPlan = app.appStressPlan
  combined.phases.push(phase(app, appPath, "appStress"))
}
writeFileSync(outPath, JSON.stringify(combined, null, 2) + "\n")
