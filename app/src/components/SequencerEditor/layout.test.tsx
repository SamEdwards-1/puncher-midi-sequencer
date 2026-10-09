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
// the sequencer's settings, in a row over the grid
const row = () => screen.queryByRole("group", { name: "Sequencer" })

describe("the layout", () => {
  it("gives the grid and the voices a column each from 1320px, the sequencer's settings over the grid", () => {
    windowWidth(1320)
    setup()
    const grid = region("Grid") as HTMLElement
    expect(grid).toBeInTheDocument()
    expect(region("Voices")).toBeInTheDocument()
    expect(region("Sequencer")).toBeNull()
    expect(within(grid).getByRole("group", { name: "Sequencer" })).toBe(row())
    expect(
      grid.compareDocumentPosition(region("Voices") as HTMLElement) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(screen.queryByRole("tablist", { name: "Settings panes" })).toBeNull()
  })

  // before any test here picks a tab, so the grid's is the one open
  it("puts the grid and the voices in one column below 1320px, the grid's tab first", () => {
    windowWidth(1319)
    setup()
    const panes = within(
      screen.getByRole("tablist", { name: "Settings panes" }),
    )
    expect(panes.getAllByRole("tab").map((each) => each.textContent)).toEqual([
      "Grid",
      "Voices",
    ])
    expect(region("Grid")).toBeInTheDocument()
    expect(row()).toBeInTheDocument()
    expect(region("Voices")).toBeNull()

    fireEvent.click(tab("Voices"))
    expect(region("Voices")).toBeInTheDocument()
    expect(region("Grid")).toBeNull()
    expect(row()).toBeNull()
  })

  it("pins the patch's name and Audition step in the grid's pane, with no title bar", () => {
    setup()
    const chips = [...document.querySelectorAll("[data-grid-chip]")]
    expect(chips).toHaveLength(2)
    const name = within(chips[0] as HTMLElement).getByRole("button", {
      name: /^Patch name/,
    })
    expect(name.closest("h2")).toBeNull()
    expect(
      within(chips[1] as HTMLElement).getByRole("switch", {
        name: "Audition step",
      }),
    ).toBeInTheDocument()
  })

  it("keeps a step's jump in the step editor", () => {
    setup()
    const grid = within(region("Grid") as HTMLElement)
    fireEvent.click(grid.getByRole("button", { name: "Jump rule" }))
    expect(grid.getByLabelText("Rule")).toBeInTheDocument()
    expect(within(row() as HTMLElement).queryByLabelText("Rule")).toBeNull()
  })
})
