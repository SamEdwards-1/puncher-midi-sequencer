import { createDefaultPatch, decodeBinaryMessage } from "@midiseq/core"
import { act, renderHook } from "@testing-library/react"
import { reaction } from "mobx"
import { createElement } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { usePatchGesture } from "../actions/patch"
import { StoreContext } from "../hooks/useStores"
import RootStore from "../stores/RootStore"
import { ManualTicker } from "../test/fakes"
import type { PlaybackWorkerMetrics } from "./PlaybackWorker"
import { createPlaybackWorkerClient } from "./PlaybackWorkerClient"
import type { PlaybackReply } from "./playbackProtocol"
import { createPlaybackResultState, packPlaybackBatch } from "./playbackResult"

const nativeClone = structuredClone
const ownClone = (value: unknown, options?: StructuredSerializeOptions) => {
  const cloned = nativeClone(value, options)
  if (Object.prototype.toString.call(value) === "[object ArrayBuffer]") {
    const own = new ArrayBuffer((cloned as ArrayBuffer).byteLength)
    new Uint8Array(own).set(new Uint8Array(cloned as ArrayBuffer))
    return own
  }
  return cloned
}

class Wire {
  static latest: Wire
  sent: ArrayBuffer[] = []
  private readonly resultState = createPlaybackResultState()
  onmessage: ((e: { data: PlaybackReply }) => void) | null = null
  onerror: (() => void) | null = null
  onmessageerror: (() => void) | null = null
  terminate = vi.fn()
  constructor() {
    Wire.latest = this
  }
  postMessage(buffer: ArrayBuffer, transfer: Transferable[]) {
    expect(buffer).toBeInstanceOf(ArrayBuffer)
    expect(transfer).toEqual([buffer])
    const cloned = structuredClone(buffer, { transfer: [buffer] })
    const owned = new ArrayBuffer(cloned.byteLength)
    new Uint8Array(owned).set(new Uint8Array(cloned))
    this.sent.push(owned)
  }
  ready() {
    this.onmessage?.({ data: { kind: "ready", backend: "typescript", ms: 1 } })
  }
  packet(i = this.sent.length - 1) {
    return decodeBinaryMessage(this.sent[i])
  }
  ack(message = this.packet(), batch = false) {
    const reply = packPlaybackBatch(
      batch
        ? { events: [], rounds: [], done: true, beat: 0.1, toBeat: 0.1, ms: 1 }
        : null,
      {
        sequence: message.sequence,
        revision: message.revision,
        run: message.run,
        engine: 0,
        job: null,
      },
      this.resultState,
      { position: 0, isStarted: true, nextStepBeat: 1 },
    )
    this.onmessage?.({ data: reply })
  }
}
const report = (): PlaybackWorkerMetrics => ({
  backend: "initializing",
  initializationMs: 0,
  batches: 0,
  workerMs: 0,
  roundTripMs: 0,
  maxRoundTripMs: 0,
  dropped: 0,
  failures: 0,
})
const window = {
  now: 1000,
  anchorTime: 1000,
  anchorBeat: 0,
  tempo: 120,
  lookaheadMs: 100,
  budget: 1024,
}
const flush = async () => {
  await Promise.resolve()
  await Promise.resolve()
}
beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal("structuredClone", ownClone)
  vi.stubGlobal("Worker", Wire)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
