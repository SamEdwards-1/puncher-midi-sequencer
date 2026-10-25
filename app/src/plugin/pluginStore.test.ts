import { createDefaultPatch } from "@midiseq/core"
import { afterEach, describe, expect, it, vi } from "vitest"
import { BUILTIN_OUTPUT } from "../stores/MIDIDeviceStore"
import { BridgePlayer } from "./BridgePlayer"
import { PluginStore } from "./createPluginStore"
import { FakeNativeBridge } from "./fakeNativeBridge"
import { findNativeBridge } from "./nativeBridge"

// what a browser session leaves in a shared localStorage: an autosaved patch
// and the built-in synth chosen as the output
const browserLeftovers = (): Storage => {
  const items = new Map<string, string>([
    [
      "midiseq.midiOutputs",
      JSON.stringify({
        all: [BUILTIN_OUTPUT, "Port A"],
        voices: [BUILTIN_OUTPUT, null, null, null],
      }),
    ],
  ])
  return {
    get length() {
      return items.size
    },
    clear: () => items.clear(),
    getItem: (key) => items.get(key) ?? null,
    key: (index) => [...items.keys()][index] ?? null,
    removeItem: (key) => void items.delete(key),
    setItem: (key, value) => void items.set(key, value),
  }
}

const synchronous = (
  patch: ReturnType<typeof createDefaultPatch> | null = null,
) => new FakeNativeBridge({ patch, deliver: (run) => run() })

let store: PluginStore | null = null
afterEach(() => {
  store?.dispose()
  store = null
  vi.restoreAllMocks()
})

describe("the plugin editor's composition", () => {
  it("builds no browser player, synth, SoundFonts or autosave, and never asks for Web MIDI", () => {
    const requestMIDIAccess = vi.fn()
    const query = vi.fn()
    Object.defineProperty(navigator, "requestMIDIAccess", {
      value: requestMIDIAccess,
      configurable: true,
    })
    Object.defineProperty(navigator, "permissions", {
      value: { query },
      configurable: true,
    })

    store = new PluginStore(synchronous(), { storage: browserLeftovers() })
    store.init()

    expect(store.player).toBeInstanceOf(BridgePlayer)
    expect(store.audio).toBeNull()
    expect(store.synthStore).toBeNull()
    expect(store.soundFonts).toBeNull()
    expect(store.autoSave).toBeNull()
    expect(requestMIDIAccess).not.toHaveBeenCalled()
    expect(query).not.toHaveBeenCalled()
  })

  it("drops a built-in synth output a browser session saved, as it has no synth", () => {
    store = new PluginStore(synchronous(), { storage: browserLeftovers() })

    expect(store.midiDeviceStore.outputNames.all).toEqual(["Port A"])
    expect(store.midiDeviceStore.outputNames.voices[0]).toBeNull()
    expect(store.midiDeviceStore.connectedOutputNames).not.toContain(
      BUILTIN_OUTPUT,
    )
  })

  it("adopts native's patch with its instruments kept as data, and doesn't echo it back", () => {
    const saved = createDefaultPatch()
    saved.voices[0] = { ...saved.voices[0], program: 33 }
    const bridge = synchronous(saved)
    store = new PluginStore(bridge, { storage: null })
    store.init()

    expect(store.sequencerStore.patch.voices[0].program).toBe(33)
    expect(store.sequencerStore.isSaved).toBe(true)
    expect(bridge.sent.filter((message) => message.type === "patch")).toEqual(
      [],
    )

    // an edit goes to native as a new revision, the program untouched
    store.sequencerStore.patch = { ...store.sequencerStore.patch, tempo: 97 }
    const sent = bridge.sent.filter((message) => message.type === "patch")
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ revision: 1, patch: { tempo: 97 } })
    expect(store.player.acknowledged).toBe(1)
  })

  it("sends an undo back to native's own patch, which native no longer has", () => {
    const bridge = synchronous(createDefaultPatch())
    store = new PluginStore(bridge, { storage: null })
    store.init()
    const adopted = store.sequencerStore.patch

    store.history.push()
    store.sequencerStore.patch = { ...adopted, tempo: 97 }
    store.history.undo()

    // undo restores the very object native sent; native is at 97 and must
    // hear about it, or the editor and the plugin disagree
    expect(store.sequencerStore.patch).toBe(adopted)
    expect(bridge.patch).toBe(adopted)
  })

  it("shows the transport only as native reports it", () => {
    const bridge = new FakeNativeBridge({ deliver: () => {} })
    store = new PluginStore(bridge, { storage: null })

    store.player.play()
    // asked, but native hasn't answered: not shown as playing
    expect(store.player.isPlaying).toBe(false)
    expect(bridge.sent.at(-1)).toEqual({
      type: "transport",
      command: "play",
      from: null,
    })
  })
})

describe("finding the native bridge", () => {
  it("reports a missing bridge instead of falling back to browser playback", () => {
    expect(findNativeBridge({})).toEqual({ ok: false, reason: "missing" })
  })

  it("refuses a bridge speaking another protocol", () => {
    const bridge = { protocol: 99, send() {}, subscribe: () => () => {} }
    expect(findNativeBridge({ __PUNCHER_NATIVE_BRIDGE__: bridge })).toEqual({
      ok: false,
      reason: "protocol",
      found: 99,
    })
  })
})
