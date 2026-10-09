import { createDefaultPatch } from "@midiseq/core"
import { fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import RootStore from "../../stores/RootStore"
import { ManualTicker } from "../../test/fakes"
import { App } from "../App/App"

const setup = () => {
  const rootStore = new RootStore({
    requestMIDIAccess: null,
    ticker: new ManualTicker(),
    storage: null,
  })
  rootStore.sequencerStore.patch = createDefaultPatch()
  render(<App rootStore={rootStore} />)
}

// a window the given width, as far as media queries go
const windowWidth = (width: number) =>
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: Number(/min-width: (\d+)px/.exec(query)?.[1] ?? 0) <= width,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))

afterEach(() => {
  vi.unstubAllGlobals()
})

const region = (name: string) => screen.queryByRole("region", { name })
const tab = (name: string) => screen.getByRole("tab", { name })

describe("the layout", () => {
  it("gives the sequencer and the grid a column each from 1320px, and the voices none", () => {
    windowWidth(1320)
    setup()
    expect(region("Sequencer")).toBeInTheDocument()
    expect(region("Grid")).toBeInTheDocument()
    // a voice's settings are in its card among the lanes
    expect(region("Voices")).toBeNull()
    expect(screen.queryByRole("tablist", { name: "Settings panes" })).toBeNull()
    const sequencer = region("Sequencer") as HTMLElement
    expect(
      sequencer.compareDocumentPosition(region("Grid") as HTMLElement) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  // before any test here picks a tab, so the grid's is the one open
  it("puts everything in one column below 1320px, the grid's tab first", () => {
    windowWidth(1319)
    setup()
    const panes = within(
      screen.getByRole("tablist", { name: "Settings panes" }),
    )
    expect(panes.getAllByRole("tab").map((each) => each.textContent)).toEqual([
      "Grid",
      "Sequencer",
    ])
    expect(region("Grid")).toBeInTheDocument()
    expect(region("Sequencer")).toBeNull()

    fireEvent.click(tab("Sequencer"))
    expect(region("Sequencer")).toBeInTheDocument()
    expect(region("Grid")).toBeNull()
    // the tab names the pane, so it has no heading of its own
    expect(
      within(region("Sequencer") as HTMLElement).queryByRole("heading"),
    ).toBeNull()

    fireEvent.click(tab("Grid"))
    expect(region("Grid")).toBeInTheDocument()
    expect(tab("Grid")).toHaveAttribute("aria-selected", "true")
  })

  it("keeps a step's jump in the step editor", () => {
    setup()
    const grid = within(region("Grid") as HTMLElement)
    fireEvent.click(grid.getByRole("button", { name: "Jump rule" }))
    expect(grid.getByLabelText("Rule")).toBeInTheDocument()
    expect(
      within(region("Sequencer") as HTMLElement).queryByLabelText("Rule"),
    ).toBeNull()
  })
})
