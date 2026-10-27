/**
 * The VST3 plugin editor's entry (app/plugin.html, built by `pnpm --dir app
 * build:plugin` into app/dist-plugin/, which `pnpm vst3:build` copies into
 * the bundle's Contents/Resources/web/ as index.html). Composes the shared
 * editor over the native bridge with no audio UI; startEditor.tsx owns the
 * handshake and the missing-bridge screen.
 */
import { configure } from "mobx"
import "../styles.css"
import { uiFontReady } from "../uiFontReady"
import type { PluginStore } from "./createPluginStore"
import { BRIDGE_GLOBAL } from "./nativeBridge"
import { startEditor } from "./startEditor"

configure({
  enforceActions: "never",
})

const container = document.querySelector("#root")
if (container === null) {
  throw new Error("#root element not found")
}

const start = async () => {
  // Dev builds (`pnpm --dir app dev:plugin`) run against the fake bridge
  // unless opened with `?bridge=none`, which shows the error screen;
  // `?bridge=vst3` advertises what the VST3 shell does (no transport
  // commands: the host's transport, #451). The inline DEV check lets
  // production builds drop the fake entirely.
  const mode = new URLSearchParams(location.search).get("bridge")
  if (import.meta.env.DEV && mode !== "none" && !(BRIDGE_GLOBAL in window)) {
    const { FAKE_CAPABILITIES, FakeNativeBridge } = await import(
      "./fakeNativeBridge"
    )
    ;(window as unknown as Record<string, unknown>)[BRIDGE_GLOBAL] =
      new FakeNativeBridge({
        capabilities:
          mode === "vst3"
            ? FAKE_CAPABILITIES.filter((each) => each !== "transportCommands")
            : FAKE_CAPABILITIES,
      })
  }
  await uiFontReady()
  const { store } = await startEditor(window, container)
  // a handle for poking at the editor from the console while developing
  if (import.meta.env.DEV && store !== null) {
    ;(window as unknown as { midiseq: PluginStore }).midiseq = store
  }
}

void start()
