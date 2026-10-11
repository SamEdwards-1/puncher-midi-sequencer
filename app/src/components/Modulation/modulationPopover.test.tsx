import { createDefaultPatch } from "@midiseq/core"
import { fireEvent, render, screen, within } from "@testing-library/react"
import { expect, it, vi } from "vitest"
import RootStore from "../../stores/RootStore"
import { ManualTicker } from "../../test/fakes"
import { openVoice } from "../../test/voices"
import { App } from "../App/App"

// jsdom has no top layer; this stands in for the browser's, before the app
// is imported and decides whether it has one: an element shown in it is
// marked, and is what matches :popover-open.
vi.hoisted(() => {
  const open = new WeakSet<Element>()
  HTMLElement.prototype.showPopover = function (this: HTMLElement) {
    open.add(this)
  }
  HTMLElement.prototype.hidePopover = function (this: HTMLElement) {
    open.delete(this)
  }
  const matches = Element.prototype.matches
  Element.prototype.matches = function (this: Element, selector: string) {
    return selector === ":popover-open"
      ? open.has(this)
      : matches.call(this, selector)
  }
})

const setup = () => {
  const rootStore = new RootStore({
    requestMIDIAccess: null,
    ticker: new ManualTicker(),
    now: () => 0,
    storage: null,
  })
  rootStore.sequencerStore.patch = { ...createDefaultPatch(), pace: "1bar" }
  render(<App rootStore={rootStore} />)
  openVoice(1)
  fireEvent.click(screen.getByRole("button", { name: "Step 5" }))
  return () => rootStore.sequencerStore.patch
}

const gear = () =>
  screen.getByRole("button", { name: "Modulation settings: Voice 1 · Pace" })
// jsdom's own styles hide a popover it can't tell is open, so what is in
// one counts as hidden to the queries, and the popover has no name to them
const popover = () => screen.getByRole("dialog", { hidden: true })
const opened = () =>
  document.querySelector<HTMLElement>("[data-modulation-popover]")
const button = (name: string) =>
  within(popover()).getByRole("button", { name, hidden: true })

// The open card's ring and close button, the dots' options and what comes
// after the lanes (the velocity tabs, the roll) each sit in a stacking
// context over the voice's settings, so a popover drawn among them was
// crossed by the ring and lost its presses to the roll. In the top layer
// nothing of the page is over it.
it("opens a setting's modulation in the top layer, its buttons doing what they say", () => {
  const patch = setup()
  fireEvent.click(gear())
  expect(popover()).toHaveAttribute("aria-label", "Modulation: Voice 1 · Pace")
  expect(popover()).toHaveAttribute("popover", "manual")
  expect(popover().matches(":popover-open")).toBe(true)
  // still after its gear in the page, so the tab order runs on into it
  expect(
    gear().compareDocumentPosition(popover()) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy()

  fireEvent.click(button("Modulate"))
  expect(patch().modulations).toHaveLength(1)

  // Show puts the CC's envelope on the step in view
  fireEvent.click(screen.getByRole("button", { name: "Step 9" }))
  fireEvent.click(button("Show on step 9"))
  expect(patch().steps[8].envelopes).toMatchObject([{ cc: 3 }])

  // Remove stops the modulation and closes it
  fireEvent.click(button("Remove"))
  expect(patch().modulations).toEqual([])
  expect(opened()).toBeNull()
})

it("gives the focus back to its gear on Escape", () => {
  setup()
  fireEvent.click(gear())
  const from = within(popover()).getByLabelText("Voice 1 · Pace From")
  from.focus()
  fireEvent.keyDown(from, { key: "Escape" })
  expect(opened()).toBeNull()
  expect(gear()).toHaveFocus()
})
