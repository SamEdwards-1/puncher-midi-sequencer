/**
 * The VST3 plugin editor's entry (app/plugin.html, built by `pnpm --dir app
 * build:plugin` into app/dist-plugin/). Composes the shared editor over the
 * native bridge with no audio UI.
 *
 * A missing or mismatched production bridge shows BridgeMissing — never a
 * fallback to browser playback. Dev builds (`pnpm --dir app dev:plugin`)
 * install the fake bridge first unless the page is opened with
 * `?bridge=none`, which shows the error screen; production builds drop that
 * branch, and the fake with it (import.meta.env.DEV is false there).
 */
import { configure } from "mobx"
import { createRoot } from "react-dom/client"
import { AppShell } from "../components/App/AppShell"
import "../styles.css"
import { uiFontReady } from "../uiFontReady"
import { BridgeMissing } from "./BridgeMissing"
import { PluginStore } from "./createPluginStore"
import { BRIDGE_GLOBAL, findNativeBridge } from "./nativeBridge"
import { PLUGIN_UI } from "./pluginUI"

configure({
  enforceActions: "never",
})

const container = document.querySelector("#root")
if (container === null) {
  throw new Error("#root element not found")
}

const start = async () => {
  if (
    import.meta.env.DEV &&
    new URLSearchParams(location.search).get("bridge") !== "none" &&
    !(BRIDGE_GLOBAL in window)
  ) {
    const { FakeNativeBridge } = await import("./fakeNativeBridge")
    ;(window as unknown as Record<string, unknown>)[BRIDGE_GLOBAL] =
      new FakeNativeBridge()
  }
  const found = findNativeBridge(window)
  await uiFontReady()
  const root = createRoot(container)
  if (!found.ok) {
    root.render(<BridgeMissing lookup={found} />)
    return
  }
  const rootStore = new PluginStore(found.bridge)
  rootStore.init()
  // a handle for poking at the editor from the console while developing
  if (import.meta.env.DEV) {
    ;(window as unknown as { midiseq: PluginStore }).midiseq = rootStore
  }
  root.render(<AppShell rootStore={rootStore} ui={PLUGIN_UI} />)
}

void start()
