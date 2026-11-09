import {SERVICE_TRANSPORT_SCHEMA,TRANSPORT_SCHEMA,transportCounters} from "../../app/src/performance/boundary/transportObservation.ts"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { test } from "node:test"

const root = fileURLToPath(new URL("./", import.meta.url))
const baseline = JSON.parse(
  readFileSync(join(root, "baseline/results.json"), "utf8"),
)
const gates = join(root, "baseline/gates.json")
const compare = (data, gateOverride, analyzeOnly = false) => {
  const directory = mkdtempSync(join(tmpdir(), "midiseq-gate-review-"))
  const input = join(directory, "results.json")
  const gateInput = join(directory, "gates.json")
  try {
    writeFileSync(input, JSON.stringify(data))
    if (gateOverride) writeFileSync(gateInput, JSON.stringify(gateOverride))
    return spawnSync(
      process.execPath,
      [
        join(root, "analyze.mjs"),
        input,
        ...(analyzeOnly ? [] : ["--compare", gateOverride ? gateInput : gates]),
      ],
      { encoding: "utf8", timeout: 30000, maxBuffer: 2 * 1024 * 1024 },
    )
  } finally {
    unlinkSync(input)
    if (gateOverride) unlinkSync(gateInput)
    rmdirSync(directory)
  }
}

const rejected = (data) => {
  const result = compare(data)
  assert.equal(result.error, undefined)
  assert.equal(result.status, 1, result.stderr)
  assert.match(
    result.stderr,
    /Failed live workload|Failed app stress run|Unexpected (worker|app stress) matrix size/,
  )
}
test("rejects a TypeScript service worker mislabeled as a WASM run", () => {
  const data = structuredClone(baseline)
  const row = data.live.find((row) => row.mode === "wasm")
  row.worker.backend = "typescript"
  rejected(data)
})
test("rejects a TypeScript app worker mislabeled as a WASM run", () => {
  const data = structuredClone(baseline)
  const row = data.appStress.find((row) => row.mode === "wasm")
  row.workerAtEnd.backend = "typescript"
  rejected(data)
})
test("rejects extra unplanned engine workers that would skew aggregation", () => {
  const data = structuredClone(baseline)
  data.engine.push({ ...data.engine[0], pair: 999 })
  rejected(data)
})
test("rejects extra unplanned app fixtures that would escape matrix checks", () => {
  const data = structuredClone(baseline)
  data.appStress.push({ ...data.appStress[0], points: 512 })
  rejected(data)
})
test("rejects an app stream whose actual requested cadence differs from its plan", () => {
  const data = structuredClone(baseline)
  data.appStress[0].requestedCadenceMs = 4
  rejected(data)
})
test("rejects an app stream that did not retain its expected final value", () => {
  const data = structuredClone(baseline)
  data.appStress[0].finalValue = 17
  rejected(data)
})
test("rejects a caught round-preview failure during the active app stream", () => {
  const data = structuredClone(baseline)
  data.appStress[0].whileEditing.rounds.failures = 1
  rejected(data)
})
test("rejects a caught round-preview failure reported by a service run", () => {
  const data = structuredClone(baseline)
  data.live[0].rounds = { failures: 1 }
  rejected(data)
})

test("rejects unsupported frozen gate schemas instead of assuming compatibility", () => {
  const gateOverride = JSON.parse(readFileSync(gates, "utf8"))
  gateOverride.schema = 999
  const result = compare(baseline, gateOverride)
  assert.equal(result.status, 1, result.stderr)
  assert.match(result.stderr, /Unsupported comparison gate schema/)
})

test("rejects unsupported diagnostic format before comparing incompatible timing gates", () => {
  const data = structuredClone(baseline)
  data.info.plan.diagnosticSchema = 1
  const row = data.engine.find((row) => row.mode === "wasm")
  row.abiVersion = 2
  row.diagnostic.diagnosticFormat = { schema: 99, abiVersion: 2, encoding: "json" }
  const result = compare(data)
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /Unsupported or mismatched diagnostic format/)
})
test("rejects unsupported diagnostic adapter schema before freezing or comparing", () => {
  const data = structuredClone(baseline)
  data.info.plan.diagnosticSchema = 99
  const result = compare(data)
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /Unsupported diagnostic adapter schema/)
})


test("rejects missing binary transport observation instead of accepting zero sends", () => {
  const data = structuredClone(baseline)
  data.appStressPlan.transportSchema = TRANSPORT_SCHEMA
  const result = compare(data)
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /Missing playback transport observation/)
})
test("rejects unsupported transport schema rather than reusing old metric semantics", () => {
  const data = structuredClone(baseline)
  data.appStressPlan.transportSchema = 99
  const result = compare(data)
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /Unsupported playback transport schema/)
})


