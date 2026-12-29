import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import {
  createDefaultPatch,
  MAX_CUSTOM_PRESETS,
  MAX_NOTES_PER_STEP,
  MAX_PATTERN_LENGTH,
  MAX_PRESET_NAME_LENGTH,
  PatchJSON,
} from "@midiseq/core"
import { describe, expect, it } from "vitest"
import { enginePatchMessage } from "./enginePatchMessage"
import { FakeNativeBridge } from "./fakeNativeBridge"
import {
  BRIDGE_MAX_MESSAGE_BYTES,
  connect,
  EditorWire,
  HOST_PACES,
  HOST_PARAMS,
  NativeBridge,
} from "./nativeBridge"
import { installWebViewBridge, NATIVE_RECEIVE_GLOBAL } from "./webviewBridge"

const synchronous = (patch: PatchJSON | null = null) =>
  new FakeNativeBridge({ patch, deliver: (run) => run() })

/** Every message through JSON both ways, as the webview carries them. */
const overJSON = (inner: NativeBridge): NativeBridge => ({
  protocol: inner.protocol,
  send: (message) => inner.send(JSON.parse(JSON.stringify(message))),
  subscribe: (listener) =>
    inner.subscribe((message) => listener(JSON.parse(JSON.stringify(message)))),
})

// a name of the longest a preset keeps, in scripts with surrogate pairs,
// combining marks and right-to-left text
const unicodeName = (index: number) =>
  `${index} Ünïcødé 🎹🥁 ﬁ ق🎶 名前 é`.padEnd(MAX_PRESET_NAME_LENGTH, "🎵")

/** The largest patch the editor can draw: every list at its cap. */
const largestPatch = (): PatchJSON => {
  const patch = createDefaultPatch()
  const dot = patch.voices[0].pattern[0]
  return {
    ...patch,
    name: `Größte 🎛️ パッチ ${"ж".repeat(200)}`,
    steps: patch.steps.map((step, index) => ({
      ...step,
      notes: Array.from({ length: MAX_NOTES_PER_STEP }, (_, n) => 40 + n),
      envelopes: Array.from({ length: 8 }, (_, e) => ({
        id: index * 8 + e + 1,
        cc: 20 + e,
        channel: 1 + e,
        shape: "ramps" as const,
        points: Array.from({ length: 32 }, (_, p) => ({
          time: p / 8,
          value: (p * 4 + e) % 128,
        })),
      })),
    })),
    voices: patch.voices.map((voice) => ({
      ...voice,
      patternLength: MAX_PATTERN_LENGTH,
      pattern: Array.from({ length: MAX_PATTERN_LENGTH }, () => ({
        ...dot,
        on: true,
      })),
    })),
    customPresets: Array.from({ length: MAX_CUSTOM_PRESETS }, (_, index) => ({
      id: `custom-${index + 1}`,
      name: unicodeName(index),
      pace: "8th" as const,
      dots: Array.from({ length: MAX_PATTERN_LENGTH }, () => ({ ...dot })),
    })),
  }
}

