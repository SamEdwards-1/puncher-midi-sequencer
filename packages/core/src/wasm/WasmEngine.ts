import { createActions, RENDER_BUDGET } from "../engine/contract"
import type {
  EngineActions,
  EngineOptions,
  EngineRender,
  EngineSnapshot,
} from "../engine/Engine"
import type { EngineEvent } from "../engine/events"
import { modulationLookup } from "../entities/lookup"
import {
  modulatedVoice,
  modulationRange,
  rhythmVoice,
} from "../entities/modulation"
import {
  isRhythmSetting,
  presetDot,
  presetLoopBeats,
} from "../entities/rhythmModulation"
import type { PatchJSON, StepIndex, VoiceIndex } from "../entities/types"

/**
 * The patch as the Rust engine takes it. That engine has no presets and no
 * Euclidean code, so what a voice's rhythm modulations draw is worked out
 * here, by the rules in rhythmModulation.ts, and handed over beside the
 * patch (model.rs Patch::rhythms and Patch::presets):
 * - `rhythms`, by voice then step: the dots and length the step's Euclidean
 *   values draw (rhythmVoice), null where it plays the voice as drawn.
 * - `presets`, by voice, null for a voice whose Preset isn't modulated: its
 *   CC; `dots`, by place in the modulation's range — the place a CC value
 *   stands for, as the engine reads any modulation — the voice's dots as
 *   that value draws them (presetDot), null for one that plays them as
 *   drawn; and `loops`, by step, how many beats from the step's start its
 *   envelope counts for (presetLoopBeats). The Rust engine reads the
 *   envelope where each dot starts, or at 0 past the loop, as presetTime.
 *   A custom preset's dots come from the patch's customPresets here, so
 *   Rust never sees those (serde leaves the unknown field behind).
 * A patch with no rhythm modulation goes as it is.
 */
export const enginePatch = (patch: PatchJSON): PatchJSON => {
  if (
    !patch.modulations.some(
      ({ target }) =>
        target.kind === "voice" && isRhythmSetting(target.setting),
    )
  ) {
    return patch
  }
  const lookup = modulationLookup(patch.modulations)
  const rhythms = patch.voices.map((own, voice) =>
    patch.steps.map((_, step) => {
      const drawn = rhythmVoice(patch, voice as VoiceIndex, step)
      return drawn === own
        ? null
        : { pattern: drawn.pattern, patternLength: drawn.patternLength }
    }),
  )
  const presets = patch.voices.map((own, voice) => {
    const modulation = lookup.presets[voice]
    if (modulation === undefined) {
      return null
    }
    return {
      cc: modulation.cc,
      dots: modulationRange(modulation).map((value) =>
        presetDot(own, value, 0, patch.customPresets) === null
          ? null
          : own.pattern.map((_, dot) =>
              presetDot(own, value, dot, patch.customPresets),
            ),
      ),
      loops: patch.steps.map((_, step) =>
        presetLoopBeats(modulatedVoice(patch, voice as VoiceIndex, step, 0)),
      ),
    }
  })
  return { ...patch, rhythms, presets } as PatchJSON
}

interface EngineExports extends WebAssembly.Exports {
  memory: WebAssembly.Memory
  abi_version(): number
  alloc(length: number): number
  dealloc(pointer: number, length: number): void
  invoke(pointer: number, length: number): number
  response_len(): number
}
interface Status {
  position: number
  isStarted: boolean
  nextStepBeat: number
}

/** Lossless runtime sentinels; undefined fields retain JSON's omission semantics. */
export const encodeEngineJSON = (value: unknown): string =>
  JSON.stringify(value, function (key, value) {
    // Envelope identity uses JS object keys in snapshots. Keep String(id)
    // exactly, including negative and large schema-valid integers.
    if (key === "id" && Array.isArray(this.points)) return String(value)
    return typeof value === "number" && Number.isNaN(value)
      ? "#NaN"
      : value === Infinity
        ? "#Infinity"
        : value === -Infinity
          ? "#-Infinity"
          : value
  })
export const decodeEngineJSON = (text: string): unknown => {
  // Finite event batches need no recursive JS reviver per event/property.
  // Snapshots containing runtime sentinels use the lossless slow path.
  if (!text.includes('"#')) return JSON.parse(text)
  return JSON.parse(text, (_key, value) =>
    value === "#NaN"
      ? NaN
      : value === "#Infinity"
        ? Infinity
        : value === "#-Infinity"
          ? -Infinity
          : value,
  )
}

/** One module per worker. Every engine's patch/index/runtime lives in its handle. */
export class WasmRuntime {
  private readonly exports: EngineExports
  private readonly encoder = new TextEncoder()
  private readonly decoder = new TextDecoder()