test("rejects missing service-live transport evidence instead of reporting detached buffers as objects", () => {
  const data = structuredClone(baseline)
  data.info.plan.serviceTransportSchema = SERVICE_TRANSPORT_SCHEMA
  const result = compare(data, undefined, true)
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /Missing or unsupported service transport observation/)
})
test("rejects unknown service transport versions before deriving misleading metrics", () => {
  const data = structuredClone(baseline)
  data.info.plan.serviceTransportSchema = 99
  const result = compare(data, undefined, true)
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /Unsupported service transport schema/)
})


// Synthetic counter fixture only; never used as measurement evidence.
const currentServiceEvidence=()=>{
 const data=structuredClone(baseline);data.info.plan.serviceTransportSchema=SERVICE_TRANSPORT_SCHEMA
 for(const row of data.live)row.audit={schema:SERVICE_TRANSPORT_SCHEMA,sentMessages:1,receivedMessages:1,sentObjectJSONShapeBytes:0,receivedObjectJSONShapeBytes:0,sentArrayBufferBytes:0,receivedArrayBufferBytes:0,pendingRenderHighWater:0,pendingAtEnd:0,transport:{...transportCounters(),objectPackets:1,objectReplies:1,commandRecords:1,replyRecords:1,patchCommands:1,commandTags:{patch:1},replyTags:{batch:1}}}
 return data
}
const combine = (data, appEnvironment) => {
 const directory = mkdtempSync(join(tmpdir(), "midiseq-combine-guards-"))
 const engine = join(directory, "engine.json"), live = join(directory, "live.json"), output = join(directory, "combined.json"), app = join(directory, "app.json")
 try {
  writeFileSync(engine, JSON.stringify({ ...data, live: [], appStress: [] }))
  writeFileSync(live, JSON.stringify({ ...data, engine: [], appStress: [] }))
  if (appEnvironment) writeFileSync(app, JSON.stringify({ ...data, engine: [], live: [], environment: appEnvironment }))
  const result = spawnSync(process.execPath, [join(root, "combine.mjs"), engine, live, output, ...(appEnvironment ? [app] : [])], { encoding: "utf8", timeout: 30000, maxBuffer: 2 * 1024 * 1024 })
  return { ...result, output: existsSync(output) ? JSON.parse(readFileSync(output, "utf8")) : null }
 } finally {
  for (const file of [engine, live, output, app]) if (existsSync(file)) unlinkSync(file)
  rmdirSync(directory)
 }
}

test("rejects app phases from a different environment while preserving phase-specific flags", () => {
 const environment = { ...baseline.environment, flags: "app phase focus and instrumentation flags" }
 const accepted = combine(baseline, environment)
 assert.equal(accepted.status, 0, accepted.stderr)
 assert.equal(accepted.output.phases[2].flags, environment.flags)
 assert.equal(accepted.output.environment.flags, baseline.environment.flags)
 for (const [key, value] of [
  ["platform", "other-platform"], ["osRelease", "other-release"],
  ["logicalCPUs", baseline.environment.logicalCPUs + 1],
  ["totalMemoryBytes", baseline.environment.totalMemoryBytes + 1],
  ["node", "v99.0.0"], ["browser", "other-browser-path"],
  ["browserVersion", { ...baseline.environment.browserVersion, jsVersion: "other-js-version" }],
 ]) {
  const rejected = combine(baseline, { ...environment, [key]: value })
  assert.equal(rejected.error, undefined)
  assert.equal(rejected.status, 1, `${key}: ${rejected.stderr}`)
  assert.match(rejected.stderr, /Different app stress environment/, key)
  assert.equal(rejected.output, null, `${key}: incompatible evidence was written`)
 }
})

test("rejects inconsistent snapshot counter evidence before analyzer output",()=>{
 const data=currentServiceEvidence();data.live[0].audit.transport.replySnapshotFrames=1;data.live[0].audit.transport.replySnapshotRounds=1
 const result=compare(data,undefined,true);assert.equal(result.status,1,result.stderr);assert.match(result.stderr,/Inconsistent playback transport record counts/)
})
test("preserves legacy phase combination but rejects inconsistent new snapshot counters",()=>{
 const old=combine(baseline);assert.equal(old.status,0,old.stderr)
 const data=currentServiceEvidence();data.live[0].audit.transport.replySnapshotFrames=1;data.live[0].audit.transport.replySnapshotRounds=1
 const result=combine(data);assert.equal(result.status,1,result.stderr);assert.match(result.stderr,/Inconsistent playback transport record counts/)
})
