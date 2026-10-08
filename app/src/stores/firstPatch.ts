import { PatchJSON, parseFile } from "@midiseq/core"
import file from "../assets/patches/bitter-flare.midiseq.json"

/**
 * The patch the app opens with the first time, before anything has been
 * saved or kept: Bitter Flare, read as any file is, so it is brought up to
 * date as the format moves on.
 */
export const firstPatch = (): PatchJSON => {
  const result = parseFile(JSON.stringify(file))
  if (!result.ok) {
    throw new Error(`The first patch can't be read: ${result.error}`)
  }
  return result.patch
}
