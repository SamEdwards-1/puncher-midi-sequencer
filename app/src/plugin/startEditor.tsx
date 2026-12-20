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
import { FC } from "react"
import { createRoot, Root } from "react-dom/client"
import { AppShell } from "../components/App/AppShell"
import { RootView } from "../components/RootView/RootView"
import { useMobxGetter } from "../hooks/useMobxSelector"
import type { PlatformUI } from "../platform/PlatformUI"
import { BridgeMissing } from "./BridgeMissing"
import { PluginStore, PluginStoreOptions } from "./createPluginStore"
import { HostParamMenu } from "./HostParamMenu"
import { connect, findNativeBridge } from "./nativeBridge"
import { pluginUI } from "./pluginUI"
import { VoiceOutputPanel } from "./VoiceOutputPanel"
import { installWebViewBridge } from "./webviewBridge"

/** The sequencer for a main, the voice-output panel for a voice output
 *  (#464): it switches as native's `outputs` say. */
export const PluginEditor: FC<{ store: PluginStore; ui: PlatformUI }> = ({
  store,
  ui,
}) => {
  const isVoiceOutput = useMobxGetter(store.voiceOutputs, "isVoiceOutput")
  return (
    <AppShell
      rootStore={store}
      ui={ui}
      view={
        isVoiceOutput ? (
          <VoiceOutputPanel store={store.voiceOutputs} />
        ) : (
          <>
            <RootView />
            {/* #570: "Bind to CC" on the host-parameter controls */}
            <HostParamMenu store={store.ccBindings} />
          </>
        )
      }
    />
  )
}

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
  return { root, store }
}
