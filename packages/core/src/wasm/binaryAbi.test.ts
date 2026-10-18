import { readFileSync } from "node:fs"
import { describe, expect, it, vi } from "vitest"
import {
  type BinaryIdentity,
  type BinaryMessage,
  BinaryProtocolError,
  decodeBinaryMessage,
  encodeBinaryMessage,
  inspectBinaryMessage,
} from "../binary"
import { Engine } from "../engine/Engine"
import { createDefaultPatch } from "../entities/defaults"
import { debugJSON } from "./engineJSON"
import { type AbiMeasurement, WasmRuntime } from "./WasmRuntime"

// Delegate to the real shared codec so pass counts never bypass validation.
vi.mock("../binary", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../binary")>()
  return {
    ...actual,
    inspectBinaryMessage: vi.fn(actual.inspectBinaryMessage),
    decodeBinaryMessage: vi.fn(actual.decodeBinaryMessage),
  }
})

const instance = async () =>
  (
    await WebAssembly.instantiate(
      readFileSync(new URL("./engine.wasm", import.meta.url)),
    )
  ).instance

describe("binary resident WASM ABI", () => {
  it("accepts legacy JSON envelope IDs when comparing the diagnostic engine", async () => {
    const runtime = new WasmRuntime(await instance()),
      patch = createDefaultPatch()
    for (const id of [-3, 1e21]) {
      patch.steps[0].envelopes = [
        { id, cc: 74, channel: 1, points: [{ time: 0, value: 64 }] },
      ]
      const created = debugJSON(runtime, { op: "create", patch }) as {
        ok: number
      }
      expect(created).toMatchObject({ ok: expect.any(Number) })
      debugJSON(runtime, { op: "start", id: created.ok })
      const rendered = debugJSON(runtime, {
        op: "render",
        id: created.ok,
        beat: 0,
      }) as { ok: { events: unknown[] } }
      expect(rendered.ok.events).toContainEqual(
        expect.objectContaining({ type: "cc", cc: 74, value: 64 }),
      )
      debugJSON(runtime, { op: "dispose", id: created.ok })
    }
  })
  it("validates object runtime responses in one full codec pass without a preceding inspect graph", async () => {
    const runtime = new WasmRuntime(await instance())
    const created = runtime
      .batch([
        { kind: "runtimeCreate", patch: createDefaultPatch(), options: {} },
      ])
      .find((record) => record.kind === "created")
    if (created?.kind !== "created") throw new Error("Missing native handle")
    vi.mocked(inspectBinaryMessage).mockClear()
    vi.mocked(decodeBinaryMessage).mockClear()
    const records = runtime.batch([{ kind: "snapshot" }], {
      engine: created.engine,
    })
    expect(records.some((record) => record.kind === "snapshot")).toBe(true)
    expect(inspectBinaryMessage).not.toHaveBeenCalled()
    expect(decodeBinaryMessage).toHaveBeenCalledTimes(1)
    runtime.batch([{ kind: "dispose" }], { engine: created.engine })
  })

  it("validates resident object results once before committing controls and revision", async () => {
    const runtime = new WasmRuntime(await instance())
    const engine = runtime.createEngine(createDefaultPatch())
    vi.mocked(inspectBinaryMessage).mockClear()
    vi.mocked(decodeBinaryMessage).mockClear()
    const records = engine.applyBatch(
      [{ kind: "controls", actions: { hold: true } }, { kind: "snapshot" }],
      1,
    )
    expect(records.some((record) => record.kind === "snapshot")).toBe(true)
    expect(engine.actions.hold).toBe(true)
    expect(inspectBinaryMessage).not.toHaveBeenCalled()
    expect(decodeBinaryMessage).toHaveBeenCalledTimes(1)
    engine.setPatch({ ...engine.getPatch(), transposeAmt: 3 })
    expect(engine.getPatch().transposeAmt).toBe(3)
    for (const raw of [false, true])
      for (const value of [-0, Infinity, NaN]) {
        const saved = engine.snapshot()
        saved.runtime.nextSeqBeat = value
        if (raw) engine.applyBatchBuffer([{ kind: "restore", snapshot: saved }])
        else engine.restore(saved)
        expect(Object.is(engine.nextStepBeat, value)).toBe(true)
      }
    engine.dispose()

    const status = {
      kind: "status" as const,
      position: 0,
      isStarted: false,
      nextStepBeat: 0,
    }
    const respond = (
      identity: BinaryIdentity,
      records: BinaryMessage["records"],
    ) =>
      encodeBinaryMessage({
        kind: "results",
        ...identity,
        records,
      } as BinaryMessage)
    const corruptions: ((identity: BinaryIdentity) => ArrayBuffer)[] = [
      (identity) => respond(identity, []),
      (identity) => respond(identity, [status, status]),
      (identity) => respond(identity, [status, { kind: "created", engine: 1 }]),
      (identity) =>
        respond({ ...identity, revision: identity.revision + 1 }, [status]),
      (identity) => {
        const packet = respond(identity, [status])
        // Last record's boolean is invalid; the real full shared codec must reject it.
        new DataView(packet).setUint8(64 + 8 + 1, 2)
        return packet
      },
      (identity) =>
        encodeBinaryMessage({
          kind: "error",
          ...identity,
          records: [
            {
              kind: "error",
              code: "engine",
              message: "Native refusal",
              record: null,
            },
          ],
        }),
    ]
    for (const raw of [false, true])
      for (const corrupt of corruptions) {
        const isolated = new WasmRuntime(await instance())
        const resident = isolated.createEngine(createDefaultPatch())
        const beforePatch = resident.getPatch(),
          beforeActions = resident.actions
        const beforeStatus = [
          resident.position,
          resident.isStarted,
          resident.nextStepBeat,
        ]
        const exchange = vi
          .spyOn(
            isolated as unknown as {
              exchange(input: ArrayBuffer): ArrayBuffer
            },
            "exchange",
          )
          .mockImplementation((input) => {
            const identity = inspectBinaryMessage(input, {
              receiver: "wasm",
            }).header
            return corrupt(identity)
          })
        const commands = [
          {
            kind: "controls" as const,
            actions: { hold: true },
            selectedVoice: 2 as const,
            accentAmount: 42,
          },
          {
            kind: "savedScalarPatch" as const,
            baseRevision: 0,
            voice: null,
            field: "transposeAmt" as const,
            value: 7,
          },
        ]
        expect(() =>
          raw
            ? resident.applyBatchBuffer(commands, 1)
            : resident.applyBatch(commands, 1),
        ).toThrow(BinaryProtocolError)
        expect(resident.getPatch()).toBe(beforePatch)
        expect(resident.actions).toBe(beforeActions)
        expect(resident.selectedVoice).toBe(0)
        expect(resident.accentAmount).toBe(20)
        expect([
          resident.position,
          resident.isStarted,
          resident.nextStepBeat,
        ]).toEqual(beforeStatus)
        exchange.mockRestore()
        // This fixture did not invoke native code; its private session is discarded.
      }
  })

  it("reuses native IO rather than allocating and freeing boundary input on every bounded batch", async () => {
    const native = await instance()
    const allocate = vi.fn(native.exports.alloc as (n: number) => number)
    const free = vi.fn(
      native.exports.dealloc as (p: number, n: number) => number,
    )
    const runtime = new WasmRuntime({
      exports: { ...native.exports, alloc: allocate, dealloc: free },
    } as unknown as WebAssembly.Instance)
    const engine = runtime.createEngine(createDefaultPatch())
    allocate.mockClear()
    free.mockClear()
    for (let i = 0; i < 8; i++)
      engine.applyBatch([{ kind: "controls", actions: { hold: i % 2 === 0 } }])
    expect(allocate).not.toHaveBeenCalled()
    expect(free).not.toHaveBeenCalled()
    engine.dispose()
  })
  it("sizes bounded output for envelope additions beyond the old sixteen-event estimate", async () => {
    const runtime = new WasmRuntime(await instance()),
      patch = createDefaultPatch()
    const engine = runtime.createEngine(patch)
    const envelopes = Array.from({ length: 2200 }, (_, id) => ({
      id,
      cc: 74,
      channel: 1,
      points: [{ time: 0, value: 64 }],
    }))
    const changed = {
      ...patch,
      steps: patch.steps.map((step, index) =>
        index === 0 ? { ...step, envelopes } : step,
      ),
    }
    engine.setPatch(changed)
    engine.start()
    const result = engine.render(0)
    expect(result.events.filter((event) => event.type === "cc")).toHaveLength(
      2200,
    )
    expect(runtime.ioStorage.outputReservedBytes).toBeGreaterThan(65536)
    expect(runtime.ioStorage.outputHighWaterBytes).toBeGreaterThan(65536)
    const ts = new Engine(changed)
    ts.start()
    expect(result).toStrictEqual(ts.render(0))
    engine.dispose()
    expect(runtime.ioStorage.inputReservedBytes).toBe(0)
    expect(runtime.ioStorage.outputReservedBytes).toBe(0)
  })
  it("renders a short horizon with 28 envelopes under the default work budget", async () => {
    const runtime = new WasmRuntime(await instance()),
      patch = createDefaultPatch()
    patch.steps[0].envelopes = Array.from({ length: 28 }, (_, id) => ({
      id,
      cc: id,
      channel: 1,
      points: [{ time: 0, value: 64 }],
    }))
    const engine = runtime.createEngine(patch),
      reference = new Engine(patch)
    engine.start()
    reference.start()
    expect(engine.render(0)).toStrictEqual(reference.render(0))
    expect(engine.snapshot()).toStrictEqual(reference.snapshot())
    engine.dispose()
  })
  it("reserves for a dense envelope delta before rendering in the same atomic batch", async () => {
    const runtime = new WasmRuntime(await instance()),
      patch = createDefaultPatch()
    const engine = runtime.createEngine(patch)
    const envelopes = Array.from({ length: 2200 }, (_, id) => ({
      id,
      cc: 74,
      channel: 1,
      points: [{ time: 0, value: 64 }],
    }))
    const result = engine.applyBatch(
      [
        {
          kind: "patchDelta",
          baseRevision: 0,
          changes: [{ kind: "envelopes", step: 0, value: envelopes }],
        },
        { kind: "start", beat: 0, from: 0 },
        { kind: "render", beat: 0, budget: 1 },
      ],
      1,
    )
    const events = result.flatMap((record) =>
      record.kind === "event" ? [record.event] : [],
    )
    expect(events.filter((event) => event.type === "cc")).toHaveLength(2200)
    expect(runtime.ioStorage.outputHighWaterBytes).toBeGreaterThan(65536)
    expect(engine.getPatch().steps[0].envelopes).toEqual(envelopes)
    const changed = {
      ...patch,
      steps: patch.steps.map((step, index) =>
        index === 0 ? { ...step, envelopes } : step,
      ),
    }
    const ts = new Engine(changed)
    ts.start(0, 0)
    expect(events).toStrictEqual(ts.render(0, 1).events)
    expect(engine.snapshot()).toStrictEqual(ts.snapshot())
    engine.dispose()
  })
  it("keeps variable snapshots and untracked debug model changes on the legacy owned path", async () => {
    const native = await instance(),
      invoke = vi.fn(native.exports.invoke as (p: number, n: number) => number)
    const reserved = vi.fn(
      native.exports.invoke_reserved as (n: number) => number,
    )
    const runtime = new WasmRuntime({
      exports: { ...native.exports, invoke, invoke_reserved: reserved },
    } as unknown as WebAssembly.Instance)
    const engine = runtime.createEngine(createDefaultPatch())
    const calls = reserved.mock.calls.length
    engine.snapshot()
    expect(invoke).toHaveBeenCalledOnce()
    expect(reserved).toHaveBeenCalledTimes(calls)
    debugJSON(runtime, { op: "snapshot", id: 1 })
    engine.applyBatch([{ kind: "controls", actions: { hold: true } }])
    expect(reserved).toHaveBeenCalledTimes(calls)
    expect(engine.snapshot().actions.hold).toBe(true)
    engine.dispose()
  })
  it("does not retry reserve refusal or consume sequence before admission when timing is disabled", async () => {
    const native = await instance(),
      reserve = vi.fn(
        native.exports.reserve_io as (input: number, output: number) => number,
      )
    const runtime = new WasmRuntime({
      exports: { ...native.exports, reserve_io: reserve },
    } as unknown as WebAssembly.Instance)
    const engine = runtime.createEngine(createDefaultPatch())
    reserve.mockReturnValueOnce(2)
    const previous = reserve.mock.calls.length
    expect(() =>
      engine.applyBatch([{ kind: "controls", actions: { hold: true } }]),
    ).toThrow(/reserve refused/)
    expect(reserve).toHaveBeenCalledTimes(previous + 1)
    expect(engine.snapshot().actions.hold).toBe(false)
    engine.dispose()
  })
  it("keeps reserved publication, sequence admission and release isolated between modules", async () => {
    type IO = {
      memory: WebAssembly.Memory
      reserve_io(i: number, o: number): number
      input_ptr(): number
      invoke_reserved(n: number): number
      response_ptr(): number
      response_len(): number
      release_io(): number
      alloc(n: number): number
      dealloc(p: number, n: number): number
    }
    const a = (await instance()).exports as unknown as IO,
      b = (await instance()).exports as unknown as IO
    const request = (sequence: number) =>
      encodeBinaryMessage({
        kind: "commands",
        sequence,
        revision: 0,
        run: 0,
        job: null,
        engine: null,
        records: [],
      })
    const write = (io: IO, sequence: number) => {
      const bytes = request(sequence)
      new Uint8Array(io.memory.buffer, io.input_ptr(), bytes.byteLength).set(
        new Uint8Array(bytes),
      )
      return io.invoke_reserved(bytes.byteLength)
    }
    expect(a.reserve_io(64, 64)).toBe(0)
    expect(b.reserve_io(64, 63)).toBe(0)
    expect(write(a, 1)).toBe(0)
    const owned = new Uint8Array(
      a.memory.buffer,
      a.response_ptr(),
      a.response_len(),
    ).slice()
    const pointer = a.response_ptr(),
      extra = a.alloc(8)
    expect(a.dealloc(extra, 8)).toBe(1)
    expect(a.response_ptr()).toBe(pointer)
    expect(a.response_len()).toBe(64)
    expect(write(b, 1)).toBe(2)
    expect(b.response_ptr()).toBe(0)
    expect(b.response_len()).toBe(0)
    expect(b.reserve_io(64, 64)).toBe(0)
    expect(write(b, 1)).toBe(0)
    expect(a.invoke_reserved(65)).toBe(1)
    expect(a.response_ptr()).toBe(0)
    expect(a.response_len()).toBe(0)
    expect(write(a, 2)).toBe(0)
    expect(decodeBinaryMessage(owned).sequence).toBe(1)
    expect(a.release_io()).toBe(0)
    expect(a.release_io()).toBe(0)
    expect(a.input_ptr()).toBe(0)
    expect(
      decodeBinaryMessage(
        new Uint8Array(
          b.memory.buffer,
          b.response_ptr(),
          b.response_len(),
        ).slice(),
      ).sequence,
    ).toBe(1)
    expect(b.release_io()).toBe(0)
  })
  it("answers every shared malformed vector with the fixture's code and consumes no sequence (#371)", async () => {
    type IO = {
      memory: WebAssembly.Memory
      reserve_io(i: number, o: number): number
      input_ptr(): number
      invoke_reserved(n: number): number
      response_ptr(): number
      response_len(): number
    }
    const io = (await instance()).exports as unknown as IO
    const fixture = JSON.parse(
      readFileSync(
        new URL("../binary/fixtures/malformed-v1.json", import.meta.url),
        "utf8",
      ),
    ) as { vectors: { name: string; code: string; hex: string }[] }
    const send = (bytes: Uint8Array) => {
      new Uint8Array(io.memory.buffer, io.input_ptr(), bytes.byteLength).set(
        bytes,
      )
      const status = io.invoke_reserved(bytes.byteLength)
      return {
        status,
        reply: new Uint8Array(
          io.memory.buffer,
          io.response_ptr(),
          io.response_len(),
        ).slice(),
      }
    }
    const valid = (sequence: number) =>
      new Uint8Array(
        encodeBinaryMessage({
          kind: "commands",
          sequence,
          revision: 0,
          run: 0,
          job: null,
          engine: null,
          records: [],
        }),
      )
    expect(io.reserve_io(1 << 20, 1 << 16)).toBe(0)
    expect(send(valid(1)).status).toBe(0)
    for (const vector of fixture.vectors) {
      const { status, reply } = send(Buffer.from(vector.hex, "hex"))
      expect(status, `${vector.name}: status`).toBe(0)
      const decoded = decodeBinaryMessage(reply)
      expect(decoded.kind, vector.name).toBe("error")
      expect(decoded.sequence, `${vector.name}: default header`).toBe(0)
      if (decoded.kind !== "error") throw new Error(vector.name)
      expect(decoded.records[0].code, vector.name).toBe(vector.code)
      // Sequence 1 was admitted above; the fault must not have advanced it.
      expect(decodeBinaryMessage(send(valid(3)).reply).kind, vector.name).toBe(
        "error",
      )
    }
    expect(decodeBinaryMessage(send(valid(2)).reply).kind).toBe("results")
  })
  it("uses no JSON for create, batched controls/render, incremental scalar/points and snapshot continuation", async () => {
    // A holder, not a `let`: TS narrows a `let` assigned only inside a callback
    // to its initializer, so reading `last.inputBytes` would be `never`.
    const last: { sample: AbiMeasurement | null } = { sample: null }
    const runtime = new WasmRuntime(await instance(), {
      onMeasurement: (sample) => {
        last.sample = sample
      },
    })
    const patch = createDefaultPatch()
    patch.steps[0].notes = [60, 64]
    patch.steps[0].envelopes = [
      { id: 1e100, cc: 74, channel: 1, points: [{ time: 0, value: 64 }] },
    ]
    const stringify = vi.spyOn(JSON, "stringify").mockImplementation(() => {
      throw new Error("Hot JSON stringify")
    })
    const parse = vi.spyOn(JSON, "parse").mockImplementation(() => {
      throw new Error("Hot JSON parse")
    })
    let rust: ReturnType<WasmRuntime["createEngine"]> | undefined
    try {
      rust = runtime.createEngine(patch, { seed: 0xffffffff })
      const ts = new Engine(patch, { seed: 0xffffffff })
      rust.start()
      ts.start()
      expect(rust.render(0.125, 1.5)).toEqual(ts.render(0.125, 1.5))
      const edited = { ...patch, transposeAmt: 7 }
      rust.setPatch(edited)
      expect(last.sample?.inputBytes).toBe(96)
      ts.setPatch(edited)
      const snapshot = rust.snapshot()
      expect(snapshot).toEqual(ts.snapshot())
      rust.restore(snapshot)
      expect(rust.render(0.5)).toEqual(ts.render(0.5))
      const next = {
        ...edited,
        steps: edited.steps.map((step, index) =>
          index === 0
            ? {
                ...step,
                envelopes: step.envelopes.map((envelope) => ({
                  ...envelope,
                  points: [{ time: 0, value: 80 }],
                })),
              }
            : step,
        ),
      }
      rust.setPatch(next)
      expect(last.sample?.inputBytes).toBe(112)
      ts.setPatch(next)
      expect(rust.render(0.75)).toEqual(ts.render(0.75))
      expect(rust.snapshot()).toEqual(ts.snapshot())
    } finally {
      stringify.mockRestore()
      parse.mockRestore()
      rust?.dispose()
    }
  })
  it("applies ordered controls/queue/start/render in one invoke and rejects invalid later commands atomically", async () => {
    const runtime = new WasmRuntime(await instance()),
      patch = createDefaultPatch()
    const engine = runtime.createEngine(patch),
      before = engine.snapshot()
    expect(() =>
      engine.applyBatch([
        { kind: "controls", actions: { hold: true } },
        {
          kind: "envelopePoints",
          baseRevision: 0,
          step: 0,
          envelopeId: 123,
          points: [],
        },
      ]),
    ).toThrow()
    expect(engine.snapshot()).toEqual(before)
    const result = engine.applyBatch([
      { kind: "controls", actions: { transpose: true } },
      { kind: "queue", step: 3 },
      { kind: "start", beat: 0, from: null },
      { kind: "render", beat: 0, budget: 1 },
    ])
    expect(result.some((record) => record.kind === "rendered")).toBe(true)
    expect(engine.isStarted).toBe(true)
    engine.dispose()
  })
  it("rejects ABI-only runtime records at default worker ingress and validates both receiver codecs", () => {
    const patch = createDefaultPatch()
    patch.steps[0].envelopes = [
      { id: -1, cc: 74, channel: 1, points: [{ time: 0, value: 63.5 }] },
    ]
    const message: BinaryMessage = {
      kind: "commands",
      sequence: 1,
      revision: 0,
      run: 0,
      job: null,
      engine: null,
      records: [{ kind: "runtimeCreate", patch, options: {} }],
    }
    expect(() => encodeBinaryMessage(message)).toThrow(/WASM-only/)
    const bytes = encodeBinaryMessage(message, { receiver: "wasm" })
    expect(() => decodeBinaryMessage(bytes)).toThrow(/WASM-only/)
    expect(() => inspectBinaryMessage(bytes)).toThrow(/WASM-only/)
    expect(decodeBinaryMessage(bytes, { receiver: "wasm" })).toEqual(message)
    expect(() =>
      encodeBinaryMessage({
        ...message,
        records: [{ kind: "create", patch, options: {} }],
      }),
    ).toThrow()
    const invalid = structuredClone(message)
    if (invalid.records[0].kind !== "runtimeCreate")
      throw new Error("Expected create")
    invalid.records[0].patch.voices[0].patternLength = 0
    expect(() => encodeBinaryMessage(invalid, { receiver: "wasm" })).toThrow()
  })
  it("reacquires linear-memory views after allocation and invocation growth and owns decoded snapshots", async () => {
    const real = await instance(),
      exports = real.exports as unknown as {
        memory: WebAssembly.Memory
        alloc: (length: number) => number
        invoke: (ptr: number, length: number) => number
        reserve_io: (input: number, output: number) => number
        invoke_reserved: (length: number) => number
      }
    const wrapped = {
      exports: {
        ...real.exports,
        reserve_io: (input: number, output: number) => {
          exports.memory.grow(1)
          return exports.reserve_io(input, output)
        },
        invoke_reserved: (length: number) => {
          const status = exports.invoke_reserved(length)
          exports.memory.grow(1)
          return status
        },
        alloc: (length: number) => {
          exports.memory.grow(1)
          return exports.alloc(length)
        },
        invoke: (ptr: number, length: number) => {
          const result = exports.invoke(ptr, length)
          exports.memory.grow(1)
          return result
        },
      },
    } as unknown as WebAssembly.Instance
    const runtime = new WasmRuntime(wrapped),
      engine = runtime.createEngine(createDefaultPatch())
    const snapshot = engine.snapshot(),
      copy = structuredClone(snapshot)
    engine.start()
    engine.render(2)
    expect(snapshot).toEqual(copy)
    engine.restore(snapshot)
    expect(engine.snapshot()).toEqual(copy)
    engine.dispose()
  })
  it("bounds registered allocations and rejects wrong lengths, double frees and freed inputs without traps", async () => {
    const exports = (await instance()).exports as unknown as {
      memory: WebAssembly.Memory
      alloc: (n: number) => number
      dealloc: (ptr: number, n: number) => number
      invoke: (ptr: number, n: number) => number
      response_len: () => number
    }
    expect(exports.alloc(0)).toBe(0)
    expect(exports.alloc(32 * 1024 * 1024 + 1)).toBe(0)
    const pointer = exports.alloc(64)
    expect(pointer).not.toBe(0)
    expect(exports.dealloc(pointer, 63)).toBe(0)
    const output = exports.invoke(pointer, 63),
      length = exports.response_len()
    expect(
      decodeBinaryMessage(
        new Uint8Array(exports.memory.buffer, output, length).slice(),
      ).kind,
    ).toBe("error")
    expect(exports.dealloc(pointer, 64)).toBe(1)
    expect(exports.dealloc(pointer, 64)).toBe(0)
    expect(() => exports.invoke(pointer, 64)).not.toThrow()
  })
  it("keeps metadata revision barriers and direct mutable controls synchronized without stale local state", async () => {
    // A holder, not a `let`: TS narrows a `let` assigned only inside a callback
    // to its initializer, so reading `last.inputBytes` would be `never`.
    const last: { sample: AbiMeasurement | null } = { sample: null }
    const runtime = new WasmRuntime(await instance(), {
        onMeasurement: (sample) => {
          last.sample = sample
        },
      }),
      patch = createDefaultPatch(),
      engine = runtime.createEngine(patch)
    engine.setPatch({ ...patch, name: "renamed" })
    expect(last.sample?.inputBytes).toBeLessThan(128)
    engine.selectedVoice = 3
    engine.accentAmount = 17
    engine.applyBatch([{ kind: "controls", actions: { hold: true } }])
    expect(engine.snapshot().selectedVoice).toBe(3)
    expect(engine.snapshot().actions.hold).toBe(true)
    expect(() =>
      engine.applyBatch([{ kind: "runtimeCreate", patch, options: {} }]),
    ).toThrow(BinaryProtocolError)
    engine.dispose()
    expect(() => engine.snapshot()).toThrow(/disposed/)
  })
  it("preserves numeric snapshot state and budget continuation across bounded render chunks", async () => {
    const patch = createDefaultPatch()
    patch.steps[0].notes = [60, 64]
    patch.steps[0].envelopes = [
      { id: -1e100, cc: 74, channel: 1, points: [{ time: 0, value: 64 }] },
    ]
    for (const budget of [0, -Infinity, 1.5, 4096.5, NaN, Infinity]) {
      const runtime = new WasmRuntime(await instance()),
        rust = runtime.createEngine(patch, { seed: 123 }),
        ts = new Engine(patch, { seed: 123 })
      rust.start()
      ts.start()
      expect(rust.render(300, budget)).toStrictEqual(ts.render(300, budget))
      expect(rust.snapshot()).toStrictEqual(ts.snapshot())
      rust.dispose()
    }
    const rust = new WasmRuntime(await instance()).createEngine(patch),
      ts = new Engine(patch)
    const from = ts.snapshot()
    from.runtime.seqBeat = -0
    from.runtime.jumpCounts[0] = Number.MAX_SAFE_INTEGER
    from.runtime.voices[0].conditionCounts[0] = Number.MAX_SAFE_INTEGER
    from.runtime.voices[0].nextBeat = Infinity
    from.runtime.envelope = {
      step: 0,
      startBeat: -0,
      lengthBeats: NaN,
      nextBeat: -Infinity,
      sent: { [String(-1e100)]: NaN },
    }
    rust.restore(from)
    expect(rust.snapshot()).toStrictEqual(from)
    expect(Object.is(rust.snapshot().runtime.seqBeat, -0)).toBe(true)
    rust.dispose()
  })
  it("rolls back controls and stop when a restored nonfinite note cannot be encoded as an event", async () => {
    const engine = new WasmRuntime(await instance()).createEngine(
      createDefaultPatch(),
    )
    const from = engine.snapshot()
    from.runtime.started = true
    from.runtime.voices[0].activeNote = {
      note: NaN,
      channel: 1,
      offBeat: Infinity,
    }
    engine.restore(from)
    expect(() =>
      engine.applyBatch([
        { kind: "controls", actions: { hold: true } },
        { kind: "stop", beat: 0 },
      ]),
    ).toThrow(/Nonfinite event number/)
    const saved = engine
      .applyBatch([{ kind: "snapshot" }])
      .find((record) => record.kind === "snapshot")
    expect(
      saved?.kind === "snapshot" ? saved.snapshot : undefined,
    ).toStrictEqual(from)
    engine.dispose()
  })
  // Raw resident batches go through applyBatchBuffer; `runtime.batch` is the
  // object facade and must never be reached from it.
  const rawResident = async () => {
    const native = await instance(),
      runtime = new WasmRuntime(native),
      patch = createDefaultPatch()
    patch.steps[0].notes = [60]
    const engine = runtime.createEngine(patch)
    const convenience = vi.spyOn(runtime, "batch").mockImplementation(() => {
      throw new Error("Object result materialization")
    })
    const raw = (
      engine as unknown as {
        applyBatchBuffer(
          commands: import("../binary").BinaryCommand[],
          revision?: number,
        ): ArrayBuffer
      }
    ).applyBatchBuffer.bind(engine)
    const scalar = (baseRevision: number, value: number) => ({
      kind: "savedScalarPatch" as const,
      baseRevision,
      voice: null,
      field: "transposeAmt" as const,
      value,
    })
    const start = () =>
      raw(
        [
          { kind: "controls", actions: { hold: false } },
          { kind: "start", beat: 0, from: null },
          { kind: "render", beat: 0.25, budget: 4096 },
        ],
        7,
      )
    const finish = () => {
      convenience.mockRestore()
      engine.dispose()
    }
    return { native, runtime, engine, convenience, raw, scalar, start, finish }
  }

  it("raw_resident_batch_returns_events_and_status_without_object_facade", async () => {
    const { engine, convenience, start, finish } = await rawResident()
    const packet = decodeBinaryMessage(start())
    expect(packet.kind).toBe("results")
    expect(packet.records.some((record) => record.kind === "event")).toBe(true)
    expect(engine.isStarted).toBe(true)
    expect(engine.position).toBe(0)
    expect(engine.nextStepBeat).toBe(0.5)
    expect(convenience).not.toHaveBeenCalled()
    finish()
  })

  it("transferred_raw_result_survives_linear_memory_growth", async () => {
    const { native, engine, convenience, raw, scalar, start, finish } =
      await rawResident()
    const buffer = start()
    const moved = structuredClone(buffer, { transfer: [buffer] }),
      copy = new Uint8Array(moved).slice()
    expect(buffer.byteLength).toBe(0)
    ;(native.exports.memory as WebAssembly.Memory).grow(4)
    raw([scalar(7, 3)], 8)
    expect(engine.getPatch().transposeAmt).toBe(3)
    expect(new Uint8Array(moved)).toEqual(copy)
    expect(convenience).not.toHaveBeenCalled()
    finish()
  })

  it("stale_base_revision_rolls_back_earlier_commands_in_the_batch", async () => {
    const { engine, convenience, raw, scalar, start, finish } =
      await rawResident()
    start()
    raw([scalar(7, 3)], 8)
    expect(() =>
      raw([{ kind: "controls", actions: { hold: true } }, scalar(0, 9)], 9),
    ).toThrow(/revision/i)
    expect(engine.actions.hold).toBe(false)
    expect(engine.getPatch().transposeAmt).toBe(3)
    expect(convenience).not.toHaveBeenCalled()
    finish()
  })

  it("batch_revision_advances_only_with_matching_base_revision", async () => {
    const { engine, convenience, raw, scalar, start, finish } =
      await rawResident()
    start()
    raw([scalar(7, 3)], 8)
    raw([scalar(8, 4)], 9)
    expect(engine.getPatch().transposeAmt).toBe(4)
    raw([], 10)
    raw([scalar(10, 5)], 11)
    expect(engine.getPatch().transposeAmt).toBe(5)
    expect(convenience).not.toHaveBeenCalled()
    finish()
  })

  it("rejects_result_packet_without_status_record_and_keeps_actions", async () => {
    const { runtime, engine, raw, start, finish } = await rawResident()
    const packet = decodeBinaryMessage(start())
    const beforeActions = engine.actions
    const malformed = vi.spyOn(runtime, "batchBuffer").mockReturnValue(
      encodeBinaryMessage({
        kind: "results",
        sequence: 99,
        revision: 10,
        run: 0,
        job: null,
        engine: packet.engine,
        records: [],
      }),
    )
    expect(() =>
      raw([{ kind: "controls", actions: { hold: true } }], 10),
    ).toThrow(/status/i)
    expect(engine.actions).toBe(beforeActions)
    malformed.mockRestore()
    finish()
  })

  it("rejects_result_packet_with_mismatched_revision_identity_and_keeps_actions", async () => {
    const { runtime, engine, raw, start, finish } = await rawResident()
    const packet = decodeBinaryMessage(start())
    const beforeActions = engine.actions
    const malformed = vi.spyOn(runtime, "batchBuffer").mockReturnValue(
      encodeBinaryMessage({
        kind: "results",
        sequence: 99,
        revision: 11,
        run: 0,
        job: null,
        engine: packet.engine,
        records: [
          { kind: "status", position: 0, isStarted: true, nextStepBeat: 1 },
        ],
      }),
    )
    expect(() =>
      raw([{ kind: "controls", actions: { hold: true } }], 10),
    ).toThrow(/identity/i)
    expect(engine.actions).toBe(beforeActions)
    malformed.mockRestore()
    finish()
  })
  it("returns an owned raw result packet for worker egress without materializing event objects", async () => {
    const runtime = new WasmRuntime(await instance())
    const patch = createDefaultPatch()
    patch.steps[0].notes = [60]
    const created = runtime.batch([
      { kind: "runtimeCreate", patch, options: { seed: 1 } },
    ])
    const own = created.find((record) => record.kind === "created")
    if (own?.kind !== "created") throw new Error("missing handle")
    const buffer = runtime.batchBuffer(
      [
        { kind: "start", beat: 0, from: null },
        { kind: "render", beat: 0.25, budget: 4096 },
      ],
      { engine: own.engine, run: 7, job: 9 },
    )
    const view = inspectBinaryMessage(buffer, { receiver: "wasm" })
    expect(view.header.run).toBe(7)
    expect(view.header.job).toBe(9)
    let events = 0
    view.forEachRecord((record) => {
      if (record.tag >= 32 && record.tag <= 37) events++
    })
    expect(events).toBeGreaterThan(0)
    const copy = new Uint8Array(buffer).slice()
    runtime.batch([{ kind: "dispose" }], { engine: own.engine })
    expect(new Uint8Array(buffer)).toEqual(copy)
  })
  it("applies targeted voice, step and envelope updates through native batches without rebuilding recorded patches", async () => {
    // A holder, not a `let`: TS narrows a `let` assigned only inside a callback
    // to its initializer, so reading `last.inputBytes` would be `never`.
    const last: { sample: AbiMeasurement | null } = { sample: null }
    const runtime = new WasmRuntime(await instance(), {
        onMeasurement: (sample) => {
          last.sample = sample
        },
      }),
      patch = createDefaultPatch()
    patch.steps[0].notes = [60, 64]
    patch.steps[0].envelopes = [
      { id: 1, cc: 74, channel: 1, points: [{ time: 0, value: 50 }] },
    ]
    const rust = runtime.createEngine(patch),
      ts = new Engine(patch)
    const updated = {
      ...patch,
      modOuts: patch.modOuts.map((m, i) =>
        i ? m : { ...m, enabled: true, cc: 76, min: 12, max: 96 },
      ),
      voices: patch.voices.map((v, i) =>
        i ? v : { ...v, pace: "16th" as const },
      ),
      steps: patch.steps.map((s, i) =>
        i
          ? s
          : {
              ...s,
              notes: [67],
              envelopes: [
                {
                  id: -1e100,
                  cc: 75,
                  channel: 2,
                  points: [{ time: 0, value: 80 }],
                },
              ],
            },
      ),
    }
    rust.applyBatch(
      [
        {
          kind: "patchDelta",
          baseRevision: 0,
          changes: [
            { kind: "voice", index: 0, fields: { pace: "16th" } },
            { kind: "step", index: 0, fields: { notes: [67] } },
            {
              kind: "modOut",
              index: 0,
              fields: { enabled: true, cc: 76, min: 12, max: 96 },
            },
            { kind: "envelopes", step: 0, value: updated.steps[0].envelopes },
          ],
        },
      ],
      1,
    )
    expect(last.sample?.inputBytes).toBeLessThan(768)
    expect(rust.getPatch()).toEqual(updated)
    ts.setPatch(updated)
    rust.start()
    ts.start()
    expect(rust.render(0.5)).toStrictEqual(ts.render(0.5))
    expect(rust.snapshot()).toStrictEqual(ts.snapshot())
    expect(() =>
      rust.applyBatch(
        [
          {
            kind: "savedScalarPatch",
            baseRevision: 1,
            voice: null,
            field: "transposeAmt",
            value: 25,
          },
        ],
        2,
      ),
    ).toThrow()
    rust.dispose()
  })
  it("render_throws_when_native_reports_no_progress", async () => {
    // BINARY_ABI.md only promises that a zero budget may finish with no work;
    // a positive budget that returns done:false, spent:0 would spin forever
    // without the facade guard.
    const runtime = new WasmRuntime(await instance())
    const rust = runtime.createEngine(createDefaultPatch())
    vi.spyOn(runtime, "batch").mockImplementation(() => [
      {
        kind: "rendered",
        done: false,
        beat: 0,
        spent: 0,
        toBeat: null,
        ms: null,
      },
      { kind: "status", position: 0, isStarted: true, nextStepBeat: 0 },
    ])
    let caught: unknown
    try {
      rust.render(0, 16)
    } catch (error) {
      caught = error
    }
    expect(caught).toBeInstanceOf(BinaryProtocolError)
    expect((caught as BinaryProtocolError).code).toBe("internal")
    expect((caught as Error).message).toMatch(/no progress/i)
    vi.restoreAllMocks()
    rust.dispose()
  }, 2000)
})
