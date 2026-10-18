import {
  type BinaryCommand,
  type BinaryResult,
  createActions,
  DEFAULT_ACCENT_AMOUNT,
  decodeBinaryRecord,
  Engine,
  type EngineFactory,
  type EngineLike,
  type EngineOptions,
  type EngineRender,
  type EngineSnapshot,
  enginePatch,
  inspectBinaryMessage,
  maxWasmRenderBudget,
  type PatchJSON,
  RENDER_BUDGET,
  type WasmRuntime,
} from "@midiseq/core"

import { deltaCommands, diffPatch } from "./patchDelta"

// Resident WASM engines for the batch workers (preview, MIDI and audio
// export). Rules, which performance/batchBench/README.md measures against:
// - A pool holds at most two handles (`capacity <= 2`): one per concurrent
//   job kind the worker runs, so a third lease fails loudly ("busy") rather
//   than growing native memory.
// - A lease is reset to the handle's initial snapshot before use and marked
//   busy until the core's `finally` releases it; using a released lease throws.
// - Patches reach the handle by reference diff (patchDelta.ts) when they can,
//   by full runtimePatch otherwise; the handle's revision is its own.
/** Worker-owned handles. A lease is reset before use and released by core's
 * finally blocks. No profiling hook: performance/batchBench wraps
 * `runtime.batchBuffer` and the runtime's `onMeasurement` instead (#381). */
export class ResidentBatchEngines {
  private handles: NativeBatchEngine[] = []
  private disposed = false
  constructor(
    private readonly runtime: WasmRuntime,
    private readonly capacity = 2,
  ) {
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 2)
      throw new Error("Invalid batch cache capacity")
  }
  get size() {
    return this.handles.length
  }
  readonly factory: EngineFactory = (patch, options = {}) => {
    if (this.disposed) throw new Error("Batch owner disposed")
    let handle =
      this.handles.find((h) => !h.busy && h.patch === patch) ??
      this.handles.find((h) => !h.busy)
    if (!handle) {
      if (this.handles.length === this.capacity)
        throw new Error("Batch engines busy")
      handle = new NativeBatchEngine(this.runtime, patch, options)
      this.handles.push(handle)
    }
    return handle.lease(patch, options)
  }
  dispose() {
    if (this.disposed) return
    this.disposed = true
    for (const handle of this.handles) handle.dispose()
    this.handles = []
  }
}

