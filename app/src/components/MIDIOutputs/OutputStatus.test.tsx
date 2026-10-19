import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import RootStore from "../../stores/RootStore"
import { opened } from "../../test/dialogs"
import { ManualTicker, noOutputsChosen } from "../../test/fakes"
import { App } from "../App/App"

// a browser with Web MIDI, still deciding whether to hand it over
const createStore = ({ midi = true } = {}) =>
  new RootStore({
    requestMIDIAccess: midi ? () => new Promise<MIDIAccess>(() => {}) : null,
    ticker: new ManualTicker(),
    storage: noOutputsChosen(),
  })

// The toast's live regions stay mounted while it's closed, empty, so the
// toast is whichever of them has something to say.
const status = () =>
  [...screen.queryAllByRole("status"), ...screen.queryAllByRole("alert")].find(
    (region) => region.textContent !== "",
  ) ?? null

afterEach(() => {
  vi.restoreAllMocks()
})

describe("OutputStatus", () => {
  it("shows an animated SoundFont loader on initial load and removes it when ready", () => {
    const rootStore = createStore()
    rootStore.synthStore.state = "loading"
    rootStore.midiDeviceStore.toggleOutput("loopMIDI Port", true)
    render(<App rootStore={rootStore} />)
    expect(status()).toHaveTextContent(/Loading SoundFont/)
    expect(document.querySelector("[data-toast-loading]")).toHaveAttribute(
      "aria-hidden",
      "true",
    )
    act(() => {
      rootStore.synthStore.state = "ready"
    })
    expect(status()).toBeNull()
    expect(document.querySelector("[data-toast-loading]")).toBeNull()
  })
  it("says why nothing can be heard until an output is chosen", () => {
    const rootStore = createStore()
    render(<App rootStore={rootStore} />)

    expect(status()).toHaveTextContent(/Pick an output in MIDI settings/)

    act(() => {
      rootStore.midiDeviceStore.toggleOutput("loopMIDI Port", true)
    })
    expect(status()).toBeNull()
  })

  it("counts a single voice as an output of its own", () => {
    const rootStore = createStore()
    render(<App rootStore={rootStore} />)

    act(() => {
      rootStore.midiDeviceStore.setVoiceOutput(2, "loopMIDI Port")
    })
    expect(status()).toBeNull()
  })

  it("shows the built-in sound starting, then what went wrong", () => {
    const rootStore = createStore()
    render(<App rootStore={rootStore} />)

    act(() => {
      rootStore.synthStore.state = "loading"
    })
    expect(status()).toHaveTextContent(/Loading SoundFont/)

    act(() => {
      rootStore.synthStore.state = "error"
      rootStore.synthStore.error = "Couldn't fetch the SoundFont (503)"
    })
    expect(status()).toHaveTextContent(/SoundFont \(503\)/)
  })

  it("says why recording hears nothing until an input is ticked", () => {
    const rootStore = createStore()
    render(<App rootStore={rootStore} />)
    const text = () => status()?.textContent ?? ""

    // nothing about inputs until recording is armed
    expect(text()).not.toMatch(/record from/)

    fireEvent.click(screen.getByRole("button", { name: "Record" }))
    expect(text()).toMatch(/Tick a MIDI input in Settings/)

    act(() => {
      rootStore.midiDeviceStore.toggleInput("Keystation", true)
    })
    expect(text()).not.toMatch(/record from/)
  })

  it("stays dismissed until something else is wrong", () => {
    const rootStore = createStore()
    render(<App rootStore={rootStore} />)

    act(() => {
      rootStore.synthStore.state = "loading"
    })
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }))
    expect(status()).toBeNull()

    act(() => {
      rootStore.synthStore.state = "error"
      rootStore.synthStore.error = "Couldn't fetch the SoundFont (503)"
    })
    expect(status()).toHaveTextContent(/SoundFont \(503\)/)
  })

  it("opens the MIDI settings from the nothing-routed warning", async () => {
    // the routing the tests above chose is saved
    localStorage.clear()
    const rootStore = createStore()
    render(<App rootStore={rootStore} />)

    fireEvent.click(screen.getByRole("button", { name: "Open settings" }))
    expect(await opened("Settings")).toBeVisible()
    expect(rootStore.settingsTab.tab).toBe("midi")
  })

  it("says when the browser has no Web MIDI, until dismissed", () => {
    const rootStore = createStore({ midi: false })
    render(<App rootStore={rootStore} />)

    expect(status()).toHaveTextContent(/doesn't support Web MIDI/)
    expect(
      screen.getByRole("link", { name: "Supported browsers" }),
    ).toHaveAttribute("href", expect.stringContaining("#browser-support"))

    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }))
    expect(status()).not.toHaveTextContent(/Web MIDI/)

    // the browser is no different for pressing play
    fireEvent.click(screen.getByRole("button", { name: "Play" }))
    expect(status()).not.toHaveTextContent(/Web MIDI/)
  })

  it("comes back when play is pressed with still nothing routed", () => {
    localStorage.clear()
    const rootStore = createStore()
    render(<App rootStore={rootStore} />)

    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }))
    expect(status()).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "Play" }))
    expect(status()).toHaveTextContent(/Nothing is routed/)
  })

  it("announces its first error from an alert region already in place", () => {
    const rootStore = createStore()
    render(<App rootStore={rootStore} />)
    act(() => {
      rootStore.midiDeviceStore.toggleOutput("loopMIDI Port", true)
    })
    // mounted, and empty, before there is anything wrong
    const alert = screen.getByRole("alert")
    expect(alert.textContent).toBe("")

    act(() => {
      rootStore.synthStore.state = "error"
      rootStore.synthStore.error = "Couldn't fetch the SoundFont (503)"
    })
    expect(alert).toHaveTextContent(/SoundFont \(503\)/)
  })

  it("is dismissed with Escape", () => {
    localStorage.clear()
    render(<App rootStore={createStore()} />)
    expect(status()).toHaveTextContent(/Nothing is routed/)

    fireEvent.keyDown(document.body, { key: "Escape" })
    expect(status()).toBeNull()
  })

  it("leaves Escape to the open voice before it takes one itself", () => {
    localStorage.clear()
    render(<App rootStore={createStore()} />)
    const lanes = within(screen.getByRole("region", { name: "Patterns" }))
    const lane = () => lanes.getByRole("group", { name: "Voice 1 pattern" })
    fireEvent.contextMenu(lanes.getByRole("button", { name: "Voice 1 Dot 1" }))
    expect(lane()).toHaveAttribute("data-open", "true")

    // the innermost thing first: the voice closes, the toast stays
    fireEvent.keyDown(window, { key: "Escape" })
    expect(lane()).toHaveAttribute("data-open", "false")
    expect(status()).toHaveTextContent(/Nothing is routed/)

    // with nothing else to close, the next one is the toast's
    fireEvent.keyDown(window, { key: "Escape" })
    expect(status()).toBeNull()
  })

  it("moves to the top rather than cover the focused control", () => {
    localStorage.clear()
    render(<App rootStore={createStore()} />)
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(300)
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(40)
    const toast = document.querySelector<HTMLElement>("[data-tone]")
    expect(toast).toHaveAttribute("data-side", "bottom")

    // a control in the bottom-left corner, where the toast sits
    const play = screen.getByRole("button", { name: "Play" })
    vi.spyOn(play, "getBoundingClientRect").mockReturnValue(
      new DOMRect(10, window.innerHeight - 30, 80, 24),
    )
    act(() => play.focus())
    expect(toast).toHaveAttribute("data-side", "top")
  })
})
