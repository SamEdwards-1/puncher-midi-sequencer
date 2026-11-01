/**
 * The native bridge's transport inside the plugin's WebView2 (iPlug2's
 * WebView editor, pinned in scripts/vst3/pins.json), behind the typed
 * NativeBridge interface.
 *
 * Wire format (plugin/PuncherDev.cpp OnMessageFromWebView and SendToEditor
 * own the other end):
 * - editor → native: `chrome.webview.postMessage({ msg: "PNCH", body })`,
 *   where body is an EditorWire. iPlug2's own messages use the same
 *   channel with other `msg` values (its injected key forwarding sends
 *   "SKPFUI"); native routes "PNCH" to the bridge alone, so patch messages
 *   never mix with host parameter gestures (iPlug2's SPVFUI/BPCFUI/EPCFUI).
 * - native → editor: native evaluates
 *   `window.__PUNCHER_NATIVE_RECEIVE__(<message JSON>)`, ASCII-only (every
 *   non-ASCII character \u-escaped), so no encoding step can mangle a
 *   Unicode name.
 * Both run on the webview's UI thread natively; never the audio thread.
 */
import { BRIDGE_GLOBAL, BRIDGE_PROTOCOL, NativeBridge } from "./nativeBridge"

/** The function native calls with each message. */
export const NATIVE_RECEIVE_GLOBAL = "__PUNCHER_NATIVE_RECEIVE__"
/** The `msg` that routes a posted message to the bridge natively. */
export const BRIDGE_MESSAGE_TAG = "PNCH"

interface WebViewHost {
  chrome?: { webview?: { postMessage?: (message: unknown) => void } }
  [key: string]: unknown
}

/**
 * Installs the WebView2 transport on `target` as the bridge global, when the
 * page runs inside the plugin's webview (`chrome.webview` present) and no
 * bridge is installed yet. Returns whether it installed one. In a plain
 * browser it does nothing, and the editor then shows BridgeMissing.
 */
export const installWebViewBridge = (target: object): boolean => {
  const host = target as WebViewHost
  const post = host.chrome?.webview?.postMessage
  if (typeof post !== "function" || BRIDGE_GLOBAL in host) return false
  const listeners = new Set<(message: unknown) => void>()
  host[NATIVE_RECEIVE_GLOBAL] = (message: unknown) => {
    for (const listener of [...listeners]) listener(message)
  }
  const bridge: NativeBridge = {
    protocol: BRIDGE_PROTOCOL,
    send: (body) =>
      post.call(host.chrome?.webview, { msg: BRIDGE_MESSAGE_TAG, body }),
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
  host[BRIDGE_GLOBAL] = bridge
  return true
}
