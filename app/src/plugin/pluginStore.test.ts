import { createDefaultPatch, paceBeats, stepPace } from "@midiseq/core"
import { makeObservable, observable, runInAction } from "mobx"
import { afterEach, describe, expect, it, vi } from "vitest"
import type {
  AuditionChunk,
  AuditionRenderer,
  AuditionSynthState,
} from "../audio/AuditionSynth"
import type { AuditionRenderRequest } from "../audio/auditionRender"
import { BUILTIN_OUTPUT } from "../stores/MIDIDeviceStore"
import { AUDITION_ANSWER_MS } from "./auditionStream"
import { AUDITION_TAIL_SECONDS, BridgePlayer } from "./BridgePlayer"
import { PluginStore } from "./createPluginStore"
import { FAKE_SAMPLE_RATE, FakeNativeBridge } from "./fakeNativeBridge"
import { connect, EditorWire, findNativeBridge } from "./nativeBridge"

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

// the connection a started editor has, over a fake whose replies are
// synchronous
const connected = async (bridge: FakeNativeBridge) => {
  const result = await connect(bridge)
  if (!result.ok) throw new Error(`no handshake: ${result.reason}`)
  return result.connection
}

const sentPatches = (bridge: FakeNativeBridge) =>
  bridge.sent.filter((message) => message.type === "patch")

/** The audition synth as a test drives it: its state set by hand, and each
 * render kept, for the test to hand chunks back as the worker would. */
class FakeSound implements AuditionRenderer {
  state: AuditionSynthState = "loading"
  readonly renders: {
    request: Omit<AuditionRenderRequest, "id">
    onChunk: (chunk: AuditionChunk) => void
    cancelled: boolean
  }[] = []
  constructor() {
    makeObservable(this, { state: observable })
  }
  render(
    request: Omit<AuditionRenderRequest, "id">,
    onChunk: (chunk: AuditionChunk) => void,
  ) {
    const render = { request, onChunk, cancelled: false }
    this.renders.push(render)
    return () => {
      render.cancelled = true
    }
  }
  warm() {}
  dispose() {}
}

/** A store whose patch has notes on step 1, its audition synth `sound`, and
 * native's first snapshot (the sample rate) seen. Native's messages reach
 * the editor at once, or never while `lost.answers` is set. */
const soundStore = async (sound: FakeSound, savedControls: object = {}) => {
  const patch = createDefaultPatch()
  patch.steps[0] = { ...patch.steps[0], notes: [60, 64] }
  const lost = { answers: false }
  const bridge = new FakeNativeBridge({
    patch,
    deliver: (run) => {
      if (!lost.answers) run()
    },
  })
  Object.assign(bridge.controls, savedControls)
  store = new PluginStore(await connected(bridge), {
    storage: null,
    auditionSynth: () => sound,
  })
  store.init()
  bridge.push({
    type: "transport",
    epoch: 0,
    playing: false,
    paused: false,
    step: null,
    beat: 0,
    tempo: 120,
    sampleRate: FAKE_SAMPLE_RATE,
  })
  return { bridge, store, patch, lost }
}

const previewsSent = (bridge: FakeNativeBridge) =>
  bridge.sent.filter((message) => message.type === "previewStep")

// the answers to a chunk's message arrive as the bridge sends them
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

let store: PluginStore | null = null
afterEach(() => {
  store?.dispose()
  store = null
  vi.restoreAllMocks()
})

