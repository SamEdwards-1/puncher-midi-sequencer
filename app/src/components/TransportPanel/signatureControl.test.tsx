import { fireEvent, render, screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { StoreContext } from "../../hooks/useStores"
import RootStore from "../../stores/RootStore"
import { ManualTicker } from "../../test/fakes"
import { App } from "../App/App"
import { SignatureControl } from "./SignatureControl"

const createStore = () =>
  new RootStore({ requestMIDIAccess: null, ticker: new ManualTicker() })

describe("the time signature control (#457)", () => {
  it("adds a change of signature to the song, edits its beats, and removes it again", () => {
    const root = createStore()
    render(<App rootStore={root} />)

    fireEvent.click(
      screen.getByRole("button", { name: /^Time signature: 4\/4/ }),
    )
    const dialog = screen.getByRole("dialog", { name: "Time signature" })
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Add a change" }),
    )
    expect(root.sequencerStore.patch.signatures).toEqual([
      { bar: 5, numerator: 3, denominator: 4 },
    ])

    fireEvent.change(
      within(dialog).getByRole("combobox", {
        name: "Beat note value from bar 5",
      }),
      { target: { value: "8" } },
    )
    expect(root.sequencerStore.patch.signatures).toEqual([
      { bar: 5, numerator: 3, denominator: 8 },
    ])

    fireEvent.click(
      within(dialog).getByRole("button", {
        name: "Remove the change at bar 5",
      }),
    )
    // back to all 4/4: no list at all, as before
    expect("signatures" in root.sequencerStore.patch).toBe(false)
    root.dispose()
  })

  it("shows the host's signature read only inside a host, not the patch's", () => {
    const root = createStore()
    root.sequencerStore.patch = {
      ...root.sequencerStore.patch,
      signatures: [{ bar: 1, numerator: 5, denominator: 4 }],
    }
    render(
      <StoreContext.Provider value={root}>
        <SignatureControl host={{ numerator: 7, denominator: 8 }} />
      </StoreContext.Provider>,
    )
    expect(screen.getByTestId("time-signature")).toHaveTextContent("7/8")
    expect(screen.queryByRole("button")).toBeNull()
    root.dispose()
  })
})