class NativeBatchEngine {
  busy = false
  private dead = false
  private id: number | null = null
  private revision = 0
  private status = { position: 0, isStarted: false, nextStepBeat: 0 }
  private initial: {
    patch: PatchJSON
    seed: number
    snapshot: EngineSnapshot
  } | null = null
  private actions = createActions()
  private selectedVoice: EngineLike["selectedVoice"] = 0
  private accentAmount = DEFAULT_ACCENT_AMOUNT
  constructor(
    private readonly runtime: WasmRuntime,
    public patch: PatchJSON,
    options: EngineOptions,
  ) {
    const created = this.invoke([
      { kind: "runtimeCreate", patch: enginePatch(patch), options },
    ]).find((r) => r.kind === "created")
    if (created?.kind !== "created")
      throw new Error("Batch engine create missing")
    this.id = created.engine
  }
  private invoke(
    commands: BinaryCommand[],
    revision = this.revision,
  ): BinaryResult[] {
    if (this.dead) throw new Error("Batch engine disposed")
    const bytes = this.runtime.batchBuffer(commands, {
      engine: this.id,
      revision,
    })
    const records: BinaryResult[] = []
    // Only the formatter on this worker materializes events. Native memory is never borrowed.
    inspectBinaryMessage(bytes).forEachRecord((view) => {
      const record = decodeBinaryRecord(view) as BinaryResult
      if (record.kind === "status") this.status = record
      records.push(record)
    })
    this.revision = revision
    return records
  }
  lease(patch: PatchJSON, options: EngineOptions): EngineLike {
    // Keep one immutable initial snapshot per handle/patch/seed. Warm jobs neither
    // construct a TS engine nor rebuild its runtime. Caller continuation wins.
    const seed = options.seed ?? 1
    if (
      !options.from &&
      (this.initial?.patch !== patch || this.initial.seed !== seed)
    ) {
      this.initial = {
        patch,
        seed,
        snapshot: new Engine(patch, { seed }).snapshot(),
      }
    }
    const from = options.from ?? this.initial?.snapshot
    if (!from) throw new Error("Batch reset snapshot missing")
    const commands: BinaryCommand[] = []
    if (this.patch !== patch) commands.push(...this.patchCommands(patch))
    commands.push(
      { kind: "restore", snapshot: from },
      {
        kind: "controls",
        actions: from.actions,
        selectedVoice: from.selectedVoice,
        accentAmount: options.accentAmount ?? DEFAULT_ACCENT_AMOUNT,
      },
    )
    this.invoke(commands, this.revision + (this.patch === patch ? 0 : 1))
    this.patch = patch
    this.actions = { ...from.actions }
    this.selectedVoice = from.selectedVoice
    this.accentAmount = options.accentAmount ?? DEFAULT_ACCENT_AMOUNT
    this.busy = true
    let released = false
    const check = () => {
      if (released || this.dead) throw new Error("Batch lease disposed")
    }
    const call = (commands: BinaryCommand[]) => {
      check()
      return this.invoke(commands)
    }
    const values = () => [
      this.actions.hold,
      this.actions.sync,
      this.actions.flip,
      this.actions.transpose,
      this.selectedVoice,
      this.accentAmount,
    ]
    let synced = values()
    const controls = (): BinaryCommand[] => {
      const next = values()
      if (next.every((value, index) => Object.is(value, synced[index])))
        return []
      synced = next
      return [
        {
          kind: "controls",
          actions: this.actions,
          selectedVoice: this.selectedVoice,
          accentAmount: this.accentAmount,
        },
      ]
    }
    const owner = this
    return {
      get position() {
        check()
        return owner.status.position
      },
      get isStarted() {
        check()
        return owner.status.isStarted
      },
      get nextStepBeat() {
        check()
        return owner.status.nextStepBeat
      },
      get actions() {
        check()
        return owner.actions
      },
      set actions(value) {
        check()
        owner.actions = value
      },
      get selectedVoice() {
        check()
        return owner.selectedVoice
      },
      set selectedVoice(value) {
        check()
        owner.selectedVoice = value
      },
      get accentAmount() {
        check()
        return owner.accentAmount
      },
      set accentAmount(value) {
        check()
        owner.accentAmount = value
      },
      getPatch: () => {
        check()
        return this.patch
      },
      setPatch: (next) => {
        check()
        if (next === this.patch) return
        this.invoke(this.patchCommands(next), this.revision + 1)
        this.patch = next
      },
      setActions: (actions) => {
        check()
        this.actions = { ...this.actions, ...actions }
        call(controls())
      },
      queueStep: (step) => {
        call([{ kind: "queue", step }])
      },
      start: (beat = 0, from = null) => {
        call([...controls(), { kind: "start", beat, from }])
      },
      stop: (beat) =>
        call([{ kind: "stop", beat }]).flatMap((r) =>
          r.kind === "event" ? [r.event] : [],
        ),
      snapshot: () => {
        const found = call([...controls(), { kind: "snapshot" }]).find(
          (r) => r.kind === "snapshot",
        )
        if (found?.kind !== "snapshot")
          throw new Error("Batch snapshot missing")
        return found.snapshot as EngineSnapshot
      },
      render: (beat, budget = RENDER_BUDGET): EngineRender => {
        // Core's streaming consumers use the finite render budget; never allocate an
        // unbounded native response even when a caller asks for an infinite budget.
        const records = call([
          ...controls(),
          {
            kind: "render",
            beat,
            budget: Math.min(budget, maxWasmRenderBudget(this.patch)),
          },
        ])
        const rendered = records.find((r) => r.kind === "rendered")
        if (rendered?.kind !== "rendered")
          throw new Error("Batch render missing")
        return {
          done: rendered.done,
          beat: rendered.beat,
          spent: rendered.spent,
          events: records.flatMap((r) => (r.kind === "event" ? [r.event] : [])),
        }
      },
      dispose: () => {
        if (!released) {
          released = true
          this.busy = false
        }
      },
    }
  }
  private patchCommands(next: PatchJSON): BinaryCommand[] {
    const delta = diffPatch(this.patch, next)
    return delta
      ? deltaCommands(delta, this.revision, this.revision + 1)
      : [{ kind: "runtimePatch", patch: enginePatch(next) }]
  }

  dispose() {
    if (this.dead) return
    try {
      this.invoke([{ kind: "dispose" }])
    } finally {
      this.dead = true
      this.busy = false
    }
  }
}
