import { validateDiagnostic } from "./diagnosticFormat"
import { benchmarkFixture, FIXTURES, type Fixture } from "./fixtures"
import { runLive, SCENARIOS } from "./live"
import {
  type Backend,
  canonical,
  jsonBytes,
  PLAN,
  TASKS,
  type Task,
} from "./model"

interface Reply {
  ready?: boolean
  error?: string
  value?: unknown
  diagnosticFormat?: unknown
  diagnosticSetupMs?: unknown
  diagnostic?: Record<string, unknown>
  [key: string]: unknown
}
function ask(worker: Worker, data: unknown): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      worker.onmessage = null
      reject(new Error("Worker deadline"))
    }, 60000)
    worker.onerror = (event) => {
      clearTimeout(timeout)
      reject(new Error(event.message))
    }
    worker.onmessage = ({ data }) => {
      clearTimeout(timeout)
      data.error ? reject(new Error(data.error)) : resolve(data)
    }
    worker.postMessage(data)
  })
}
async function startWorker() {
  const start = performance.now()
  const worker = new Worker(new URL("./engine.worker.ts", import.meta.url), {
    type: "module",
  })
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("Worker boot deadline")),
        30000,
      )
      worker.onerror = (event) => {
        clearTimeout(timer)
        reject(new Error(event.message))
      }
      worker.onmessage = ({ data }) => {
        if (data.ready) {
          clearTimeout(timer)
          resolve()
        }
      }
    })
    return { worker, bootMs: performance.now() - start }
  } catch (error) {
    worker.terminate()
    throw error
  }
}
async function runEngineCase(pair: number, fixture: Fixture, task: Task) {
  const patch = benchmarkFixture(fixture)
  const records = [],
    expected: string[] = []
  for (const mode of (pair % 2
    ? ["wasm", "typescript"]
    : ["typescript", "wasm"]) as Backend[]) {
    const { worker, bootMs } = await startWorker()
    try {
      let t = performance.now()
      const init = await ask(worker, { op: "init", mode, patch })
      const initRoundTripMs = performance.now() - t
      const pings = []
      for (let i = 0; i < 20; i++) {
        t = performance.now()
        await ask(worker, { op: "ping" })
        pings.push(performance.now() - t)
      }
      const runs = []
      for (let i = 0; i < PLAN.warmups + PLAN.samples; i++) {
        t = performance.now()
        const reply = await ask(worker, { op: "run", task })
        const roundTripMs = performance.now() - t
        const compareStart = performance.now()
        const fullValue = canonical(reply.value)
        if (expected[i] === undefined) expected[i] = fullValue
        else if (expected[i] !== fullValue)
          throw new Error(
            `Full parity mismatch ${fixture}/${task}/${pair}/${i}`,
          )
        if (i > 0 && fullValue !== expected[0])
          throw new Error(`Nondeterminism ${fixture}/${task}`)
        const parityCompareMs = performance.now() - compareStart
        const replyObjectJSONBytes = jsonBytes(reply)
        const { value: _value, ...metrics } = reply
        runs.push({
          ...metrics,
          roundTripMs,
          parityCompareMs,
          replyObjectJSONBytes,
          warmup: i < PLAN.warmups,
          parity: true,
        })
      }
      const diagnostic =
        mode === "wasm"
          ? await ask(worker, { op: "run", task, diagnostic: true })
          : null
      if (diagnostic)
        validateDiagnostic({ abiVersion: init.abiVersion, diagnostic })
      if (diagnostic && canonical(diagnostic.value) !== expected[0])
        throw new Error(`Diagnostic changed results ${fixture}/${task}`)
      const { value: _value, ...diagnosticMetrics } = diagnostic ?? {}
      records.push({
        pair,
        fixture,
        task,
        mode,
        bootMs,
        ...init,
        initRoundTripMs,
        initialPatchJSONBytes: jsonBytes(patch),
        sentMessages: 1 + pings.length + runs.length + (diagnostic ? 1 : 0),
        receivedMessages: 2 + pings.length + runs.length + (diagnostic ? 1 : 0),
        pings,
        runs,
        diagnostic: diagnostic ? diagnosticMetrics : null,
      })
    } finally {
      worker.terminate()
    }
  }
  return records
}
const info = {
  backend: import.meta.env.VITE_PLAYBACK_ENGINE,
  production: import.meta.env.PROD,
  userAgent: navigator.userAgent,
  visibility: document.visibilityState,
  plan: PLAN,
  fixtures: FIXTURES,
  tasks: TASKS,
  scenarios: SCENARIOS,
}
Object.assign(window, { boundaryBenchmark: { info, runEngineCase, runLive } })
const status = document.querySelector("#status")
if (status) status.textContent = JSON.stringify(info, null, 2)
