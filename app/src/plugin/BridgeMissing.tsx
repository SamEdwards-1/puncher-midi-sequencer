import { FC } from "react"
import { BRIDGE_PROTOCOL } from "./nativeBridge"

/**
 * Shown instead of the editor when the plugin's native bridge is missing or
 * speaks another protocol: the editor can't play or save without it, and
 * must not fall back to browser playback. Rendered before any store or
 * localization exists, so its text is English and its colours the theme's
 * defaults from styles.css.
 */
export const BridgeMissing: FC<{
  lookup: { reason: "missing" | "protocol" | "silent"; found?: number }
}> = ({ lookup }) => (
  <main
    role="alert"
    data-bridge-missing
    className="flex h-dvh flex-col items-center justify-center gap-2 bg-background p-6 text-center text-fg"
  >
    <h1 className="m-0 text-title">Puncher can't reach its plugin</h1>
    <p className="m-0 max-w-md text-body text-fg-secondary">
      {lookup.reason === "protocol"
        ? `The editor speaks bridge protocol ${BRIDGE_PROTOCOL}, but the plugin speaks ${lookup.found}. Reinstall Puncher so the two match.`
        : lookup.reason === "silent"
          ? "The plugin didn't answer the editor, so it can't play, record or save. Close and reopen the plugin window; if this keeps happening, reinstall Puncher."
          : "The editor opened without the plugin's native bridge, so it can't play, record or save. Close and reopen the plugin window; if this keeps happening, reinstall Puncher."}
    </p>
  </main>
)
