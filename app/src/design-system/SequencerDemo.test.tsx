import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { firstPatch } from "../stores/firstPatch"
import { SequencerDemo } from "./SequencerDemo"

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it("keeps the workstation and theme lab on the app's selectable grid and step editor", async () => {
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener() {},
    removeEventListener() {},
  }))
  render(<SequencerDemo />)
  const step = await screen.findByRole("button", { name: /^Step 0?2\b/ })
  expect(screen.getByText(firstPatch().name)).toBeVisible()
  fireEvent.click(step)
  expect(step).toHaveAttribute("aria-pressed", "true")
  expect(screen.getByRole("region", { name: "Step Editor" })).toHaveTextContent(
    "Step 02",
  )
})
