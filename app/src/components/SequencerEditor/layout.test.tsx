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
// the sequencer's settings, in a row over the grid
const row = () => screen.queryByRole("group", { name: "Sequencer" })

describe("the layout", () => {
  it.each([
    768, 1319, 1320, 1920,
  ])("is one column at %ipx: the grid, the sequencer's settings over it, and no tabs", (width) => {
    windowWidth(width)
    setup()
    const grid = region("Grid") as HTMLElement
    expect(grid).toBeInTheDocument()
    expect(within(grid).getByRole("group", { name: "Sequencer" })).toBe(row())
    // a voice's settings are in its card among the lanes
    expect(region("Voices")).toBeNull()
    expect(region("Sequencer")).toBeNull()
    expect(screen.queryByRole("tablist", { name: "Settings panes" })).toBeNull()
    // the transport's buttons are named where there's the room
    expect(
      screen.queryByRole("button", { name: "Play" })?.textContent ?? "",
    ).toBe(width >= 1320 ? "Play" : "")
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