describe("the bridge handshake", () => {
  it("refuses a native side that answers in another protocol", async () => {
    const bridge = new FakeNativeBridge({
      protocol: 2,
      deliver: (run) => run(),
    })
    expect(await connect(bridge)).toEqual({
      ok: false,
      reason: "protocol",
      found: 2,
    })
  })

  it("gives up on a native side that never answers hello", async () => {
    const bridge = new FakeNativeBridge({ silent: true })
    expect(await connect(bridge, 5)).toEqual({ ok: false, reason: "silent" })
  })

  it("stamps every message with the session and a rising request ID", async () => {
    const bridge = synchronous()
    const result = await connect(bridge)
    if (!result.ok) throw new Error("no handshake")
    result.connection.send({ type: "panic" })
    result.connection.send({ type: "resync" })
    expect(bridge.sent.slice(1)).toEqual([
      { type: "panic", session: "fake-1", requestId: 1 },
      { type: "resync", session: "fake-1", requestId: 2 },
    ])
  })

  it("drops malformed native messages instead of passing them to the stores", async () => {
    const bridge = synchronous()
    const result = await connect(bridge)
    if (!result.ok) throw new Error("no handshake")
    const seen: unknown[] = []
    result.connection.subscribe((message) => seen.push(message))
    for (const bad of [
      null,
      "ack",
      { type: "ack", requestId: "1", revision: 1, epoch: 0 },
      {
        type: "transport",
        epoch: 0,
        playing: true,
        paused: false,
        step: null,
        beat: Number.NaN,
      },
      { type: "patch", revision: -1, patch: {} },
      { type: "nonsense" },
      // #428: host input that isn't MIDI bytes, dots that aren't four
      {
        type: "input",
        events: [
          {
            data: [0x90, 300, 1],
            step: null,
            beatInStep: 0,
            beat: 0,
            epoch: 0,
          },
        ],
      },
      {
        type: "transport",
        epoch: 0,
        playing: true,
        paused: false,
        step: 1,
        beat: 1,
        voiceDots: [0, 1],
      },
      // #458: a position older than it is, a loop that ends before it starts
      {
        type: "transport",
        epoch: 0,
        playing: true,
        paused: false,
        step: 1,
        beat: 1,
        age: -5,
      },
      {
        type: "transport",
        epoch: 0,
        playing: true,
        paused: false,
        step: 1,
        beat: 1,
        cycle: { start: 8, end: 4 },
      },
      // #457: a host signature the engine can't hold (6 isn't a power of two)
      {
        type: "transport",
        epoch: 0,
        playing: true,
        paused: false,
        step: 1,
        beat: 1,
        meter: { numerator: 7, denominator: 6, anchor: 0, bar: 1 },
      },
      // #430: host automation with an accent off the parameter's range
      {
        type: "controls",
        controls: {
          actions: { hold: false, sync: false, flip: false, transpose: false },
          solo: null,
          muted: [],
          accentAmount: 65,
        },
      },
    ])
      bridge.push(bad as never)
    expect(seen).toEqual([])
    expect(result.connection.dropped).toBe(12)
  })

  it("refuses an audition native would refuse, and plays one it accepts", async () => {
    const bridge = synchronous()
    const result = await connect(bridge)
    if (!result.ok) throw new Error("no handshake")
    const replies: unknown[] = []
    result.connection.subscribe((message) => replies.push(message))
    const note = {
      beat: 0,
      type: "noteOn" as const,
      voice: 0 as const,
      channel: 1,
      number: 60,
    }
    result.connection.send({
      type: "previewStep",
      step: 0,
      lengthBeats: 1,
      events: [{ ...note, value: 0 }], // velocity 0 would be a note-off
    })
    result.connection.send({
      type: "previewStep",
      step: 0,
      lengthBeats: 1,
      events: [{ ...note, channel: 17, value: 90 }],
    })
    result.connection.send({
      type: "previewStep",
      step: 0,
      lengthBeats: 1,
      events: [{ ...note, value: 90 }],
    })
    expect(replies).toMatchObject([
      { type: "error", code: "malformed" },
      { type: "error", code: "malformed" },
      { type: "ack", requestId: 3 },
    ])
    expect(bridge.auditions).toEqual([{ step: 0, lengthBeats: 1, events: 1 }])
  })

  it("acks a resync on a fresh instance, as native does, instead of leaving it unanswered", async () => {
    const bridge = synchronous()
    const result = await connect(bridge)
    if (!result.ok) throw new Error("no handshake")
    const replies: unknown[] = []
    result.connection.subscribe((message) => replies.push(message))
    result.connection.send({ type: "resync" })
    expect(replies).toEqual([
      { type: "ack", requestId: 1, revision: 0, epoch: 0 },
    ])
  })

  it("refuses a message from an earlier editor page's session", async () => {
    const bridge = synchronous()
    const first = await connect(bridge)
    const second = await connect(bridge)
    if (!first.ok || !second.ok) throw new Error("no handshake")
    const errors: unknown[] = []
    first.connection.subscribe((message) => errors.push(message))
    first.connection.send({ type: "panic" })
    expect(errors).toMatchObject([{ type: "error", code: "session" }])
    expect(bridge.sent.at(-1)).toMatchObject({ session: "fake-1" })
  })
})

