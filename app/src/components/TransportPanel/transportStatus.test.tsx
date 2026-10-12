import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import RootStore from "../../stores/RootStore"
import { ManualTicker } from "../../test/fakes"
import { App } from "../App/App"

const createStore = () =>
  new RootStore({ requestMIDIAccess: null, ticker: new ManualTicker() })

// the app's one polite region for the transport, there from the start
const spoken = () =>
  document.querySelector("[aria-live='polite'][data-transport-status]")
const press = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }))

describe("the transport's live region", () => {
  it("is mounted, silent, before anything is pressed", () => {
    render(<App rootStore={createStore()} />)
    expect(spoken()?.textContent).toBe("")
  })

  it("says play, pause and stop that only change a button's name", () => {
    render(<App rootStore={createStore()} />)

    press("Play")
    expect(spoken()).toHaveTextContent("Playing")
    press("Pause")
    expect(spoken()).toHaveTextContent("Paused")
    press("Stop")
    expect(spoken()).toHaveTextContent("Stopped")
  })

  it("says recording is armed and on which step, and when it's off", () => {
    render(<App rootStore={createStore()} />)

    press("Record")
    expect(spoken()).toHaveTextContent("Recording armed on step 1")
    press("Record")
    expect(spoken()).toHaveTextContent("Recording off")
  })
})
