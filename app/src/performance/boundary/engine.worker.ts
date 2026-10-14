import {
  createEngine,
  type EngineFactory,
  exportStepMidi,
  loadWasmRuntime,
  type PatchJSON,
  previewStep,
  type WasmRuntime,
} from "@midiseq/core"
import {
  decodeEngineJSON,
  encodeEngineJSON,
} from "../../../../packages/core/src/wasm/WasmEngine"
import { audioTimeline } from "../../audio/renderAudio"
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

/** Diagnostic-only clone of current ABI call. Keep uninstrumented samples separate.
 * invoke includes Rust JSON decode/compute/encode: never label it pure compute.
 * Private export access is contained here; a future ABI needs its own adapter.
 */
function instrument(wasm: WasmRuntime) {
  const exports = (
    wasm as unknown as {
      exports: {
        memory: WebAssembly.Memory
        alloc(n: number): number
        dealloc(p: number, n: number): void
        invoke(p: number, n: number): number
        response_len(): number
      }
    }
  ).exports
  const original = wasm.call.bind(wasm)
  const encoder = new TextEncoder(),
    decoder = new TextDecoder()
  const timed = <T>(stage: string, action: () => T): T => {
    const t = performance.now()
    try {
      return action()
    } finally {
      if (stages) stages[stage] = (stages[stage] ?? 0) + performance.now() - t
    }
  }
  wasm.call = (request) => {
    if (!stages) return original(request)
    const text = timed("jsonEncodeMs", () => encodeEngineJSON(request))
    const bytes = timed("utf8EncodeMs", () => encoder.encode(text))
    const pointer = timed("allocateMs", () => exports.alloc(bytes.length))
    const operation = (request as { op: string }).op
    stages[`inputBytes/${operation}`] =
      (stages[`inputBytes/${operation}`] ?? 0) + bytes.length
    stages[`calls/${operation}`] = (stages[`calls/${operation}`] ?? 0) + 1
    stages.calls = (stages.calls ?? 0) + 1
    stages.inputBytes = (stages.inputBytes ?? 0) + bytes.length
    stages.copiedToWasmBytes = (stages.copiedToWasmBytes ?? 0) + bytes.length
    try {
      timed("copyToWasmMs", () =>
        new Uint8Array(exports.memory.buffer, pointer, bytes.length).set(bytes),
      )
      const output = timed("invokeIncludesRustJSONMs", () =>
        exports.invoke(pointer, bytes.length),
      )
      const length = exports.response_len()
      stages.outputBytes = (stages.outputBytes ?? 0) + length
      const encoded = timed("utf8DecodeMs", () =>
        decoder.decode(new Uint8Array(exports.memory.buffer, output, length)),
      )
      const result = timed("jsonDecodeMs", () =>
        decodeEngineJSON(encoded),
      ) as ReturnType<WasmRuntime["call"]> & { error?: string }
      if (result.error !== undefined) throw new Error(result.error)
      return result
    } finally {
      timed("deallocateMs", () => exports.dealloc(pointer, bytes.length))
    }
  }
}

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
        instrument(runtime)
      }
      self.postMessage({
        initMs: performance.now() - t,
        memoryBytes: runtime?.memoryBytes ?? null,
      })
      return
    }
    const start = performance.now()
    let constructMs = 0,
      renderMs = 0,
      editMs = 0,
      calls = 0,
      events = 0
    let value: unknown
    stages = data.diagnostic ? {} : null
    const options = { seed: PLAN.seed, accentAmount: 20 }
    if (data.task === "preview" || data.task === "midi") {
      const t = performance.now()
      value =
        data.task === "preview"
          ? previewStep(patch, 0, options, factory)
          : exportStepMidi(
              patch,
              0,
              {
                ...options,
                voices: [0, 1, 2, 3],
                ccs: [],
                layout: "combined",
              },
              factory,
            )
      renderMs = performance.now() - t
    } else if (data.task === "audioEvents") {
      const t = performance.now()
      value = [
        ...audioTimeline(
          patch,
          { ...options, passes: 1, modulationCCs: true },
          factory,
        ),
      ]
      renderMs = performance.now() - t
    } else {
      const t = performance.now()
      const engine = factory(patch, options)
      constructMs = performance.now() - t
      try {
        engine.start()
        // Exclude initial construction and startup from edit/render boundary diagnosis.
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
        const boundary = stages
        stages = null
        value = { outputs, snapshot: engine.snapshot() }
        stages = boundary
      } finally {
        const boundary = stages
        stages = null
        engine.dispose?.()
        stages = boundary
      }
    }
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
      memoryBytes: runtime?.memoryBytes ?? null,
    })
  } catch (error) {
    stages = null
    self.postMessage({ error: String(error) })
  }
}
self.postMessage({ ready: true })
