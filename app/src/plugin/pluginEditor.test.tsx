import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest"
import en from "../localize/en"
import { formatIn } from "../localize/messages"
import { opened } from "../test/dialogs"
import { immediateStepWork } from "../test/fakes"
import { stepName } from "../test/names"
import { voiceSettings } from "../test/voices"
import { PluginStore, type PluginStoreOptions } from "./createPluginStore"
import { FAKE_CAPABILITIES, FakeNativeBridge } from "./fakeNativeBridge"
import { hostParamAt, hostParamLabels } from "./HostParamMenu"
import {
  BridgeCapability,
  connect,
  OutputsInfo,
  VoicePortsInfo,
} from "./nativeBridge"
import { pluginUI } from "./pluginUI"
import { PluginEditor } from "./startEditor"

let store: PluginStore | null = null
let bridge: FakeNativeBridge | null = null
afterEach(() => {
  store?.dispose()
  bridge?.dispose()
  store = null
  bridge = null
})

const renderEditor = async ({
  capabilities = FAKE_CAPABILITIES,
  outputs,
  voicePorts,
  theme,
  ...options
}: PluginStoreOptions & {
  capabilities?: BridgeCapability[]
  outputs?: Partial<OutputsInfo>
  voicePorts?: Partial<VoicePortsInfo>
  theme?: Record<string, unknown> | null
} = {}) => {
  bridge = new FakeNativeBridge({
    capabilities,
    outputs,
    voicePorts,
    theme,
    deliver: (run) => run(),
    setInterval: () => null,
    clearInterval: () => {},
  })
  const handshake = await connect(bridge)
  if (!handshake.ok) throw new Error("no handshake")
  store = new PluginStore(handshake.connection, { storage: null, ...options })
  store.init()
  render(
    <PluginEditor
      store={store}
      ui={pluginUI(
        handshake.connection,
        store.player,
        store.voicePorts,
        store.ccBindings,
      )}
    />,
  )
  return { store, bridge }
}

const withoutAuditionSound = FAKE_CAPABILITIES.filter(
  (each) => each !== "auditionAudio",
)

