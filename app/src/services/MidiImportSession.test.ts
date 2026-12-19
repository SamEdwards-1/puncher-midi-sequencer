import {
  createDefaultPatch,
  importMidi,
  importPlan,
  type MidiImportOptions,
  prepareMidi,
  readMidiFile,
} from "@midiseq/core"
import { describe, expect, it } from "vitest"
import { importOptions, midiFixture } from "../performance/fixtures"
import { MidiImportCancelled, MidiImportSession } from "./MidiImportSession"
import type { MidiImportReply, MidiImportRequest } from "./midiImportProtocol"
import { createMidiImportRunner } from "./midiImportRunner"

const plain = (value: unknown) =>
  JSON.parse(
    JSON.stringify(value, (_, item) =>
      ArrayBuffer.isView(item)
        ? Array.from(item as unknown as ArrayLike<number>)
        : item,
    ),
  )
const options: MidiImportOptions = importOptions(64)
const transport = () => {
  const run = createMidiImportRunner()
  const sent: MidiImportRequest[] = []
  let terminated = false
  const worker = {
    onmessage: null as ((event: MessageEvent<MidiImportReply>) => void) | null,
    onerror: null as ((event: ErrorEvent) => void) | null,
    onmessageerror: null as (() => void) | null,
    postMessage(request: MidiImportRequest, init: StructuredSerializeOptions) {
      sent.push(structuredClone(request, init))
    },
    terminate() {
      terminated = true
    },
  }
  const finish = (request = sent.shift()) => {
    if (request === undefined) throw new Error("No queued worker request")
    const { reply, transfer } = run(request)
    worker.onmessage?.({
      data: structuredClone(reply, { transfer }),
    } as MessageEvent<MidiImportReply>)
  }
  return {
    session: new MidiImportSession(() => worker as unknown as Worker),
    worker,
    sent,
    finish,
    get terminated() {
      return terminated
    },
  }
}

describe("MIDI import worker boundary", () => {
  it("keeps preparation usable after transferring preview columns and returns the same plan and final patch", async () => {
    const t = transport()
    const bytes = midiFixture(128)
    const read = readMidiFile(bytes)
    if (!read.ok) throw new Error(read.error)
    const prepared = prepareMidi(read.midi)
    const opening = t.session.open(bytes)
    expect(bytes.byteLength).toBe(0)
    t.finish()
    const preview = await opening
    expect(Array.from(preview.starts)).toEqual(Array.from(prepared.starts))
    expect(preview.midi).toEqual({
      bpm: read.midi.bpm,
      timeSignature: read.midi.timeSignature,
      lengthBeats: read.midi.lengthBeats,
    })
    const patch = createDefaultPatch()
    for (const changes of [
      {},
      { start: 2, end: 20, loop: true, fromStep: 3 },
      { minVelocity: 110, ccs: [{ cc: 74, channel: 1 }] },
    ]) {
      const selected = { ...options, ...changes }
      const planning = t.session.plan(patch.size, selected)
      t.finish()
      const expected = importPlan(patch, prepared, selected)
      expect(plain((await planning)?.plan)).toEqual(
        plain({
          ...expected,
          chunks: expected.chunks.map(({ start, end }) => ({ start, end })),
        }),
      )
      const applying = t.session.apply(patch, selected)
      t.finish()
      expect(await applying).toEqual(importMidi(patch, prepared, selected))
    }
    t.session.dispose()
  })

  it("drops obsolete options and runs only the newest queued range", async () => {
    const t = transport()
    const opening = t.session.open(midiFixture(64))
    t.finish()
    await opening
    const first = t.session.plan(8, options)
    const middle = t.session.plan(8, { ...options, end: 12 })
    const latest = t.session.plan(8, { ...options, end: 8 })
    expect(await first).toBeNull()
    expect(await middle).toBeNull()
    expect(t.sent).toHaveLength(1)
    t.finish()
    expect(t.sent).toHaveLength(1)
    expect(t.sent[0]).toMatchObject({ kind: "plan", options: { end: 8 } })
    t.finish()
    expect(await latest).not.toBeNull()
    t.session.dispose()
  })

  it("rejects pending work on close or worker failure and a reopened session cannot receive old results", async () => {
    const old = transport()
    const opening = old.session.open(midiFixture(8))
    const rejected = expect(opening).rejects.toBeInstanceOf(MidiImportCancelled)
    old.session.dispose()
    old.finish()
    await rejected
    expect(old.terminated).toBe(true)
    const next = transport()
    const reopened = next.session.open(midiFixture(16))
    next.finish()
    expect((await reopened).count).toBe(128)
    const applying = next.session.apply(createDefaultPatch(), options)
    const failed = expect(applying).rejects.toThrow(
      "MIDI import reply could not be read",
    )
    next.worker.onmessageerror?.()
    await failed
    expect(next.terminated).toBe(true)
  })

  it("reports malformed MIDI without retaining the previously opened preparation", () => {
    const run = createMidiImportRunner()
    expect(run({ id: 1, kind: "open", bytes: midiFixture(8) }).reply.kind).toBe(
      "open",
    )
    expect(
      run({ id: 2, kind: "open", bytes: new Uint8Array([0, 1]) }).reply.kind,
    ).toBe("error")
    expect(run({ id: 3, kind: "plan", size: 8, options }).reply).toMatchObject({
      kind: "error",
      message: "No MIDI file is open",
    })
  })
})