describe("the plugin editor's composition", () => {
  it("builds no browser player, synth, SoundFonts or autosave, and never asks for Web MIDI", async () => {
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

    store = new PluginStore(await connected(synchronous()), {
      storage: browserLeftovers(),
    })
    store.init()

    expect(store.player).toBeInstanceOf(BridgePlayer)
    expect(store.audio).toBeNull()
    expect(store.synthStore).toBeNull()
    expect(store.soundFonts).toBeNull()
    expect(store.autoSave).toBeNull()
    expect(requestMIDIAccess).not.toHaveBeenCalled()
    expect(query).not.toHaveBeenCalled()
  })

  it("drops a built-in synth output a browser session saved, as it has no synth", async () => {
    store = new PluginStore(await connected(synchronous()), {
      storage: browserLeftovers(),
    })

    expect(store.midiDeviceStore.outputNames.all).toEqual(["Port A"])
    expect(store.midiDeviceStore.outputNames.voices[0]).toBeNull()
    expect(store.midiDeviceStore.connectedOutputNames).not.toContain(
      BUILTIN_OUTPUT,
    )
  })

  it("adopts native's patch with its instruments kept as data, and doesn't echo it back", async () => {
    const saved = createDefaultPatch()
    saved.voices[0] = { ...saved.voices[0], program: 33 }
    const bridge = synchronous(saved)
    store = new PluginStore(await connected(bridge), { storage: null })
    store.init()

    expect(store.sequencerStore.patch.voices[0].program).toBe(33)
    expect(store.sequencerStore.isSaved).toBe(true)
    expect(sentPatches(bridge)).toEqual([])

    // an edit goes to native built on its revision, the program untouched,
    // with the engine's message beside it
    store.sequencerStore.patch = { ...store.sequencerStore.patch, tempo: 97 }
    const sent = sentPatches(bridge)
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({
      baseRevision: 0,
      patch: { tempo: 97 },
      session: "fake-1",
    })
    expect(sent[0]).toHaveProperty(
      "engine",
      expect.stringMatching(/^[A-Za-z0-9+/]+=*$/),
    )
    expect(store.player.acknowledged).toBe(1)
  })

  it("sends an undo back to native's own patch, which native no longer has", async () => {
    const bridge = synchronous(createDefaultPatch())
    store = new PluginStore(await connected(bridge), { storage: null })
    store.init()
    const adopted = store.sequencerStore.patch

    store.history.push()
    store.sequencerStore.patch = { ...adopted, tempo: 97 }
    store.history.undo()

    // undo restores the very object native sent; native is at 97 and must
    // hear about it, or the editor and the plugin disagree
    expect(store.sequencerStore.patch).toBe(adopted)
    expect(bridge.patch).toBe(adopted)
    expect(bridge.revision).toBe(2)
  })

  it("builds rapid edits on the revisions native will have, so none is refused as stale", async () => {
    const bridge = new FakeNativeBridge({
      patch: createDefaultPatch(),
      deliver: (run) => queueMicrotask(run),
    })
    store = new PluginStore(await connected(bridge), { storage: null })
    // three edits before any ack arrives
    for (const tempo of [91, 92, 93])
      store.sequencerStore.patch = { ...store.sequencerStore.patch, tempo }
    await Promise.resolve()

    expect(
      sentPatches(bridge).map((m) => m.type === "patch" && m.baseRevision),
    ).toEqual([0, 1, 2])
    expect(bridge.revision).toBe(3)
    expect(bridge.patch?.tempo).toBe(93)
  })

  it("takes native's patch after stale edits, resynced once, and builds on it", async () => {
    const bridge = new FakeNativeBridge({
      patch: createDefaultPatch(),
      deliver: (run) => queueMicrotask(run),
    })
    store = new PluginStore(await connected(bridge), { storage: null })
    // native moved on while the editor edited (a preset loaded in the host)
    bridge.revision = 5
    store.sequencerStore.patch = { ...store.sequencerStore.patch, tempo: 91 }
    store.sequencerStore.patch = { ...store.sequencerStore.patch, tempo: 92 }
    await new Promise((resolve) => setTimeout(resolve, 0))

    // native's patch is shown, not the refused edits; one resync for both
    expect(store.sequencerStore.patch.tempo).toBe(120)
    expect(sentPatches(bridge)).toHaveLength(2)
    expect(bridge.revision).toBe(5)
    // the next edit builds on native's revision and lands
    store.sequencerStore.patch = { ...store.sequencerStore.patch, tempo: 99 }
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(sentPatches(bridge)).toHaveLength(3)
    expect(bridge.revision).toBe(6)
    expect(bridge.patch?.tempo).toBe(99)
  })

  it("lands the next edit after native refuses the first patch of a fresh instance", async () => {
    // native's engine refuses the editor's first patch; with no patch of its
    // own, native has nothing to resync with
    class RefusesFirstPatch extends FakeNativeBridge {
      private refused = false
      override send(message: EditorWire) {
        if (message.type !== "patch" || this.refused) {
          super.send(message)
          return
        }
        this.refused = true
        this.sent.push(message)
        this.push({
          type: "error",
          requestId: message.requestId,
          code: "invalid",
          message: "The engine refused the patch",
          revision: this.revision,
        })
      }
    }
    const bridge = new RefusesFirstPatch({ deliver: (run) => run() })
    store = new PluginStore(await connected(bridge), { storage: null })
    store.init()
    store.sequencerStore.patch = { ...store.sequencerStore.patch, tempo: 99 }

    expect(
      sentPatches(bridge).map((m) => m.type === "patch" && m.baseRevision),
    ).toEqual([0, 0])
    expect(bridge.revision).toBe(1)
    expect(bridge.patch?.tempo).toBe(99)
  })

  it("shows a patch native restored without sending it back", async () => {
    const bridge = synchronous(createDefaultPatch())
    store = new PluginStore(await connected(bridge), { storage: null })
    bridge.restore({ ...createDefaultPatch(), name: "Restored", tempo: 77 })

    expect(store.sequencerStore.patch.tempo).toBe(77)
    expect(sentPatches(bridge)).toEqual([])
  })

  it("reopens on native's controls, not an editor default", async () => {
    const bridge = synchronous(createDefaultPatch())
    store = new PluginStore(await connected(bridge), { storage: null })
    store.player.setSoloVoice(2)
    store.player.setAction("hold", true)
    store.dispose()

    // the editor closed and opened again: a new page, a new session
    store = new PluginStore(await connected(bridge), { storage: null })
    expect(store.player.soloVoice).toBe(2)
    expect(store.player.actions.hold).toBe(true)
  })

  it("shows the transport only as native reports it", async () => {
    const bridge = new FakeNativeBridge({
      deliver: (run) => queueMicrotask(run),
      setInterval: () => null,
      clearInterval: () => {},
    })
    store = new PluginStore(await connected(bridge), { storage: null })

    store.player.play()
    // asked, but native hasn't answered: not shown as playing
    expect(store.player.isPlaying).toBe(false)
    expect(bridge.sent.at(-1)).toMatchObject({
      type: "transport",
      command: "play",
      from: null,
    })
    await Promise.resolve()
    expect(store.player.isPlaying).toBe(true)
  })
})