describe("patches over the bridge", () => {
  it("round-trips Unicode names and the largest patch unchanged, under the message cap", async () => {
    const fake = synchronous()
    const bridge = overJSON(fake)
    const patch = largestPatch()
    const first = await connect(bridge)
    if (!first.ok) throw new Error("no handshake")
    first.connection.send({
      type: "patch",
      baseRevision: 0,
      patch,
      engine: enginePatchMessage(patch),
    })
    const wire = fake.sent.at(-1) as EditorWire
    const bytes = new TextEncoder().encode(JSON.stringify(wire)).length
    expect(bytes).toBeLessThan(BRIDGE_MAX_MESSAGE_BYTES)

    // the editor closes and reopens: native's patch comes back as sent
    const reopened = await connect(bridge)
    if (!reopened.ok) throw new Error("no handshake")
    expect(reopened.connection.ready.revision).toBe(1)
    expect(reopened.connection.ready.patch).toEqual(patch)
    expect(reopened.connection.ready.patch?.customPresets?.[3].name).toBe(
      unicodeName(3),
    )
  })

  it("the fake refuses a patch the browser's file checks refuse, as native does (#429)", () => {
    const valid = createDefaultPatch()
    const fake = synchronous(valid)
    const replies: unknown[] = []
    fake.subscribe((message) => replies.push(message))
    fake.send({ type: "hello", protocol: 1 })
    const session = (replies[0] as { session: string }).session
    replies.length = 0
    // a gate the patch schema refuses, beside a well-formed engine message
    const invalid = {
      ...valid,
      voices: valid.voices.map((voice, index) =>
        index === 0 ? { ...voice, gate: 7 } : voice,
      ),
    } as PatchJSON
    fake.send({
      type: "patch",
      session,
      requestId: 1,
      baseRevision: 0,
      patch: invalid,
      engine: enginePatchMessage(valid),
    })
    expect(replies[0]).toMatchObject({
      type: "error",
      requestId: 1,
      code: "invalid",
      revision: 0,
    })
    expect((replies[0] as { message: string }).message).toContain(
      "patch.voices.0.gate",
    )
    // refused on its base: native's resync, so the editor's next edit isn't stale
    expect(replies[1]).toEqual({ type: "patch", revision: 0, patch: valid })
    expect(fake.revision).toBe(0)
    expect(fake.patch).toBe(valid)
  })
})

describe("the WebView2 transport", () => {
  it("posts tagged messages and passes on what native evaluates", () => {
    const posted: unknown[] = []
    const target: Record<string, unknown> = {
      chrome: { webview: { postMessage: (m: unknown) => posted.push(m) } },
    }
    expect(installWebViewBridge(target)).toBe(true)
    const bridge = target.__PUNCHER_NATIVE_BRIDGE__ as NativeBridge
    const received: unknown[] = []
    bridge.subscribe((message) => received.push(message))
    bridge.send({ type: "hello", protocol: 1 })
    ;(target[NATIVE_RECEIVE_GLOBAL] as (m: unknown) => void)({ type: "x" })
    expect(posted).toEqual([
      { msg: "PNCH", body: { type: "hello", protocol: 1 } },
    ])
    expect(received).toEqual([{ type: "x" }])
  })

  it("installs nothing outside a webview, so the editor shows the missing bridge", () => {
    const target = {}
    expect(installWebViewBridge(target)).toBe(false)
    expect(target).toEqual({})
  })
})

describe("the host parameter table both ends read (#570)", () => {
  const header = readFileSync(
    resolve(import.meta.dirname, "../../../plugin/HostParams.h"),
    "utf8",
  )

  it("names every parameter native lists, in ID order", () => {
    const table = header.slice(header.indexOf("kHostParams[kHostParamCount]"))
    const names = [
      ...table
        .slice(0, table.indexOf("};"))
        .matchAll(/\{kParam\w+(?: \+ \d)?, "([^"]+)"/g),
    ].map((match) => match[1])
    expect(names).toHaveLength(HOST_PARAMS.length)
    expect(names.slice(10)).toEqual(["Pace", "Notes per step", "Sync voices"])
  })

  it("orders the Pace states as native saves them, shortest first", () => {
    const list = header.slice(header.indexOf("kPaceStates[24] = {"))
    const ids = [
      ...list.slice(0, list.indexOf("};")).matchAll(/\{"(\w+)", "[^"]*"\}/g),
    ].map((match) => match[1])
    expect(ids).toEqual([...HOST_PACES])
    expect(HOST_PACES[0]).toBe("32ndT")
  })

  it("drops a ccBindings push with a channel outside 1 to 16", async () => {
    const bridge = synchronous(createDefaultPatch())
    const result = await connect(bridge)
    if (!result.ok) throw new Error("no handshake")
    const seen: unknown[] = []
    result.connection.subscribe((message) => seen.push(message))
    bridge.push({
      type: "ccBindings",
      ccBindings: {
        bindings: [{ param: 0, channel: 0, cc: 1 }],
        learning: null,
      },
    })
    bridge.push({
      type: "ccBindings",
      ccBindings: {
        bindings: [{ param: 0, channel: 16, cc: 1 }],
        learning: 3,
      },
    })
    expect(result.connection.dropped).toBe(1)
    expect(seen).toHaveLength(1)
  })
})
