import { createDefaultPatch, setStepNotes } from "@midiseq/core"
import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { Provider } from "jotai"
import { expect, it } from "vitest"
import RootStore from "../../../../stores/RootStore"
import { ManualTicker } from "../../../../test/fakes"
import { App } from "../../../App/App"

it("recalculates Harmony on direct drafts, cancels previews and follows effective scale changes", () => {
  const root = new RootStore({
    requestMIDIAccess: null,
    ticker: new ManualTicker(),
    storage: null,
  })
  let patch = {
    ...createDefaultPatch(),
    size: 3,
    scale: {
      tonic: 0,
      name: "major",
      steps: [0, 2, 4, 5, 7, 9, 11],
      fit: "ignore" as const,
    },
  }
  patch = setStepNotes(patch, 0, [43, 50, 53, 59]) as typeof patch
  root.sequencerStore.patch = setStepNotes(patch, 1, [53, 57, 60, 64])
  render(
    <Provider>
      <App rootStore={root} />
    </Provider>,
  )
  fireEvent.click(
    document.querySelector('[data-step-index="0"]') as HTMLButtonElement,
  )
  fireEvent.click(
    within(screen.getByRole("tablist", { name: "Step view" })).getByRole(
      "tab",
      { name: "Harmony" },
    ),
  )
  const grid = within(screen.getByRole("region", { name: "Grid" }))
  fireEvent.click(grid.getByRole("button", { name: "Gravity" }))
  expect(screen.getByText("Total: 3/3")).toBeInTheDocument()
  fireEvent.keyDown(
    document.querySelector('[data-roll-pitch="43"]') as HTMLButtonElement,
    { key: "PageUp" },
  )
  expect(screen.getByText("Total: 2/3")).toBeInTheDocument()
  expect(root.sequencerStore.patch.steps[0].notes).toEqual([43, 50, 53, 59])
  fireEvent.click(grid.getByRole("button", { name: "Cancel" }))
  expect(screen.getByText("Total: 3/3")).toBeInTheDocument()
  act(() => {
    root.sequencerStore.patch = {
      ...root.sequencerStore.patch,
      scale: { ...patch.scale, steps: [0, 2, 3, 5, 7, 8, 10] },
    }
  })
  expect(
    screen.getByText("This model requires a major scale."),
  ).toBeInTheDocument()
  fireEvent.click(grid.getByRole("button", { name: "Chromaticism" }))
  expect(
    screen.getByText("1/4 distinct pitch classes outside the scale · 25%"),
  ).toBeInTheDocument()
  root.dispose()
})