describe("host parameters through the bridge (#430)", () => {
  it("shows the host's automation of mutes, solo, actions and accent without sending any of it back", async () => {
    const bridge = synchronous(createDefaultPatch())
    store = new PluginStore(await connected(bridge), { storage: null })
    store.init()
    const before = bridge.sent.length

    bridge.automate({
      muted: [1, 3],
      solo: 2,
      actions: { hold: false, sync: false, flip: true, transpose: false },
      accentAmount: 40,
    })

    expect(store.player.mutedVoices).toEqual([1, 3])
    expect(store.player.soloVoice).toBe(2)
    expect(store.player.actions.flip).toBe(true)
    expect(store.playbackSettings.accentAmount).toBe(40)
    // adopting is not an edit: no listening/actions/accent message, so
    // native records no host gesture and the host's value can't loop
    expect(bridge.sent.slice(before)).toEqual([])
    expect(bridge.hostGestures).toEqual([])
  })

  it("opens on native's accent, not the one the editor's settings stored", async () => {
    const storage = browserLeftovers()
    storage.setItem("midiseq.accentAmount", "30")
    const bridge = synchronous(createDefaultPatch())
    bridge.controls = { ...bridge.controls, accentAmount: 12 }
    store = new PluginStore(await connected(bridge), { storage })
    store.init()

    expect(store.playbackSettings.accentAmount).toBe(12)
    expect(bridge.sent.some((message) => message.type === "accentAmount")).toBe(
      false,
    )
    expect(bridge.hostGestures).toEqual([])
  })

  it("never answers a native accent below the editor's floor with its clamped value", async () => {
    // The playback settings clamp an accent to 1-64; native's CTRL accepts
    // 0. Adopting 0 must not come back as an edit of 1 (a host gesture the
    // DAW would record over its own automation), at start or later.
    const bridge = synchronous(createDefaultPatch())
    bridge.controls = { ...bridge.controls, accentAmount: 0 }
    store = new PluginStore(await connected(bridge), { storage: null })
    store.init()
    bridge.automate({ accentAmount: 30 })
    bridge.automate({ accentAmount: 0 })

    expect(store.playbackSettings.accentAmount).toBe(1)
    expect(bridge.sent.some((message) => message.type === "accentAmount")).toBe(
      false,
    )
    expect(bridge.hostGestures).toEqual([])
  })

  it("an editor change becomes one host gesture for the control it changed", async () => {
    const bridge = synchronous(createDefaultPatch())
    store = new PluginStore(await connected(bridge), { storage: null })
    store.init()

    store.player.setVoiceMuted(0, true)
    store.playbackSettings.setAccentAmount(25)

    expect(bridge.hostGestures).toEqual(["mute1", "accent"])
    expect(bridge.controls.accentAmount).toBe(25)
  })
})

