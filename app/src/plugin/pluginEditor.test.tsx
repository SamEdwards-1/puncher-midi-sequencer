import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { AppShell } from "../components/App/AppShell"
import { opened } from "../test/dialogs"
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

  // #431's absence check, at the surface a user reads: every menu the top bar
  // opens and every Settings tab, as text, labels and tooltips. The bundle
  // still carries the shared i18n catalogs' synth strings (never rendered);
  // scripts/vst3/absence.mjs checks the files and the DLL.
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

  // #451: native rejects transport commands (a VST3 plug-in can't start the
  // host), so a Play button there did nothing
  it("doesn't offer a Play button that can't start the host", async () => {
    const { store } = await renderEditor()
    expect(
      screen.queryByRole("button", { name: /^(Play|Pause|Stop)$/ }),
    ).toBeNull()
    const indicator = screen.getByRole("status", {
      name: /press Play in your DAW/,
    })
    expect(indicator).toHaveTextContent("Host stopped")
    // the fake's own transport stands in for the host starting
    store.player.play(0)
    expect(store.player.isPlaying).toBe(true)
    await waitFor(() => expect(indicator).toHaveTextContent("Host playing"))
  })
})
