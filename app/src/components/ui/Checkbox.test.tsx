import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"
import { Checkbox } from "./Checkbox"

afterEach(cleanup)

it("reads why a box is off, its note, not just its label (1.3.1)", () => {
  render(
    <Checkbox
      label="Take the file's tempo"
      note="no tempo"
      checked={false}
      disabled
      onChange={() => {}}
    />,
  )
  const box = screen.getByRole("checkbox")
  expect(box).toHaveAccessibleName("Take the file's tempo")
  expect(box).toHaveAccessibleDescription("no tempo")
})