describe("more host parameters and CC bindings (#570)", () => {
  it("shows the host's automation of Pace without sending it back or losing the undo history", async () => {
    const bridge = synchronous(createDefaultPatch())
    store = new PluginStore(await connected(bridge), {
      storage: null,
      pointerTarget: null,
    })
    store.init()
    store.history.push()
    store.sequencerStore.patch = { ...store.sequencerStore.patch, tempo: 97 }
    const before = bridge.sent.length

    bridge.automateSettings({ pace: "16th", maxNotesPerStep: 2 })

    expect(store.sequencerStore.patch).toMatchObject({
      pace: "16th",
      maxNotesPerStep: 2,
      tempo: 97,
    })
    expect(bridge.sent.slice(before)).toEqual([])
    expect(bridge.hostGestures).toEqual([])
    expect(store.history.canUndo).toBe(true)
    // the next edit builds on native's automated revision, so it isn't stale
    store.sequencerStore.patch = { ...store.sequencerStore.patch, tempo: 98 }
    expect(bridge.patch).toMatchObject({ pace: "16th", tempo: 98 })
  })

  it("makes an editor change of Sync voices one host gesture", async () => {
    const bridge = synchronous(createDefaultPatch())
    store = new PluginStore(await connected(bridge), {
      storage: null,
      pointerTarget: null,
    })
    store.init()

    store.sequencerStore.patch = {
      ...store.sequencerStore.patch,
      syncVoices: true,
    }

    expect(bridge.hostGestures).toEqual(["syncVoices"])
  })

  it("records a drag as one host gesture from press to release", async () => {
    const bridge = synchronous(createDefaultPatch())
    const target = new EventTarget()
    store = new PluginStore(await connected(bridge), {
      storage: null,
      pointerTarget: target,
    })
    store.init()

    target.dispatchEvent(new Event("pointerdown"))
    for (const amount of [21, 22, 23])
      store.playbackSettings.setAccentAmount(amount)
    target.dispatchEvent(new Event("pointerup"))
    store.playbackSettings.setAccentAmount(30)

    expect(
      bridge.sent.flatMap((m) => (m.type === "pointer" ? [m.down] : [])),
    ).toEqual([true, false])
    // the drag's three values are one gesture; the key-like change after it another
    expect(bridge.hostGestures).toEqual(["accent", "accent"])
  })

  // A blur doesn't bubble but is captured: the window's capture listener
  // hears every field's. Pressing a control moves the focus off the last
  // one, and that blur must not read as the pointer going up.
  it("keeps a drag one gesture when the press moves the focus off another control", async () => {
    const bridge = synchronous(createDefaultPatch())
    store = new PluginStore(await connected(bridge), {
      storage: null,
      pointerTarget: window,
    })
    store.init()
    const focused = document.body.appendChild(document.createElement("input"))

    window.dispatchEvent(new Event("pointerdown"))
    focused.dispatchEvent(new FocusEvent("blur"))
    for (const amount of [21, 22, 23])
      store.playbackSettings.setAccentAmount(amount)
    window.dispatchEvent(new Event("pointerup"))
    focused.remove()

    expect(bridge.hostGestures).toEqual(["accent"])
    // the window losing focus still lets go: its release may never arrive
    window.dispatchEvent(new Event("pointerdown"))
    window.dispatchEvent(new FocusEvent("blur"))
    expect(
      bridge.sent.flatMap((m) => (m.type === "pointer" ? [m.down] : [])),
    ).toEqual([true, false, true, false])
  })

  it("binds a mute to the next CC from the host's track, which then mutes the voice", async () => {
    const bridge = synchronous(createDefaultPatch())
    store = new PluginStore(await connected(bridge), {
      storage: null,
      pointerTarget: null,
    })
    store.init()

    store.ccBindings.learn(5)
    expect(store.ccBindings.info?.learning).toBe(5)
    bridge.hostCC(2, 74, 100)
    expect(store.ccBindings.info).toEqual({
      bindings: [{ param: 5, channel: 2, cc: 74 }],
      learning: null,
    })

    bridge.hostCC(2, 74, 127)
    expect(store.player.mutedVoices).toEqual([1])
    expect(bridge.hostGestures).toEqual(["mute2"])
    bridge.hostCC(2, 74, 0)
    expect(store.player.mutedVoices).toEqual([])

    store.ccBindings.unbind(5)
    expect(store.ccBindings.info?.bindings).toEqual([])
  })

  // Native ends a learn at the hello, before it writes `ready`
  // (EditorBridge::Hello). The fake must too, or a reloaded dev editor
  // shows a control still waiting for a CC that nothing is learning.
  it("tells a reloaded editor no learn is armed, as native's ready does", async () => {
    const bridge = synchronous(createDefaultPatch())
    const first = await connected(bridge)
    first.send({ type: "bindCC", param: 5, learn: true })
    expect(bridge.ccBindings.learning).toBe(5)

    const reloaded = await connected(bridge)

    expect(reloaded.ready.ccBindings).toEqual({ bindings: [], learning: null })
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

describe("host MIDI through the bridge (#428)", () => {
  it("records a note from the plug-in's track into the record target and sends the take to native", async () => {
    const bridge = synchronous(createDefaultPatch())
    store = new PluginStore(await connected(bridge), { storage: null })
    store.init()
    store.recorder.setRecording(true)

    bridge.input([[0x90, 67, 100]])

    expect(store.sequencerStore.patch.steps[0].notes).toEqual([67])
    const last = sentPatches(bridge).at(-1)
    expect(last?.type === "patch" ? last.patch.steps[0].notes : null).toEqual([
      67,
    ])
  })

  // the plug-in's MIDI settings offer the input filter for the host's
  // input (#470), so it has to apply to it
  it("holds host input to the input filter, as it does a Web MIDI input's", async () => {
    const bridge = synchronous(createDefaultPatch())
    store = new PluginStore(await connected(bridge), { storage: null })
    store.init()
    store.recorder.setRecording(true)
    store.midiDeviceStore.setFilter({ channels: [2] })

    // channel 1 is filtered out, channel 2 is let through
    bridge.input([[0x90, 67, 100]])
    expect(store.sequencerStore.patch.steps[0].notes).toEqual([])
    bridge.input([[0x91, 69, 100]])
    expect(store.sequencerStore.patch.steps[0].notes).toEqual([69])
  })

  it("auditions every quarter of a host bar when it is longer than the patch bar", async () => {
    const patch = createDefaultPatch()
    patch.pace = "1bar"
    patch.voices[0].pace = "4th"
    patch.steps[0].notes = [60]
    const bridge = synchronous(patch)
    store = new PluginStore(await connected(bridge), { storage: null })
    store.init()
    bridge.push({
      type: "transport",
      epoch: 0,
      playing: false,
      paused: false,
      step: null,
      beat: 0,
      meter: { numerator: 5, denominator: 4, anchor: 0, bar: 1 },
    })

    store.player.previewStep(0)

    const [sent] = previewsSent(bridge)
    expect(sent).toMatchObject({ lengthBeats: 5 })
    const events = sent?.type === "previewStep" ? sent.events : []
    expect(
      events.filter((e) => e.type === "noteOn").map((e) => e.beat),
    ).toEqual([0, 1, 2, 3, 4])
    expect(store.sequencerStore.patch.signatures).toBeUndefined()
  })

  it("keeps a take armed when reopening while the host runs and records held input", async () => {
    const bridge = synchronous(createDefaultPatch())
    store = new PluginStore(await connected(bridge), { storage: null })
    store.init()
    store.recorder.setTarget(2)
    store.recorder.setRecording(true)
    expect(bridge.recording).toEqual({ armed: true, target: 2 })

    // the editor closes mid-take: its page and stores are gone
    bridge.close()
    store.dispose()
    store = null
    bridge.input([[0x90, 67, 100]])
    expect(bridge.recording.armed).toBe(true)

    store = new PluginStore(await connected(bridge), { storage: null })
    store.init()
    await new Promise((resolve) => setTimeout(resolve, 0))

    // #472: the host keeps playing but the armed sequence stays silent.
    bridge.push({
      type: "transport",
      epoch: 1,
      host: true,
      playing: false,
      paused: false,
      step: null,
      beat: 12,
    })
    expect(store.player.hostPlaying).toBe(true)
    expect(bridge.recording.armed).toBe(true)
    expect(store.recorder.isRecording).toBe(true)
    expect(store.sequencerStore.patch.steps[2].notes).toEqual([67])
    const last = sentPatches(bridge).at(-1)
    expect(last?.type === "patch" ? last.patch.steps[2].notes : null).toEqual([
      67,
    ])
  })

  // #472: armed, native keeps the sequence silent while the host plays and
  // stamps input with no step, so it all lands on the record target
  it("records into the target, not the step the host's play reached, while armed", async () => {
    const patch = createDefaultPatch()
    const bridge = new FakeNativeBridge({
      patch,
      deliver: (run) => run(),
      setInterval: () => null,
      clearInterval: () => {},
    })
    store = new PluginStore(await connected(bridge), { storage: null })
    store.init()
    store.player.play()
    expect(store.player.isPlaying).toBe(true)
    store.recorder.setTarget(3)
    store.recorder.setRecording(true)

    bridge.input([[0x90, 67, 100]])
    bridge.input([[0xb0, 74, 64]], 0.25)

    expect(store.sequencerStore.patch.steps[3].notes).toEqual([67])
    expect(store.recorder.recordedLane).toMatchObject({ step: 3, cc: 74 })
    // and the editor shows no playhead while the take is armed
    expect(store.player.isPlaying).toBe(false)
  })

  it("records a knob on the step native was playing at the knob's sample, not the record target", async () => {
    const bridge = synchronous(createDefaultPatch())
    store = new PluginStore(await connected(bridge), { storage: null })
    store.init()
    store.recorder.setRecording(true)

    bridge.push({
      type: "input",
      events: [
        {
          data: [0xb0, 74, 64],
          step: 1,
          beatInStep: 0.25,
          beat: 1.25,
          epoch: 0,
        },
      ],
    })

    expect(store.recorder.recordedLane).toMatchObject({ step: 1, cc: 74 })
    // outside a delivery there is no progress to record against
    expect(store.player.stepProgress()).toBeNull()
  })

  it("auditions a step by sending native its notes and length, without programs", async () => {
    const patch = createDefaultPatch()
    patch.steps[0] = { ...patch.steps[0], notes: [60, 64] }
    const bridge = synchronous(patch)
    store = new PluginStore(await connected(bridge), { storage: null })
    store.init()

    store.player.previewStep(0)

    const sent = bridge.sent.find((message) => message.type === "previewStep")
    expect(sent).toMatchObject({
      step: 0,
      lengthBeats: paceBeats(stepPace(patch, 0)),
    })
    const events = sent?.type === "previewStep" ? sent.events : []
    expect(events.some((event) => event.type === "noteOn")).toBe(true)
    expect(
      events.every((event) => ["noteOn", "noteOff", "cc"].includes(event.type)),
    ).toBe(true)
    expect(bridge.auditions).toHaveLength(1)
    expect(store.player.bridgeError).toBeNull()
    expect(store.player.preview?.step).toBe(0)
  })

  // #484: the chord dialog hands previewStep the patch its import would
  // make. A previewStep without the parameter still satisfies Player, so
  // only this catches the plug-in sounding the step as it already is.
  it("a plug-in audition sends the chord asked for, not the notes already on the step", async () => {
    const patch = {
      ...createDefaultPatch(),
      pace: "1bar" as const,
      signatures: [{ bar: 1, numerator: 3, denominator: 4 }],
    }
    patch.steps[0] = { ...patch.steps[0], notes: [60] }
    const bridge = synchronous(patch)
    store = new PluginStore(await connected(bridge), { storage: null })
    store.init()
    const held = store.sequencerStore.patch
    const candidate = {
      ...held,
      steps: held.steps.map((step, index) =>
        index === 0 ? { ...step, notes: [62, 65, 69] } : step,
      ),
    }
    const patchesBefore = sentPatches(bridge).length

    store.player.previewStep(0, candidate)

    const [sent] = previewsSent(bridge)
    const notes =
      sent?.type === "previewStep"
        ? sent.events
            .filter((event) => event.type === "noteOn")
            .map((event) => event.number)
        : []
    // voice 1 alone, on the nth rule: the chord's first note, not the old C
    expect(notes).toContain(62)
    expect(notes).not.toContain(60)
    // a bar of 3/4 (#457), through the candidate's own signatures
    expect(sent).toMatchObject({ step: 0, lengthBeats: 3 })
    // heard, not adopted: native's patch stays the editor's
    expect(sentPatches(bridge)).toHaveLength(patchesBefore)
    expect(store.sequencerStore.patch).toBe(held)
  })

  it("shows the dots native's transport snapshot reports", async () => {
    const bridge = synchronous(createDefaultPatch())
    store = new PluginStore(await connected(bridge), { storage: null })
    store.init()

    bridge.push({
      type: "transport",
      epoch: 1,
      playing: true,
      paused: false,
      step: 2,
      beat: 2,
      voiceDots: [0, 1, 2, 3],
      playingDots: [1, null, 0, null],
      tempo: 120,
      auditioning: false,
    })

    expect(store.player.voiceDots).toEqual([0, 1, 2, 3])
    expect(store.player.playingDots).toEqual([1, null, 0, null])
  })
})

// #466: a step audition heard on the plug-in's own output, through the
// browser's built-in sound, once its SoundFont has loaded
describe("the plugin editor's audition sound", () => {
  it("auditions as MIDI only while the built-in sound is loading", async () => {
    const sound = new FakeSound()
    const { bridge, store } = await soundStore(sound)

    store.player.previewStep(0)

    const [sent] = previewsSent(bridge)
    expect(sent).not.toHaveProperty("audio")
    expect(
      sent?.type === "previewStep" &&
        sent.events.some((event) => event.type === "noteOn"),
    ).toBe(true)
    expect(sound.renders).toHaveLength(0)
  })

  it("auditions on the built-in sound once it is ready, and native takes the samples", async () => {
    const sound = new FakeSound()
    const { bridge, store, patch } = await soundStore(sound)
    runInAction(() => {
      sound.state = "ready"
    })

    store.player.previewStep(0)

    const [sent] = previewsSent(bridge)
    expect(sent).toMatchObject({ step: 0, audio: 1 })
    expect(sound.renders).toHaveLength(1)
    const { request, onChunk } = sound.renders[0]
    const seconds = (paceBeats(stepPace(patch, 0)) * 60) / 120
    expect(request).toMatchObject({
      sampleRate: FAKE_SAMPLE_RATE,
      frames: Math.ceil((seconds + AUDITION_TAIL_SECONDS) * FAKE_SAMPLE_RATE),
    })
    // each voice's instrument, then the step's notes
    expect(request.messages[0].data).toEqual([
      0xc0 | (patch.voices[0].channel - 1),
      patch.voices[0].program,
    ])
    expect(request.messages.some(({ data }) => (data[0] & 0xf0) === 0x90)).toBe(
      true,
    )
    const samples = Float32Array.from({ length: 4096 }, (_, i) => i / 4096)
    onChunk({ at: 0, samples, done: false })
    await settle()
    expect(bridge.auditionSound).toHaveLength(1)
    expect(bridge.auditionSound[0]).toMatchObject({
      audition: 1,
      at: 0,
      total: request.frames,
    })
    expect([...bridge.auditionSound[0].samples]).toEqual([...samples])
  })

  // #499: an instrument on another track hears the audition too
  it.each([
    ["with the built-in sound ready", {}],
    ["in a set saved with auditionMidi off", { auditionMidi: false }],
  ])("sends an audition's MIDI %s", async (_, savedControls) => {
    const sound = new FakeSound()
    const { bridge, store } = await soundStore(sound, savedControls)
    runInAction(() => {
      sound.state = "ready"
    })

    store.player.previewStep(0)

    const [sent] = previewsSent(bridge)
    expect(sent).toMatchObject({ audio: 1 })
    expect(
      sent?.type === "previewStep" &&
        sent.events.some((event) => event.type === "noteOn"),
    ).toBe(true)
  })

  it("stops rendering an audition native cut, and sends none of its rest", async () => {
    const sound = new FakeSound()
    const { bridge, store } = await soundStore(sound)
    runInAction(() => {
      sound.state = "ready"
    })

    store.player.previewStep(0)
    store.player.stopPreview()

    expect(sound.renders[0].cancelled).toBe(true)
    sound.renders[0].onChunk({
      at: 0,
      samples: new Float32Array(64),
      done: false,
    })
    await settle()
    expect(bridge.auditionSound).toHaveLength(0)
  })

  it("sends no chunk a cut audition had queued, so the next one's first chunk isn't kept waiting", async () => {
    const sound = new FakeSound()
    const { bridge, store } = await soundStore(sound)
    runInAction(() => {
      sound.state = "ready"
    })

    store.player.previewStep(0)
    // the worker is ahead of the bridge: three chunks wait their turn
    for (const at of [0, 2048, 4096])
      sound.renders[0].onChunk({
        at,
        samples: new Float32Array(4096),
        done: false,
      })
    store.player.previewStep(0)
    sound.renders[1].onChunk({
      at: 0,
      samples: new Float32Array(4096),
      done: false,
    })
    await settle()

    const chunks = bridge.sent.filter(
      (message) => message.type === "auditionAudio",
    )
    expect(chunks.map((chunk) => chunk.audition)).toEqual([2])
    expect(bridge.auditionSound).toHaveLength(1)
  })

  it("still sounds the next audition after native's answer to a chunk was lost", async () => {
    const sound = new FakeSound()
    const { bridge, store, lost } = await soundStore(sound)
    runInAction(() => {
      sound.state = "ready"
    })
    vi.useFakeTimers()
    try {
      const chunk = { samples: new Float32Array(4096), done: false }
      store.player.previewStep(0)
      // native's outbox overflowed: the answer never comes
      lost.answers = true
      sound.renders[0].onChunk({ at: 0, ...chunk })
      await vi.advanceTimersByTimeAsync(0)
      lost.answers = false

      await vi.advanceTimersByTimeAsync(AUDITION_ANSWER_MS)
      store.player.previewStep(0)
      sound.renders[1].onChunk({ at: 0, ...chunk })
      await vi.advanceTimersByTimeAsync(0)

      expect(
        bridge.auditionSound.map(({ audition, at }) => ({ audition, at })),
      ).toEqual([
        { audition: 1, at: 0 },
        { audition: 2, at: 0 },
      ])
    } finally {
      vi.useRealTimers()
    }
  })
})
