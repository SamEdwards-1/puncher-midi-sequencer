/**
 * A patch as the native engine takes it: the MSQB `commands` message with
 * one `runtimePatch` record of enginePatch(patch), base64, exactly as the
 * #423 fixture (packages/core/src/wasm/nativeFixture.test.ts) builds it.
 *
 * Why the editor sends it beside the PatchJSON: the native control side
 * validates it with the engine's own validators (midiseq_patch_prepare, the
 * same as the browser's WASM receiver) and plays it, while the PatchJSON is
 * the canonical document it keeps for the editor and the browser app. The
 * Rust engine has no Preset/Euclid derivation (enginePatch), so native can't
 * derive one from the other (#438's open items; #429 decides restore).
 */
import { encodeBinaryMessage, enginePatch, PatchJSON } from "@midiseq/core"

export const enginePatchMessage = (patch: PatchJSON): string => {
  const bytes = new Uint8Array(
    encodeBinaryMessage(
      {
        kind: "commands",
        sequence: 1,
        revision: 0,
        run: 0,
        job: null,
        engine: null,
        records: [{ kind: "runtimePatch", patch: enginePatch(patch) }],
      },
      { receiver: "wasm" },
    ),
  )
  return toBase64(bytes)
}

/** Standard base64 with padding, as native's DecodeBase64 requires. */
export function toBase64(bytes: Uint8Array): string {
  // btoa takes a binary string; built in slices so a large patch doesn't
  // overflow the argument limit of String.fromCharCode
  let binary = ""
  for (let at = 0; at < bytes.length; at += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000))
  return btoa(binary)
}
