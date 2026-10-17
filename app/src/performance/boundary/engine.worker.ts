import {
  createEngine,
  type EngineFactory,
  exportStepMidi,
  loadWasmRuntime,
  type PatchJSON,
  previewStep,
  WasmRuntime,
} from "@midiseq/core"
import { audioTimeline } from "../../audio/renderAudio"
import {
  createDiagnostics,
  type DiagnosticRuntime,
  type Stages,
} from "./diagnostics"
import { editPatch } from "./fixtures"
import { type Backend, PLAN, type Task } from "./model"

interface Request {
  op: "init" | "run" | "ping"
  mode?: Backend
  patch?: PatchJSON
  task?: Task
  diagnostic?: boolean
}
let patch: PatchJSON
let factory: EngineFactory = createEngine
let runtime: WasmRuntime | undefined
let stages: Record<string, number> | null = null
let diagnostics: ReturnType<typeof createDiagnostics> | undefined

self.onmessage = async ({ data }: MessageEvent<Request>) => {
  try {
    if (data.op === "ping") {
      self.postMessage({ pong: true })
      return
    }
    if (data.op === "init") {
      if (!data.patch) throw new Error("Missing patch")
      patch = data.patch
      const t = performance.now()
      if (data.mode === "wasm") {
        runtime = await loadWasmRuntime()
        factory = runtime.createEngine
        diagnostics = createDiagnostics(
          runtime,
          async () => {
            const response = await fetch(
              new URL(
                "../../../../packages/core/src/wasm/engine.wasm",
                import.meta.url,
              ),
            )
            if (!response.ok)
              throw new Error(
                `Diagnostic WASM load failed (${response.status})`,
              )
            const { instance } = await WebAssembly.instantiate(
              await response.arrayBuffer(),
            )
            // Structural constructor type keeps this harness buildable against ABI1 source;
            // that branch never creates the ABI2 measured runtime.
            const MeasuredRuntime = WasmRuntime as unknown as new (
              instance: WebAssembly.Instance,
              options: { onMeasurement: (sample: Stages) => void },
            ) => DiagnosticRuntime & {
              measureCalls: boolean
              lastMeasurement: Stages
            }
            // diagnostics.ts reads the last sample off the runtime; the
            // runtime itself only reports through onMeasurement (#381).
            const measured = new MeasuredRuntime(instance, {
              onMeasurement: (sample) => {
                measured.lastMeasurement = sample
              },
            })
            return Object.assign(measured, {
              measureCalls: true,
              lastMeasurement: {},
            })
          },
          () => stages,
        )
      }
      self.postMessage({
        initMs: performance.now() - t,
        memoryBytes: runtime?.memoryBytes ?? null,
        abiVersion: diagnostics?.abiVersion ?? null,
      })
      return
    }
    // Separate measured-module fetch/compile/instantiate is setup, outside workerMs.
    const selected = await diagnostics?.forJob(data.diagnostic === true)
    const jobFactory = selected?.factory ?? factory
    const start = performance.now()
    let constructMs = 0,
      renderMs = 0,
      editMs = 0,
      calls = 0,
      events = 0
    let value: unknown
    diagnostics?.flush()
    stages = data.diagnostic ? {} : null
    const options = { seed: PLAN.seed, accentAmount: 20 }
    if (data.task === "preview" || data.task === "midi") {
      const t = performance.now()
      value =
        data.task === "preview"
          ? previewStep(patch, 0, options, jobFactory)
          : exportStepMidi(
              patch,
              0,
              {
                ...options,
                voices: [0, 1, 2, 3],
                ccs: [],
                layout: "combined",
              },
              jobFactory,
            )
      renderMs = performance.now() - t
    } else if (data.task === "audioEvents") {
      const t = performance.now()
      value = [
        ...audioTimeline(
          patch,
          { ...options, passes: 1, modulationCCs: true },
          jobFactory,
        ),
      ]
      renderMs = performance.now() - t
    } else {
      const t = performance.now()
      const engine = jobFactory(patch, options)
      constructMs = performance.now() - t
      try {
        engine.start()
        // Exclude initial construction and startup from edit/render boundary diagnosis.
        diagnostics?.flush()
        if (data.diagnostic) stages = {}
        const outputs = []
        if (
          data.task === "unchanged" ||
          data.task === "scalar" ||
          data.task === "drag"
        ) {
          let current = patch
          for (let i = 1; i <= PLAN.edits; i++) {
            current = editPatch(current, data.task, i)
            const t = performance.now()
            engine.setPatch(current)
            editMs += performance.now() - t
          }
        }
        for (let i = 0; i < PLAN.windows; i++) {
          let attempts = 0
          let done = false
          while (!done) {
            const t = performance.now(),
              result = engine.render(i / 8, PLAN.budget)
            renderMs += performance.now() - t
            calls++
            events += result.events.length
            if (result.spent > PLAN.budget)
              throw new Error("Render budget exceeded")
            outputs.push(result)
            done = result.done
            if (++attempts > 128) throw new Error("Unbounded render")
          }
        }
        diagnostics?.flush()
        const boundary = stages
        stages = null
        value = { outputs, snapshot: engine.snapshot() }
        stages = boundary
      } finally {
        diagnostics?.flush()
        const boundary = stages
        stages = null
        engine.dispose?.()
        stages = boundary
      }
    }
    diagnostics?.flush()
    const workerMs = performance.now() - start
    const diagnostic = stages
    stages = null
    self.postMessage({
      value,
      constructMs,
      renderMs,
      editMs,
      workerMs,
      calls,
      events,
      diagnostic,
      ...(data.diagnostic
        ? {
            diagnosticFormat: selected?.format,
            diagnosticSetupMs: selected?.setupMs,
          }
        : {}),
      memoryBytes: (selected?.runtime ?? runtime)?.memoryBytes ?? null,
    })
  } catch (error) {
    let failure = error
    try {
      diagnostics?.flush()
    } catch (measurementError) {
      failure = measurementError
    }
    stages = null
    self.postMessage({ error: String(failure) })
  }
}
self.postMessage({ ready: true })
