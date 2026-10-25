import { fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { AppShell } from "../components/App/AppShell"
import { voiceSettings } from "../test/voices"
import { PluginStore } from "./createPluginStore"
import { FakeNativeBridge } from "./fakeNativeBridge"
import { connect } from "./nativeBridge"
import { PLUGIN_UI } from "./pluginUI"

let store: PluginStore | null = null
let bridge: FakeNativeBridge | null = null
afterEach(() => {
  store?.dispose()
  bridge?.dispose()
  store = null
  bridge = null
})

const renderEditor = async () => {
  bridge = new FakeNativeBridge({
    deliver: (run) => run(),
    setInterval: () => null,
    clearInterval: () => {},
  })
  const handshake = await connect(bridge)
  if (!handshake.ok) throw new Error("no handshake")
  store = new PluginStore(handshake.connection, { storage: null })
  store.init()
  render(<AppShell rootStore={store} ui={PLUGIN_UI} />)
  return { store, bridge }
}

describe("the plugin editor", () => {
  it("has no voice instrument picker or synth mute", async () => {
    await renderEditor()
    const settings = voiceSettings(1)
    // the voice's musical settings are still there
    expect(settings.getByLabelText("Channel")).toBeInTheDocument()
    expect(settings.queryByLabelText("Instrument")).toBeNull()
    expect(
      screen.queryByRole("button", { name: "Mute the built-in synth" }),
    ).toBeNull()
  })

  it("names voices by MIDI channel, not by a GM instrument nothing plays", async () => {
    await renderEditor()
    // the first patch's first voice is a violin in the browser
    expect(screen.queryByText("Violin")).toBeNull()
    expect(
      screen.getByRole("button", { name: /^1 ch \d+, select voice$/ }),
    ).toBeInTheDocument()
  })

  it("doesn't warn that Web MIDI is missing or nothing is routed", async () => {
    await renderEditor()
    expect(screen.queryByText(/support Web MIDI/)).toBeNull()
    expect(screen.queryByText(/Nothing is routed|no output/i)).toBeNull()
  })

  it("has no audio export in the File menu", async () => {
    await renderEditor()
    fireEvent.click(screen.getByRole("button", { name: "File" }))
    expect(
      screen.getByRole("menuitem", { name: "Export MIDI…" }),
    ).toBeInTheDocument()
    expect(screen.queryByRole("menuitem", { name: "Render Audio…" })).toBeNull()
  })

  it("plays through native, not a browser player", async () => {
    const { store, bridge } = await renderEditor()
    fireEvent.click(screen.getByRole("button", { name: "Play" }))
    expect(bridge.sent).toContainEqual(
      expect.objectContaining({ type: "transport", command: "play" }),
    )
    // shown playing once native reported it
    expect(store.player.isPlaying).toBe(true)
  })
})
