/**
 * Starts the plugin editor in `container`: finds the bridge transport,
 * shakes hands with native, and renders the editor from native's state, or
 * BridgeMissing when there is no bridge, it speaks another protocol, or it
 * never answers `hello`. Never falls back to browser playback.
 *
 * Split from main.tsx so tests can drive the whole start, missing-bridge
 * screen included. The dev-only fake bridge is installed by main.tsx,
 * behind import.meta.env.DEV, so production builds never contain it.
 */
import { createRoot, Root } from "react-dom/client"
import { AppShell } from "../components/App/AppShell"
import { BridgeMissing } from "./BridgeMissing"
import { PluginStore, PluginStoreOptions } from "./createPluginStore"
import { connect, findNativeBridge } from "./nativeBridge"
import { pluginUI } from "./pluginUI"
import { installWebViewBridge } from "./webviewBridge"

export interface StartEditorOptions {
  /** waits this long for native's `ready` */
  handshakeMs?: number
  store?: PluginStoreOptions
}

export interface StartedEditor {
  root: Root
  store: PluginStore | null
}

export const startEditor = async (
  target: Window,
  container: Element,
  options: StartEditorOptions = {},
): Promise<StartedEditor> => {
  installWebViewBridge(target)
  const root = createRoot(container)
  const found = findNativeBridge(target)
  if (!found.ok) {
    root.render(<BridgeMissing lookup={found} />)
    return { root, store: null }
  }
  const handshake = await connect(found.bridge, options.handshakeMs)
  if (!handshake.ok) {
    root.render(<BridgeMissing lookup={handshake} />)
    return { root, store: null }
  }
  const store = new PluginStore(handshake.connection, options.store)
  store.init()
  root.render(
    <AppShell rootStore={store} ui={pluginUI(handshake.connection)} />,
  )
  return { root, store }
}