describe("bounded playback binary admission", () => {
  it("coalesces before startup encoding and keeps an in-flight render valid while8ms edits continue", async () => {
    const patch = createDefaultPatch()
    patch.steps[0].envelopes = [
      { id: 1, cc: 74, channel: 1, points: [{ time: 0, value: 0 }] },
    ]
    const metrics = report(),
      received = vi.fn(),
      client = createPlaybackWorkerClient(patch, 1, vi.fn(), metrics)
    let latest = patch
    for (let i = 1; i <= 100; i++) {
      latest = { ...latest, transposeAmt: i % 24 }
      client.command({ kind: "patch", patch: latest })
    }
    expect(Wire.latest.sent).toHaveLength(0)
    Wire.latest.ready()
    await flush()
    expect(Wire.latest.sent).toHaveLength(1)
    Wire.latest.ack()
    await flush()
    client.render(window, received)
    await flush()
    const render = Wire.latest.packet()
    for (let i = 0; i < 100; i++) {
      client.command({
        kind: "patch",
        patch: { ...latest, transposeAmt: i % 24 },
      })
      vi.advanceTimersByTime(8)
    }
    expect(Wire.latest.sent).toHaveLength(2)
    Wire.latest.ack(render, true)
    await flush()
    expect(received).toHaveBeenCalledOnce()
    expect(Wire.latest.sent).toHaveLength(3)
    const next = Wire.latest.packet()
    expect(next.records).toMatchObject([{ kind: "savedScalarPatch", value: 3 }])
    Wire.latest.ack(next)
    client.dispose()
  })
  it("preserves final edits on both sides of action/pause/resume barriers in a bounded packet", async () => {
    const patch = createDefaultPatch(),
      client = createPlaybackWorkerClient(patch, 1, vi.fn(), report())
    Wire.latest.ready()
    await flush()
    Wire.latest.ack()
    await flush()
    client.command({ kind: "patch", patch: { ...patch, transposeAmt: 7 } })
    client.command({ kind: "actions", actions: { hold: true } })
    client.command({ kind: "pause" })
    client.command({ kind: "patch", patch: { ...patch, transposeAmt: 9 } })
    client.command({ kind: "resume" })
    const received = vi.fn()
    client.render(window, received)
    await flush()
    const message = Wire.latest.packet()
    expect(message.records.map((r) => r.kind)).toEqual([
      "savedScalarPatch",
      "controls",
      "pause",
      "savedScalarPatch",
      "resume",
      "window",
    ])
    expect(
      message.records
        .filter((r) => r.kind === "savedScalarPatch")
        .map((r) => (r.kind === "savedScalarPatch" ? r.value : null)),
    ).toEqual([7, 9])
    Wire.latest.ack(message, true)
    await flush()
    expect(received).toHaveBeenCalledOnce()
    client.dispose()
  })
  it("retries a missing base once with full state without dropping transport order", async () => {
    const patch = createDefaultPatch(),
      client = createPlaybackWorkerClient(patch, 1, vi.fn(), report())
    Wire.latest.ready()
    await flush()
    Wire.latest.ack()
    await flush()
    client.command({ kind: "patch", patch: { ...patch, transposeAmt: 7 } })
    client.command({ kind: "actions", actions: { flip: true } })
    client.render(window, vi.fn())
    await flush()
    const failed = Wire.latest.packet()
    Wire.latest.onmessage?.({
      data: {
        kind: "resync",
        sequence: failed.sequence,
        revision: 0,
        run: failed.run,
      } as PlaybackReply,
    })
    await flush()
    const recovered = Wire.latest.packet()
    expect(recovered.records.map((r) => r.kind)).toEqual([
      "patch",
      "controls",
      "window",
    ])
    client.dispose()
  })
  it("rejects an overloaded noncoalescible command queue before encoding and ignores obsolete runs", async () => {
    const fail = vi.fn(),
      client = createPlaybackWorkerClient(
        createDefaultPatch(),
        1,
        fail,
        report(),
      )
    for (let i = 0; i < 100; i++)
      client.command({ kind: "actions", actions: { hold: !!(i % 2) } })
    expect(fail).toHaveBeenCalledOnce()
    expect(Wire.latest.sent).toHaveLength(0)
    expect(Wire.latest.terminate).toHaveBeenCalledOnce()
    client.dispose()
  })
  it("keeps one undo entry per real gesture and sends the final state, undo and redo after a delayed render", async () => {
    const root = new RootStore({
      requestMIDIAccess: null,
      storage: null,
      ticker: new ManualTicker(),
    })
    const initial = root.sequencerStore.patch
    const client = createPlaybackWorkerClient(initial, 1, vi.fn(), report())
    const stop = reaction(
      () => root.sequencerStore.patch,
      (patch) => client.command({ kind: "patch", patch }),
    )
    const { result, unmount } = renderHook(usePatchGesture, {
      wrapper: ({ children }) =>
        createElement(StoreContext.Provider, { value: root }, children),
    })
    Wire.latest.ready()
    await flush()
    Wire.latest.ack()
    await flush()
    client.render(window, vi.fn())
    await flush()
    const rendering = Wire.latest.packet()
    const push = vi.spyOn(root.history, "push")
    const update = result.current()
    act(() => {
      for (let i = 0; i < 100; i++)
        update({ ...root.sequencerStore.patch, transposeAmt: i % 24 })
    })
    const final = root.sequencerStore.patch
    expect(final.transposeAmt).toBe(3)
    expect(push).toHaveBeenCalledOnce()
    Wire.latest.ack(rendering, true)
    await flush()
    expect(Wire.latest.packet().records).toMatchObject([
      { kind: "savedScalarPatch", value: 3 },
    ])
    Wire.latest.ack()
    await flush()
    act(() => root.history.undo())
    await flush()
    expect(root.sequencerStore.patch).toBe(initial)
    expect(root.history.canUndo).toBe(false)
    expect(Wire.latest.packet().records).toMatchObject([
      { kind: "savedScalarPatch", value: initial.transposeAmt },
    ])
    Wire.latest.ack()
    await flush()
    act(() => root.history.redo())
    await flush()
    expect(root.sequencerStore.patch).toBe(final)
    expect(Wire.latest.packet().records).toMatchObject([
      { kind: "savedScalarPatch", value: 3 },
    ])
    stop()
    unmount()
    root.dispose()
    client.dispose()
  })
})
