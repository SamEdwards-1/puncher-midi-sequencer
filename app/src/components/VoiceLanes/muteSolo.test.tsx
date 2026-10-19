import { createDefaultPatch } from "@midiseq/core"
import { fireEvent, render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"
import RootStore from "../../stores/RootStore"
import { ManualTicker } from "../../test/fakes"
import { openVoice } from "../../test/voices"
import { App } from "../App/App"

let rootStore: RootStore
const enabled = () =>
  rootStore.sequencerStore.patch.voices.map((voice) => voice.enabled)
const button = (name: "Enable" | "Solo", voice: number) =>
  screen.getByRole(name === "Enable" ? "switch" : "button", {
    name: `${name} Voice ${voice}`,
  })
const pressed = (name: "Enable" | "Solo") =>
  [1, 2, 3, 4].map((voice) => {
    if (name === "Enable") openVoice(voice)
    return (
      button(name, voice).getAttribute(
        name === "Enable" ? "aria-checked" : "aria-pressed",
      ) === "true"
    )
  })
const click = (name: "Enable" | "Solo", voice: number) => {
  if (name === "Enable") openVoice(voice)
  fireEvent.click(button(name, voice))
}
const enableGear = (voice: number) =>
  screen.queryByRole("button", {
    name: `Modulation settings: Voice ${voice} · Enable`,
  })

beforeEach(() => {
  rootStore = new RootStore({
    requestMIDIAccess: null,
    ticker: new ManualTicker(),
    storage: null,
  })
  const patch = createDefaultPatch()
  patch.voices[1].enabled = true
  patch.voices[2].enabled = true
  rootStore.sequencerStore.patch = patch
  render(<App rootStore={rootStore} />)
})

describe("independent Enable and Solo", () => {
  it("keeps temporary Mute separate from the Enable switch in the pattern tools", () => {
    openVoice(1)
    const patch = rootStore.sequencerStore.patch
    const enable = screen.getByRole("switch", { name: "Enable Voice 1" })
    const mute = screen.getByRole("button", { name: "Mute Voice 1" })
    expect(enable).toBeChecked()
    fireEvent.click(mute)
    expect(mute).toHaveAttribute("aria-pressed", "true")
    expect(enable).toBeChecked()
    expect(rootStore.sequencerStore.patch).toBe(patch)
    expect(enableGear(1)).toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: /Modulation settings:.*Mute/ }),
    ).toBeNull()
    const group = screen
      .getByRole("button", { name: "Presets" })
      .closest('[data-fold-group="pattern"]')
    expect(group).not.toBeNull()
    expect(enable.closest("[data-voice-options]")).not.toBeNull()
  })
  it("does not rewrite saved Enable settings when Solo is toggled or moved", () => {
    const patch = rootStore.sequencerStore.patch
    click("Solo", 2)
    expect(rootStore.sequencerStore.patch).toBe(patch)
    expect(pressed("Solo")).toEqual([false, true, false, false])
    click("Solo", 4)
    expect(rootStore.sequencerStore.patch).toBe(patch)
    expect(pressed("Solo")).toEqual([false, false, false, true])
    click("Solo", 4)
    expect(rootStore.sequencerStore.patch).toBe(patch)
    expect(pressed("Solo")).toEqual([false, false, false, false])
  })

  it("keeps Enable edits made during Solo when Solo is released", () => {
    click("Solo", 2)
    click("Enable", 3)
    click("Enable", 4)
    expect(enabled()).toEqual([true, true, false, true])
    expect(pressed("Solo")).toEqual([false, true, false, false])
    click("Solo", 2)
    expect(enabled()).toEqual([true, true, false, true])
    expect(pressed("Enable")).toEqual(enabled())
  })

  it("does not infer Solo from only one enabled voice", () => {
    click("Enable", 2)
    click("Enable", 3)
    expect(enabled()).toEqual([true, false, false, false])
    expect(pressed("Solo")).toEqual([false, false, false, false])
  })

  it("attaches automation to Enable and never to Solo", () => {
    expect(enableGear(1)).toBeNull()
    openVoice(1)
    expect(enableGear(1)).toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: /Modulation settings:.*Solo/ }),
    ).toBeNull()
    click("Enable", 1)
    expect(enabled()).toEqual([false, true, true, false])
    expect(pressed("Enable")[0]).toBe(false)
    click("Solo", 1)
    expect(enabled()[0]).toBe(false)
  })
})