describe("the plugin editor", () => {
  // #466: the built-in sound plays a voice's instrument for auditions, so
  // the picker is back; the browser's synth mute is not (nothing to mute)
  it("gives each voice its instrument picker back, saved with the patch, with no synth mute", async () => {
    const { store, bridge } = await renderEditor()
    const settings = voiceSettings(1)
    expect(settings.getByLabelText("Channel")).toBeInTheDocument()
    expect(settings.getByLabelText("Instrument")).toBeEnabled()
    expect(
      screen.queryByRole("button", { name: "Mute the built-in synth" }),
    ).toBeNull()
    // linking gives every voice voice 1's instrument: an edit native keeps
    const first = store.sequencerStore.patch.voices[0].program
    fireEvent.click(
      settings.getByRole("button", {
        name: "Use this instrument on every voice",
      }),
    )
    const sent = bridge.sent
      .filter((message) => message.type === "patch")
      .at(-1)
    expect(
      sent?.type === "patch" && sent.patch.voices.map((voice) => voice.program),
    ).toEqual([first, first, first, first])
  })

  it("has no instrument picker where native plays no audition sound", async () => {
    await renderEditor({ capabilities: withoutAuditionSound })
    expect(voiceSettings(1).queryByLabelText("Instrument")).toBeNull()
  })

  // #499: auditions always send MIDI, so nothing chooses that any more
  it("has no Send auditions as MIDI setting, and says when the built-in sound failed", async () => {
    await renderEditor()
    fireEvent.click(screen.getByRole("button", { name: "Settings" }))
    await opened("Settings")
    expect(
      screen.queryByRole("checkbox", { name: "Send auditions as MIDI" }),
    ).toBeNull()
    // no synth in the test page: the note says auditions are MIDI only
    expect(
      screen.getByText(
        /The built-in sound didn't load: auditions go out as MIDI/,
      ),
    ).toBeInTheDocument()
  })

  // #468: "ch 1" read as the MIDI channel, which the voice settings set
  it("names voices Voice N, not by a GM instrument nothing plays or a MIDI channel", async () => {
    await renderEditor()
    // the first patch's first voice is a violin in the browser
    expect(screen.queryByText("Violin")).toBeNull()
    expect(
      screen.getByRole("button", { name: "1 Voice 1, select voice" }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "2 Voice 2, select voice" }),
    ).toBeInTheDocument()
    // The envelope editor also names CC channels outside the voice lanes.
    const lanes = within(screen.getByRole("region", { name: "Patterns" }))
    expect(lanes.queryByText(/\bch \d+/)).toBeNull()
  })

  // #468: the phone's voice sheet adds "Voice {n}" before the instrument; the
  // plug-in's whole name is that already
  it("names a voice once in a phone's voice sheet and dot title", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: Number(/min-width: (\d+)px/.exec(query)?.[1] ?? 0) <= 375,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    onTestFinished(() => {
      vi.unstubAllGlobals()
    })
    await renderEditor()
    fireEvent.click(screen.getByRole("tab", { name: "Step" }))
    const lanes = within(screen.getByRole("region", { name: "Patterns" }))
    const head = lanes.getByRole("button", { name: /^1 .*, select voice$/ })
    if (head.getAttribute("aria-expanded") !== "true") fireEvent.click(head)
    fireEvent.click(lanes.getByRole("button", { name: "Voice 1 settings" }))
    const sheet = screen.getByRole("dialog", { name: "Voice 1 settings" })
    expect(within(sheet).getByText("Voice 1")).toBeVisible()
    expect(within(sheet).queryByText(/Voice 1 · /)).toBeNull()
    expect(sheet).not.toHaveTextContent(/\bch \d+/)
  })

  // #468: the sequence plays at the host's tempo, so the field shows it
  describe("the tempo field", () => {
    // as native's transport snapshot: tempo 0 is "not known"
    const snapshot = (bridge: FakeNativeBridge, tempo: number) =>
      bridge.push({
        type: "transport",
        epoch: 0,
        playing: false,
        paused: false,
        step: null,
        beat: 0,
        voiceDots: null,
        playingDots: null,
        tempo,
        auditioning: false,
        age: 0,
        stepBeat: null,
        cycle: null,
        meter: null,
      })
    const field = () => screen.getByRole("status", { name: "Tempo" })

    it("shows the host's tempo read only, following Live's changes", async () => {
      // as in the plug-in, which can't start the host (hostTransport)
      const { store, bridge } = await renderEditor({
        capabilities: FAKE_CAPABILITIES.filter(
          (each) => each !== "transportCommands",
        ),
      })
      const saved = store.sequencerStore.patch.tempo
      // before the first snapshot: the patch's, still not editable
      expect(field()).toHaveTextContent(`${saved} BPM`)
      expect(screen.queryByRole("spinbutton", { name: "Tempo" })).toBeNull()
      const sent = bridge.sent.length

      act(() => snapshot(bridge, 87))
      expect(field()).toHaveTextContent("87 BPM")
      act(() => snapshot(bridge, 123.456))
      expect(field()).toHaveTextContent("123.46 BPM")
      act(() => snapshot(bridge, 90.5))
      expect(field()).toHaveTextContent("90.5 BPM")
      // the host sends none: back to the patch's
      act(() => snapshot(bridge, 0))
      expect(field()).toHaveTextContent(`${saved} BPM`)
      // never the patch's to change: the file keeps it for the browser app
      expect(store.sequencerStore.patch.tempo).toBe(saved)
      expect(bridge.sent.length).toBe(sent)
    })
  })

  it("doesn't warn that Web MIDI is missing or nothing is routed", async () => {
    await renderEditor()
    expect(screen.queryByText(/support Web MIDI/)).toBeNull()
    expect(screen.queryByText(/Nothing is routed|no output/i)).toBeNull()
  })

  // #470: the plug-in records what reaches the host track; Web MIDI inputs
  // are not a thing it has, so telling the user to tick one is false
  it("never tells the user to tick a MIDI input while armed to record", async () => {
    const { bridge } = await renderEditor()
    fireEvent.click(screen.getByRole("button", { name: "Record" }))
    expect(store?.recorder.isRecording).toBe(true)
    expect(document.body.textContent).not.toMatch(/Tick a MIDI input/)

    // and a note from the host track lands in the armed step
    act(() => bridge.input([[0x90, 67, 100]]))
    expect(store?.sequencerStore.patch.steps[0].notes).toEqual([67])
    expect(document.body.textContent).not.toMatch(/Tick a MIDI input/)
  })

  it("has a MIDI tab that names the host track as the input, with only what applies in a host", async () => {
    await renderEditor()
    fireEvent.click(screen.getByRole("button", { name: "Settings" }))
    const dialog = within(await opened("Settings"))
    fireEvent.click(dialog.getByRole("button", { name: "MIDI" }))

    const headings = dialog
      .getAllByRole("heading", { level: 3 })
      .map((heading) => heading.textContent)
    // no Web MIDI enable, ports, combined outputs, modulation or clock
    expect(headings).toEqual([
      "Input",
      "Voice MIDI ports",
      "CC bindings",
      "Input filter",
    ])
    expect(dialog.getByText(/MIDI coming into this track/)).toBeVisible()
    expect(dialog.getByText(/Monitor to In/)).toBeVisible()
    expect(dialog.queryByRole("checkbox", { name: /Built-in/ })).toBeNull()
    expect(dialog.queryByRole("button", { name: /Enable MIDI/ })).toBeNull()
    expect(dialog.queryByText(/ticked/)).toBeNull()
  })

  // #516: one Puncher can reach a Live track per voice only through ports
  const voicePortsTab = async () => {
    fireEvent.click(screen.getByRole("button", { name: "Settings" }))
    const dialog = within(await opened("Settings"))
    fireEvent.click(dialog.getByRole("button", { name: "MIDI" }))
    return dialog
  }
  const optionsOf = (select: HTMLElement) =>
    within(select)
      .getAllByRole("option")
      .map((option) => option.textContent)

  it("lists the ports native reports in a row per voice, None by default, and sends a choice to native by name", async () => {
    const { bridge } = await renderEditor()
    const dialog = await voicePortsTab()
    for (const voice of [1, 2, 3, 4]) {
      const row = dialog.getByRole("combobox", { name: `Voice ${voice}` })
      expect(optionsOf(row)).toEqual(["None", "Port A", "Port B"])
      expect(row).toHaveValue("")
    }
    fireEvent.change(dialog.getByRole("combobox", { name: "Voice 2" }), {
      target: { value: "Port B" },
    })
    expect(bridge.voicePorts.voices).toEqual([null, "Port B", null, null])
    expect(dialog.getByRole("combobox", { name: "Voice 2" })).toHaveValue(
      "Port B",
    )
    fireEvent.change(dialog.getByRole("combobox", { name: "Voice 2" }), {
      target: { value: "" },
    })
    expect(bridge.voicePorts.voices).toEqual([null, null, null, null])
  })

  it("keeps a saved port that's missing in its menu, marked disconnected", async () => {
    await renderEditor({
      voicePorts: {
        available: ["Port A"],
        voices: ["Gone", null, "Gone", null],
      },
    })
    const dialog = await voicePortsTab()
    const row = dialog.getByRole("combobox", { name: "Voice 1" })
    expect(row).toHaveValue("Gone")
    expect(optionsOf(row)).toEqual(["None", "Port A", "Gone (disconnected)"])
  })

  it("shows a port added since the plug-in loaded when the settings open", async () => {
    const { bridge } = await renderEditor()
    bridge.setAvailablePorts(["Port A", "Port B", "Added in loopMIDI"])
    const dialog = await voicePortsTab()
    expect(
      optionsOf(dialog.getByRole("combobox", { name: "Voice 1" })),
    ).toEqual(["None", "Port A", "Port B", "Added in loopMIDI"])
  })

  it("has no voice port rows with a native that has no voice ports", async () => {
    await renderEditor({
      capabilities: FAKE_CAPABILITIES.filter((each) => each !== "voicePorts"),
    })
    const dialog = await voicePortsTab()
    expect(dialog.queryByRole("combobox", { name: "Voice 1" })).toBeNull()
  })

  // #572: the same ports, from the voice's own settings
  describe("a voice's MIDI out port in its strip", () => {
    const portButton = () =>
      voiceSettings(1).getByRole("button", { name: "MIDI out port" })

    it("sits between the instrument and the channel, and a choice reaches native and Settings", async () => {
      const { bridge } = await renderEditor()
      voiceSettings(1)
      const order = [
        ...document.querySelectorAll(
          "[data-voice-options] [aria-label='Instrument'], [data-voice-options] [data-voice-port], [data-voice-options] [aria-label='Channel']",
        ),
      ].map((each) => each.getAttribute("aria-label"))
      expect(order).toEqual(["Instrument", "MIDI out port", "Channel"])
      fireEvent.click(portButton())
      const panel = within(
        screen.getByRole("dialog", { name: "MIDI out port" }),
      )
      const select = panel.getByRole("combobox", { name: "MIDI out port" })
      expect(optionsOf(select)).toEqual(["None", "Port A", "Port B"])
      fireEvent.change(select, { target: { value: "Port B" } })
      expect(bridge.voicePorts.voices).toEqual(["Port B", null, null, null])
      // named by the port while one is chosen
      expect(portButton()).toHaveAccessibleDescription("Port B")
      expect(portButton()).toHaveAttribute("title", "Port B")
      const dialog = await voicePortsTab()
      expect(dialog.getByRole("combobox", { name: "Voice 1" })).toHaveValue(
        "Port B",
      )
    })

    // the ports are read again as the field shows, not on every render of
    // it: each one has native list the computer's MIDI ports
    it("asks native for the ports as its field opens, not again when a choice redraws it", async () => {
      const { bridge } = await renderEditor()
      const refreshes = () =>
        bridge.sent.filter((m) => m.type === "refreshVoicePorts").length
      const before = refreshes()
      fireEvent.click(portButton())
      // (StrictMode mounts the field's effect twice here, not in a build)
      const opened = refreshes()
      expect(opened).toBeGreaterThan(before)
      fireEvent.change(
        screen.getByRole("combobox", { name: "MIDI out port" }),
        { target: { value: "Port A" } },
      )
      expect(bridge.voicePorts.voices[0]).toBe("Port A")
      expect(refreshes()).toBe(opened)
    })

    it("comes before the channel where there is no instrument field", async () => {
      await renderEditor({ capabilities: withoutAuditionSound })
      const button = portButton()
      expect(
        button.compareDocumentPosition(screen.getByLabelText("Channel")) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy()
    })

    it("is not there with a native that has no voice ports", async () => {
      await renderEditor({
        capabilities: FAKE_CAPABILITIES.filter((each) => each !== "voicePorts"),
      })
      expect(
        voiceSettings(1).queryByRole("button", { name: "MIDI out port" }),
      ).toBeNull()
    })
  })

  // #570: a host parameter's control can follow a CC from the host's track
  it("binds a mute to a CC from the control's own menu, then lists and removes it in Settings", async () => {
    const { bridge } = await renderEditor({ pointerTarget: null })
    const mute = screen.getAllByRole("button", { name: "Mute Voice 2" })[0]
    fireEvent.contextMenu(mute)
    fireEvent.click(screen.getByRole("menuitem", { name: "Bind to CC" }))
    expect(bridge.ccBindings.learning).toBe(5)
    act(() => bridge.hostCC(1, 20, 64))
    expect(bridge.ccBindings.bindings).toEqual([
      { param: 5, channel: 1, cc: 20 },
    ])
    fireEvent.contextMenu(mute)
    expect(
      screen.getByRole("menuitem", {
        name: "Remove CC binding (CC 20, channel 1)",
      }),
    ).toBeInTheDocument()
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: "Escape",
    })

    const dialog = await voicePortsTab()
    expect(dialog.getByText("CC 20, channel 1")).toBeVisible()
    fireEvent.click(
      dialog.getByRole("button", { name: "Remove CC binding: Mute Voice 2" }),
    )
    expect(bridge.ccBindings.bindings).toEqual([])
    expect(dialog.getByText("Nothing is bound to a CC yet.")).toBeVisible()
  })

  it("finds the CC menu on each host parameter's control the editor shows", async () => {
    await renderEditor({ pointerTarget: null })
    const labels = hostParamLabels(en, formatIn("en"))
    // every control on the main view (the accent's is in Settings)
    const found = new Set<number>()
    for (const element of document.querySelectorAll("[aria-label]")) {
      const param = hostParamAt(element, labels)
      if (param !== null) found.add(param)
    }
    // Hold, Sync, Flip, Transpose, the mutes, solo, Pace, Notes, Sync voices
    expect([...found].sort((a, b) => a - b)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12,
    ])
    const dialog = within(
      await (async () => {
        fireEvent.click(screen.getByRole("button", { name: "Settings" }))
        return opened("Settings")
      })(),
    )
    expect(
      hostParamAt(
        dialog.getByRole("spinbutton", { name: "Accent amount" }),
        labels,
      ),
    ).toBe(9)
  })

  // WebView2 can't carry a DownloadURL file out of the page, so the drag
  // goes over the bridge and native starts the system drag
  it("drags a step out through native, not the page's DownloadURL", async () => {
    const { bridge, store } = await renderEditor({
      stepWork: immediateStepWork(),
    })
    act(() => {
      store.sequencerStore.patch.steps[0].notes = [60]
    })
    const step = screen.getByRole("button", { name: stepName(1) })
    fireEvent.pointerEnter(step)
    await act(async () => {})
    const data = new Map<string, string>()
    const started = fireEvent.dragStart(step, {
      dataTransfer: {
        effectAllowed: "all",
        setData: (type: string, value: string) => data.set(type, value),
      },
    })
    expect(started).toBe(false)
    expect(data.has("DownloadURL")).toBe(false)
    expect(bridge.drags).toHaveLength(1)
    expect(bridge.drags[0].name).toMatch(/step 1\.mid$/)
    expect(bridge.drags[0].bytes).toBeGreaterThan(14)
  })

  // native refuses a name over 120 bytes, a leading dot or a control
  // character, and a refused drag does nothing at all
  it("drags a step whose patch name native would refuse as a file name", async () => {
    const { bridge, store } = await renderEditor({
      stepWork: immediateStepWork(),
    })
    act(() => {
      store.sequencerStore.patch.name = `.${"Velvet\tHeron ".repeat(20)}`
      store.sequencerStore.patch.steps[0].notes = [60]
    })
    const step = screen.getByRole("button", { name: stepName(1) })
    fireEvent.pointerEnter(step)
    await act(async () => {})
    fireEvent.dragStart(step, {
      dataTransfer: { effectAllowed: "all", setData: () => {} },
    })
    expect(bridge.drags).toHaveLength(1)
    expect(bridge.drags[0].name).toMatch(/^Velvet-Heron .* step 1\.mid$/)
    expect(new TextEncoder().encode(bridge.drags[0].name).length).toBeLessThan(
      121,
    )
  })

  it("has no audio export in the File menu", async () => {
    await renderEditor()
    fireEvent.click(screen.getByRole("button", { name: "File" }))
    expect(
      screen.getByRole("menuitem", { name: "Export MIDI…" }),
    ).toBeInTheDocument()
    expect(screen.queryByRole("menuitem", { name: "Render Audio…" })).toBeNull()
  })

  // #484: the dialog is the browser's; the audition sends native the chord
  // from the patch the insert would make, and the insert reaches native as
  // an ordinary patch edit
  it("auditions a chord progression through native, then inserts it into the running editor", async () => {
    const { store, bridge } = await renderEditor()
    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: "Insert chord progression" }),
      )
    })
    const dialog = await opened("Insert chord progression")
    within(dialog).getByRole("button", { name: "Play" })
    const before = store.sequencerStore.patch
    const patchesSent = () =>
      bridge.sent.filter((message) => message.type === "patch")
    const patchesBefore = patchesSent().length

    await act(async () => {
      fireEvent.click(
        within(dialog).getByRole("button", { name: "Step 3, G major" }),
      )
    })
    const preview = bridge.sent
      .filter((message) => message.type === "previewStep")
      .at(-1)
    // the second chord, on whichever step the insert would put it
    const step = preview?.type === "previewStep" ? preview.step : -1
    expect(step).toBeGreaterThanOrEqual(0)
    expect(
      preview?.type === "previewStep" &&
        preview.events.some((event) => event.type === "noteOn"),
    ).toBe(true)
    expect(store.sequencerStore.patch).toBe(before)
    expect(patchesSent()).toHaveLength(patchesBefore)

    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "Insert" }))
    })
    expect(screen.queryByRole("dialog")).toBeNull()
    const inserted = store.sequencerStore.patch.steps[step].notes
    expect(inserted).not.toEqual(before.steps[step]?.notes ?? [])
    const sent = patchesSent().at(-1)
    expect(sent?.type === "patch" && sent.patch.steps[step].notes).toEqual(
      inserted,
    )
  })

  // #431's absence check, at the surface a user reads: every menu the top bar
  // opens and every Settings tab, as text, labels and tooltips. The bundle
  // still carries the shared i18n catalogs' synth strings (never rendered);
  // scripts/vst3/absence.mjs checks the files and the DLL. Auditions'
  // built-in sound (#466) is "the built-in sound" to a user, its picker
  // instrument names: never SoundFont, synth or audio render.
  it("shows no SoundFont, synth or audio-render text in any menu or Settings tab", async () => {
    await renderEditor()
    const seen: string[] = []
    const read = () => {
      seen.push(document.body.textContent ?? "")
      for (const el of document.querySelectorAll("[aria-label],[title]"))
        seen.push(
          `${el.getAttribute("aria-label") ?? ""} ${el.getAttribute("title") ?? ""}`,
        )
    }
    read()
    const menus = screen
      .getAllByRole("button")
      .filter((b) => b.getAttribute("aria-haspopup") === "menu")
    expect(menus.length).toBeGreaterThan(0)
    for (const menu of menus) {
      fireEvent.click(menu)
      read()
      fireEvent.keyDown(document.body, { key: "Escape" })
    }
    fireEvent.click(screen.getByRole("button", { name: "Settings" }))
    const dialog = await opened("Settings")
    const tabs = [...dialog.querySelectorAll("nav button")] as HTMLElement[]
    expect(tabs.length).toBeGreaterThan(1)
    for (const tab of tabs) {
      fireEvent.click(tab)
      read()
    }
    const forbidden =
      /sound ?font|\bsynth|render(ing)? audio|audio (export|render)|\bwav\b|\bmp3\b|general midi/i
    expect(
      seen
        .filter((text) => forbidden.test(text))
        .map((t) => t.match(forbidden)?.[0]),
    ).toEqual([])
  })

  it("plays through native where native runs the transport", async () => {
    const { store, bridge } = await renderEditor()
    fireEvent.click(screen.getByRole("button", { name: "Play" }))
    expect(bridge.sent).toContainEqual(
      expect.objectContaining({ type: "transport", command: "play" }),
    )
    expect(store.player.isPlaying).toBe(true)
  })

  // #451: the VST3 plug-in rejects transport commands (it can't start the
  // host), so its Play button did nothing; and it had no panic control (R6)
  it("doesn't offer a Play button that can't start the host", async () => {
    const { bridge } = await renderEditor({
      capabilities: FAKE_CAPABILITIES.filter(
        (each) => each !== "transportCommands" && each !== "ownPlay",
      ),
    })
    expect(
      screen.queryByRole("button", { name: /^(Play|Pause|Stop)$/ }),
    ).toBeNull()
    // #571: a stopped host is no words in the bar, and the panic is named
    // Panic beside its icon, still read out as All notes off
    expect(
      screen.queryByRole("status", { name: /press Play in your DAW/ }),
    ).toBeNull()
    expect(screen.queryByText(/Host stopped/)).toBeNull()
    const panic = screen.getByRole("button", { name: "All notes off" })
    expect(panic).toHaveTextContent("Panic")
    fireEvent.click(panic)
    expect(bridge.sent).toContainEqual(
      expect.objectContaining({ type: "panic" }),
    )
  })

  // #571 asks for the word wherever the button is. The plug-in window goes
  // down to 400 px (config.h), a phone's layout below 768: the word stays in
  // that bar and is only hidden by CSS below 28rem, where it doesn't fit.
  it("names the panic Panic in a narrow window's bar too", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: Number(/min-width: (\d+)px/.exec(query)?.[1] ?? 0) <= 600,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    onTestFinished(() => {
      vi.unstubAllGlobals()
    })
    await renderEditor({
      capabilities: FAKE_CAPABILITIES.filter(
        (each) => each !== "transportCommands",
      ),
    })
    // the phone's bar: tabs under it, not the desktop's columns
    expect(screen.getByRole("tab", { name: "Step" })).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "All notes off" }),
    ).toHaveTextContent("Panic")
  })

  // #473: with the host stopped, Play and Stop run the sequence on native's
  // own clock; off while the host plays, Play off while record is armed
  describe("own play", () => {
    const ownPlay = () =>
      renderEditor({
        capabilities: FAKE_CAPABILITIES.filter(
          (each) => each !== "transportCommands",
        ),
      })
    const hostReports = (playing: boolean) =>
      act(() =>
        bridge?.push({
          type: "transport",
          epoch: 9,
          playing,
          paused: false,
          host: playing,
          step: null,
          beat: 0,
        }),
      )

    it("offers Play with the host stopped, from the selected step, then Stop", async () => {
      const { store, bridge } = await ownPlay()
      fireEvent.click(screen.getByRole("button", { name: "Play" }))
      expect(bridge.sent).toContainEqual(
        expect.objectContaining({
          type: "transport",
          command: "play",
          from: 0,
        }),
      )
      expect(store.player.isPlaying).toBe(true)
      // the host is still stopped: nothing about it is shown (#571)
      expect(
        screen.queryByRole("status", { name: /press Play in your DAW/ }),
      ).toBeNull()
      fireEvent.click(screen.getByRole("button", { name: "Stop" }))
      expect(bridge.sent).toContainEqual(
        expect.objectContaining({ type: "transport", command: "stop" }),
      )
      expect(screen.getByRole("button", { name: "Play" })).toBeEnabled()
    })

    it("has no Play or Stop while the host plays", async () => {
      await ownPlay()
      await hostReports(true)
      expect(
        screen.queryByRole("button", { name: /^(Play|Pause|Stop)$/ }),
      ).toBeNull()
      expect(
        screen.getByRole("status", { name: /press Play in your DAW/ }),
      ).toHaveTextContent("Host playing")
      await hostReports(false)
      expect(screen.getByRole("button", { name: "Play" })).toBeEnabled()
    })

    it("turns Play off while record is armed", async () => {
      await ownPlay()
      fireEvent.click(screen.getByRole("button", { name: "Record" }))
      expect(screen.getByRole("button", { name: "Play" })).toBeDisabled()
    })
  })
})

