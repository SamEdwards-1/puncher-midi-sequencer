import {
  type BinaryCommand,
  createDefaultPatch,
  createEngine,
  encodeBinaryMessage,
} from "@midiseq/core"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  type PlaybackCommand,
  type PlaybackMessage,
  type PlaybackReply,
} from "./playbackProtocol"
import {
  createPlaybackResultState,
  decodePlaybackResult,
} from "./playbackResult"
import { playbackRecord } from "./playbackWire"

const nativeClone = structuredClone
const local = (value: unknown): unknown =>
  Array.isArray(value)
    ? Array.from(value, local)
    : value !== null && typeof value === "object"
      ? Object.fromEntries(
          Object.entries(value).map(([key, value]) => [key, local(value)]),
        )
      : value
beforeEach(() =>
  vi.stubGlobal(
    "structuredClone",
    (value: unknown, options?: StructuredSerializeOptions) => {
      const cloned = nativeClone(value, options)
      return Object.prototype.toString.call(value) === "[object ArrayBuffer]" ||
        ArrayBuffer.isView(value)
        ? cloned
        : local(cloned)
    },
  ),
)
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.doUnmock("@midiseq/core")
  vi.resetModules()
})
describe("playback worker initialization ordering", () => {
  for (const backend of ["typescript", "wasm"] as const) {
    it(`${backend} serializes startup, edits, pause/resume and render while ignoring the batch flag`, async () => {
      vi.stubEnv("VITE_BATCH_ENGINE", "wasm")
      vi.stubEnv("VITE_PLAYBACK_ENGINE", backend === "wasm" ? "wasm" : "")
      let initialized: (value: { createEngine: typeof createEngine }) => void =
        () => {}
      const load = vi.fn(
        () =>
          new Promise<{ createEngine: typeof createEngine }>((resolve) => {
            initialized = resolve
          }),
      )
      vi.doMock("@midiseq/core", async (original) => ({
        ...(await original<object>()),
        loadWasmRuntime: load,
      }))
      const replies: PlaybackReply[] = []
      const worker = {
        onmessage: (_event: { data: PlaybackMessage }) => {},
        postMessage: (reply: PlaybackReply) => replies.push(reply),
      }
      vi.stubGlobal("self", worker)
      await import("./playback.worker")
      const patch = createDefaultPatch()
      patch.steps[0].notes = [60]
      const commands: (
        | PlaybackCommand
        | {
            kind: "render"
            window: {
              now: number
              anchorTime: number
              anchorBeat: number
              tempo: number
              lookaheadMs: number
              budget: number
            }
          }
      )[] = [
        { kind: "init", patch, seed: 3 },
        { kind: "start", from: null },
        { kind: "actions", actions: { hold: true } },
        { kind: "pause" },
        { kind: "resume" },
        {
          kind: "render",
          window: {
            now: 1000,
            anchorTime: 1000,
            anchorBeat: 0,
            tempo: 120,
            lookaheadMs: 100,
            budget: 1024,
          },
        },
      ]
      const records: BinaryCommand[] = commands.map((command) =>
        command.kind === "render"
          ? { kind: "window", ...command.window }
          : playbackRecord(command),
      )
      worker.onmessage({
        data: encodeBinaryMessage({
          kind: "commands",
          sequence: 1,
          revision: 1,
          run: 0,
          job: null,
          engine: 0,
          records,
        }),
      })
      if (backend === "wasm") {
        expect(replies).toEqual([])
        initialized({ createEngine })
      }
      await vi.waitFor(() =>
        expect(replies.some((reply) => reply instanceof ArrayBuffer)).toBe(
          true,
        ),
      )
      expect(load).toHaveBeenCalledTimes(backend === "wasm" ? 1 : 0)
      expect(replies[0]).toMatchObject({ kind: "ready", backend })
      const binary = replies.find(
        (reply): reply is ArrayBuffer => reply instanceof ArrayBuffer,
      )
      if (!binary) throw Error("Binary result missing")
      const decoded = decodePlaybackResult(
        binary,
        { sequence: 1, revision: 1, run: 0, engine: 0, job: null },
        createPlaybackResultState(),
      )
      expect(decoded.batch).toMatchObject({
        toBeat: 0.2,
        rounds: [{ from: { actions: { hold: true } } }],
      })
    })
  }
  it("rejects oversized record batches before constructing a resident engine", async () => {
    const factory = vi.fn(createEngine)
    vi.doMock("@midiseq/core", async (original) => ({
      ...(await original<object>()),
      createEngine: factory,
    }))
    const replies: PlaybackReply[] = []
    const worker = {
      onmessage: (_event: { data: PlaybackMessage }) => {},
      postMessage: (reply: PlaybackReply) => replies.push(reply),
    }
    vi.stubGlobal("self", worker)
    await import("./playback.worker")
    worker.onmessage({
      data: encodeBinaryMessage({
        kind: "commands",
        sequence: 1,
        revision: 1,
        run: 0,
        job: null,
        engine: 0,
        records: [
          { kind: "create", patch: createDefaultPatch(), options: { seed: 1 } },
          ...Array.from(
            { length: 512 },
            (): BinaryCommand => ({ kind: "controls" }),
          ),
        ],
      }),
    })
    await vi.waitFor(() =>
      expect(
        replies.some(
          (reply) => !(reply instanceof ArrayBuffer) && reply.kind === "error",
        ),
      ).toBe(true),
    )
    expect(factory).not.toHaveBeenCalled()
  })
  it("transfers binary control acknowledgements and portable render results without detaching resident snapshot bases", async () => {
    const received: { data: unknown; transferred: boolean; bytes: number }[] =
      []
    const worker = {
      onmessage: (_event: { data: PlaybackMessage }) => {},
      postMessage: (
        data: unknown,
        options?: StructuredSerializeOptions | Transferable[],
      ) => {
        const transfer = Array.isArray(options) ? options : options?.transfer
        if (data instanceof ArrayBuffer) {
          const bytes = data.byteLength,
            transferred = transfer?.length === 1 && transfer[0] === data,
            moved = structuredClone(data, { transfer }),
            owned = new ArrayBuffer(moved.byteLength)
          new Uint8Array(owned).set(new Uint8Array(moved))
          expect(data.byteLength).toBe(0)
          received.push({ data: owned, transferred, bytes })
        } else received.push({ data, transferred: false, bytes: 0 })
      },
    }
    vi.stubGlobal("self", worker)
    await import("./playback.worker")
    const identity = (sequence: number) => ({
        sequence,
        revision: 1,
        run: 0,
        engine: 0,
        job: null,
      }),
      state = createPlaybackResultState()
    const send = (sequence: number, records: BinaryCommand[]) =>
      worker.onmessage({
        data: encodeBinaryMessage({
          ...identity(sequence),
          kind: "commands",
          records,
        }),
      })
    send(1, [
      { kind: "create", patch: createDefaultPatch(), options: { seed: 17 } },
    ])
    await vi.waitFor(() => expect(received.length).toBe(2))
    expect(received[1].data).toBeInstanceOf(ArrayBuffer)
    expect(received[1].transferred).toBe(true)
    expect(
      decodePlaybackResult(received[1].data as ArrayBuffer, identity(1), state)
        .batch,
    ).toBeNull()
    send(2, [
      { kind: "start", beat: 0, from: null },
      {
        kind: "window",
        now: 0,
        anchorTime: 0,
        anchorBeat: 0,
        tempo: 120,
        lookaheadMs: 400,
        budget: 4096,
      },
    ])
    await vi.waitFor(() => expect(received.length).toBe(3))
    const first = received[2].data as ArrayBuffer,
      copy = new Uint8Array(first).slice(),
      batch = decodePlaybackResult(first, identity(2), state)
    expect(batch.batch?.rounds.length).toBeGreaterThan(0)
    expect(received[2].transferred).toBe(true)
    send(3, [
      {
        kind: "window",
        now: 500,
        anchorTime: 0,
        anchorBeat: 0,
        tempo: 120,
        lookaheadMs: 400,
        budget: 4096,
      },
    ])
    await vi.waitFor(() => expect(received.length).toBe(4))
    const next = decodePlaybackResult(
      received[3].data as ArrayBuffer,
      identity(3),
      state,
    )
    expect(next.stats.deltaSnapshots).toBeGreaterThan(0)
    expect(new Uint8Array(first)).toEqual(copy)
  })
  // An `error` here stops the player and panics every output, and the next
  // Play repeats it (#373): the TypeScript engine plays instead.
  it("falls back to the TypeScript engine when the opted-in WASM runtime fails to load", async () => {
    vi.stubEnv("VITE_PLAYBACK_ENGINE", "wasm")
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    vi.doMock("@midiseq/core", async (original) => ({
      ...(await original<object>()),
      loadWasmRuntime: async () => {
        throw new Error("initialization failed")
      },
    }))
    const postMessage = vi.fn()
    vi.stubGlobal("self", { postMessage })
    await import("./playback.worker")
    await vi.waitFor(() =>
      expect(postMessage).toHaveBeenCalledWith(
        expect.objectContaining({ kind: "ready", backend: "typescript" }),
      ),
    )
    expect(postMessage).not.toHaveBeenCalledWith(
      expect.objectContaining({ kind: "error" }),
    )
    expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()
  })
})
