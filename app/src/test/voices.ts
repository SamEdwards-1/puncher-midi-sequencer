import { fireEvent, screen, within } from "@testing-library/react"
import { voiceHead } from "./names"

// A voice's name at the head of its lane, which selects it and opens it, or
// closes it again.
const laneName = (voice: number) =>
  screen.getByRole("button", { name: voiceHead(voice) })

// Opens a voice's card in the lanes, as a click on its name does, unless it
// is open already.
export const openVoice = (voice: number) => {
  if (laneName(voice).getAttribute("aria-expanded") !== "true") {
    fireEvent.click(laneName(voice))
  }
}

// Selects a voice, as opening it does, and closes it again, so nothing is
// open.
export const selectVoice = (voice: number) => {
  openVoice(voice)
  fireEvent.click(laneName(voice))
}

// A voice's settings, in the strip at its open card's top, opening it first.
export const voiceSettings = (voice: number) => {
  openVoice(voice)
  return within(screen.getByRole("group", { name: `Voice ${voice} settings` }))
}

export type VoiceSettings = ReturnType<typeof voiceSettings>