// #464: each voice on its own DAW track, through linked voices. The
// transport bar menu that made an instance a voice output is gone (#513).
describe("voice outputs", () => {
  it("has no voice outputs menu in a normal Puncher's transport bar", async () => {
    const { bridge } = await renderEditor({
      outputs: { instance: 2, mains: [1, 2] },
    })
    expect(screen.queryByRole("button", { name: /voice outputs/ })).toBeNull()
    // still none once a voice output elsewhere links to this main
    act(() => bridge.setOutputs({ linkedVoices: [0, 2] }))
    expect(screen.queryByRole("button", { name: /voice outputs/ })).toBeNull()
    expect(screen.queryByText(/^Puncher 2/)).toBeNull()
  })

  it("gives a saved voice output's panel a way back to a main", async () => {
    const { bridge } = await renderEditor({
      outputs: { instance: 2, role: "voiceOutput", main: 1, mains: [1, 2] },
    })
    expect(
      screen.getByRole("heading", { name: "Puncher 2: voice output" }),
    ).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: stepName(1) })).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Use as a main" }))
    expect(bridge.sent).toContainEqual(
      expect.objectContaining({ type: "voiceOutput", role: "main" }),
    )
    expect(screen.queryByRole("heading", { name: /voice output/ })).toBeNull()
    expect(
      screen.getByRole("button", { name: stepName(1) }),
    ).toBeInTheDocument()
  })

  it("opens a voice output's editor as the panel, linked as native saved it", async () => {
    const { bridge } = await renderEditor({
      outputs: {
        instance: 3,
        role: "voiceOutput",
        main: 1,
        voice: 2,
        link: "linked",
        mains: [1, 2],
      },
    })
    expect(screen.getByLabelText("Voice")).toHaveValue("2")
    expect(screen.getByRole("status")).toHaveTextContent("Linked")
    // another voice of the same main: a request, shown once native answers
    fireEvent.change(screen.getByLabelText("Voice"), { target: { value: "3" } })
    expect(bridge.sent).toContainEqual(
      expect.objectContaining({ type: "voiceOutput", main: 1, voice: 3 }),
    )
    expect(screen.getByLabelText("Voice")).toHaveValue("3")
    // its main deleted: the link says so, and the main stays chosen
    act(() => bridge.setOutputs({ mains: [2], link: "mainMissing" }))
    expect(screen.getByRole("status")).toHaveTextContent("Main missing")
    expect(screen.getByLabelText("Main")).toHaveValue("1")
  })
})

