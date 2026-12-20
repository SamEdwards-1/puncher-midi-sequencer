import { createDefaultPatch, setStepNotes } from "@midiseq/core"
import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { Provider } from "jotai"
import { expect, it } from "vitest"
import RootStore from "../../../../stores/RootStore"
import { ManualTicker } from "../../../../test/fakes"
import { App } from "../../../App/App"

const choose = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }))
const pad = (i: number) =>
  document.querySelector(`[data-step-index="${i}"]`) as HTMLButtonElement
const tab = (name: string) => fireEvent.click(screen.getByRole("tab", { name }))
const key = (pitch: number, key: string) =>
  fireEvent.keyDown(
    document.querySelector(`[data-roll-pitch="${pitch}"]`) as HTMLElement,
    { key },
  )
function setup() {
  const root = new RootStore({
    requestMIDIAccess: null,
    ticker: new ManualTicker(),
    storage: null,
  })
  let patch = { ...createDefaultPatch(), size: 20 }
  for (const [i, notes] of [
    [0, [48, 55, 59, 64]],
    [16, [48, 55, 59, 64]],
    [17, [41, 45, 52, 60]],
    [18, [41, 44, 50, 60]],
    [19, [43, 50, 53, 59]],
  ] as const)
    patch = setStepNotes(patch, i, [...notes])
  root.sequencerStore.patch = patch
  render(
    <Provider>
      <App rootStore={root} />
    </Provider>,
  )
  fireEvent.click(pad(0))
  tab("Voicing")
  return root
}

it("updates the real top note after an octave edit, remembers the metric and cancels a draft before leaving", () => {
  const root = setup()
  const original = root.sequencerStore.patch
  expect(screen.getByRole("region", { name: "Spread" })).toHaveTextContent(
    "16 semitones",
  )
  choose("Top line")
  key(64, "PageDown")
  expect(
    within(screen.getByRole("region", { name: "Top line" })).getByText("B3", {
      selector: "strong",
    }),
  ).toBeInTheDocument()
  expect(root.sequencerStore.patch).toBe(original)
  tab("Grid")
  tab("Voicing")
  expect(screen.getByRole("button", { name: "Top line" })).toHaveAttribute(
    "aria-pressed",
    "true",
  )
  expect(screen.getByRole("button", { name: "Apply to step" })).toBeDisabled()
  key(64, "PageDown")
  choose("Apply to step")
  expect(root.sequencerStore.patch.steps[0].notes).toEqual([48, 55, 59, 52])
  choose("Spread")
  expect(screen.getByRole("region", { name: "Spread" })).toHaveTextContent(
    "11 semitones",
  )
  act(() => root.history.undo())
  expect(root.sequencerStore.patch).toEqual(original)
})

it("keeps the Fmaj7 Fm6 G7 melody on a partial page and shows an off-page jump separately", () => {
  const root = setup()
  act(() => {
    const patch = root.sequencerStore.patch
    root.sequencerStore.patch = {
      ...patch,
      steps: patch.steps.map((s, i) =>
        i === 18 ? { ...s, jump: { ...s.jump, dest: 0 } } : s,
      ),
    }
  })
  choose("Next page")
  fireEvent.click(pad(18))
  choose("Top line")
  const detail = screen.getByRole("region", { name: "Top line" })
  expect(detail).toHaveTextContent("Previous · 18C4Selected · 19C4Next · 20B3")
  const contour = () =>
    [...detail.querySelectorAll("[data-melody-step]")].map((node) => [
      node.getAttribute("data-melody-step"),
      node.getAttribute("data-melody-pitch"),
    ])
  expect(contour()).toEqual([
    ["17", "64"],
    ["18", "60"],
    ["19", "60"],
    ["20", "59"],
  ])
  choose("Preview jump to 01")
  expect(detail).toHaveTextContent("Jump to 01: E4")
  expect(
    document.querySelector('.mini-ghost [data-ghost-pitch="64"]'),
  ).toBeInTheDocument()
  expect(contour()).toEqual([
    ["17", "64"],
    ["18", "60"],
    ["19", "60"],
    ["20", "59"],
  ])
  key(60, "PageDown")
  expect(detail.querySelector('[data-melody-step="19"]')).toHaveAttribute(
    "data-melody-pitch",
    "50",
  )
  key(50, "Escape")
  expect(detail.querySelector('[data-melody-step="19"]')).toHaveAttribute(
    "data-melody-pitch",
    "60",
  )
})