  constructor(instance: WebAssembly.Instance) {
    this.exports = instance.exports as EngineExports
    if (this.exports.abi_version() !== 1) {
      throw new Error("Unsupported sequencer WASM ABI")
    }
  }

  call(request: unknown): { ok: unknown; status?: Status } {
    const input = this.encoder.encode(encodeEngineJSON(request))
    const pointer = this.exports.alloc(input.length)
    try {
      new Uint8Array(this.exports.memory.buffer, pointer, input.length).set(
        input,
      )
      const output = this.exports.invoke(pointer, input.length)
      // invoke may grow memory: always take a fresh view after calling it.
      const result = decodeEngineJSON(
        this.decoder.decode(
          new Uint8Array(
            this.exports.memory.buffer,
            output,
            this.exports.response_len(),
          ),
        ),
      ) as { ok: unknown; status?: Status; error?: string }
      if (result.error !== undefined) throw new Error(result.error)
      return result
    } finally {
      this.exports.dealloc(pointer, input.length)
    }
  }

  get memoryBytes(): number {
    return this.exports.memory.buffer.byteLength
  }

  createEngine = (patch: PatchJSON, options: EngineOptions = {}): WasmEngine =>
    new WasmEngine(this, patch, options)
}

/** The numerical implementation is Rust; this class only marshals coarse calls. */
export class WasmEngine {
  private readonly id: number
  private status: Status = { position: 0, isStarted: false, nextStepBeat: 0 }
  private disposed = false
  private controls = ""
  actions: EngineActions
  selectedVoice: VoiceIndex
  accentAmount: number

  constructor(
    private readonly wasm: WasmRuntime,
    private patch: PatchJSON,
    options: EngineOptions = {},
  ) {
    this.actions = structuredClone(options.from?.actions ?? createActions())
    this.selectedVoice = options.from?.selectedVoice ?? 0
    this.accentAmount = options.accentAmount ?? 20
    this.id = wasm.call({
      op: "create",
      patch: enginePatch(patch),
      ...options,
      seed: (options.seed ?? 1) >>> 0,
    }).ok as number
    this.call("status")
  }

  private call(op: string, fields: object = {}): unknown {
    if (this.disposed) throw new Error("Sequencer engine was disposed")
    const result = this.wasm.call({ op, id: this.id, ...fields })
    if (result.status) this.status = result.status
    return result.ok
  }

  get position(): StepIndex {
    return this.status.position
  }
  get isStarted(): boolean {
    return this.status.isStarted
  }
  get nextStepBeat(): number {
    return this.status.nextStepBeat
  }
  getPatch(): PatchJSON {
    return this.patch
  }
  setPatch(patch: PatchJSON): void {
    this.call("patch", { patch: enginePatch(patch) })
    this.patch = patch
  }
  setActions(actions: Partial<EngineActions>): void {
    this.actions = { ...this.actions, ...actions }
    this.syncControls()
  }
  private syncControls(): void {
    const controls = {
      actions: this.actions,
      selectedVoice: this.selectedVoice,
      accentAmount: this.accentAmount,
    }
    const encoded = JSON.stringify(controls)
    if (encoded !== this.controls) {
      this.call("actions", controls)
      this.controls = encoded
    }
  }
  queueStep(step: StepIndex | null): void {
    this.call("queue", { step })
  }
  start(beat = 0, from: StepIndex | null = null): void {
    this.syncControls()
    this.call("start", { beat, from })
  }
  stop(beat: number): EngineEvent[] {
    return this.call("stop", { beat }) as EngineEvent[]
  }
  snapshot(): EngineSnapshot {
    this.syncControls()
    return this.call("snapshot") as EngineSnapshot
  }
  restore(snapshot: EngineSnapshot): void {
    this.actions = structuredClone(snapshot.actions)
    this.selectedVoice = snapshot.selectedVoice
    this.call("restore", { snapshot })
    this.controls = ""
  }
  render(beat: number, budget = RENDER_BUDGET): EngineRender {
    this.syncControls()
    return this.call("render", { beat, budget }) as EngineRender
  }
  dispose(): void {
    if (!this.disposed) {
      this.call("dispose")
      this.disposed = true
    }
  }
}

let initializing: Promise<WasmRuntime> | undefined

/** Rejection is retained; consumers report worker failure, never render on the page. */
export const loadWasmRuntime = (): Promise<WasmRuntime> => {
  initializing ??= (async () => {
    const response = await fetch(new URL("./engine.wasm", import.meta.url))
    if (!response.ok) {
      throw new Error(`Sequencer WASM download failed (${response.status})`)
    }
    const { instance } = await WebAssembly.instantiate(
      await response.arrayBuffer(),
    )
    return new WasmRuntime(instance)
  })()
  return initializing
}