// #569: every Puncher in a host shares one WebView2 local storage, so the
// theme is the instance's, saved by native; the shared key is only where a
// new instance starts
describe("each instance's theme", () => {
  const LIGHT = { mode: "light", dark: "dark", light: "light" }
  const DARK = { mode: "dark", dark: "dark", light: "light" }
  const shown = () => document.documentElement.dataset.theme
  const sharedTheme = (choice: unknown): Storage => {
    const data = new Map<string, string>([
      ["midiseq.theme", JSON.stringify(choice)],
    ])
    return {
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => {
        data.set(key, value)
      },
      removeItem: (key) => {
        data.delete(key)
      },
      clear: () => data.clear(),
      key: () => null,
      get length() {
        return data.size
      },
    }
  }
  const themesSent = (to: FakeNativeBridge) =>
    to.sent.flatMap((m) => (m.type === "theme" ? [m.theme] : []))

  it("shows each instance's saved theme, not the one last chosen elsewhere", async () => {
    const storage = sharedTheme(DARK)
    const first = await renderEditor({ theme: LIGHT, storage })
    expect(shown()).toBe("light")
    first.store.dispose()
    store = null
    const second = await renderEditor({ theme: DARK, storage })
    expect(shown()).toBe("dark")
    // a choice here is this instance's: saved by its native only
    act(() => second.store.themeSource?.set({ ...DARK, mode: "light" }))
    expect(shown()).toBe("light")
    expect(second.bridge.theme).toEqual({ ...DARK, mode: "light" })
    expect(themesSent(second.bridge)).toEqual([{ ...DARK, mode: "light" }])
  })

  it("starts a new instance on the theme last chosen in any instance, and saves it as its own", async () => {
    const storage = sharedTheme(LIGHT)
    const { bridge } = await renderEditor({ theme: null, storage })
    expect(shown()).toBe("light")
    expect(bridge.theme).toEqual(LIGHT)
    // a later choice in another instance's editor leaves this one alone
    storage.setItem("midiseq.theme", JSON.stringify(DARK))
    act(() => {
      window.dispatchEvent(
        new StorageEvent("storage", { key: "midiseq.theme" }),
      )
    })
    expect(shown()).toBe("light")
  })

  it("falls back to the default theme when the saved one is gone from this build", async () => {
    await renderEditor({
      theme: { mode: "dark", dark: "a-studio-theme-since-removed" },
      storage: sharedTheme(LIGHT),
    })
    expect(shown()).toBe("dark")
  })

  it("changes the open editor's theme when a restore changes the instance's", async () => {
    const { bridge } = await renderEditor({ theme: DARK })
    expect(shown()).toBe("dark")
    act(() => bridge.restoreTheme(LIGHT))
    expect(shown()).toBe("light")
  })
})
