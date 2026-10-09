import { fireEvent, screen, within } from "@testing-library/react"

// The selected dot's options, in the strip under its open voice's dots.
export const dotOptions = (voice: number, dot: number) =>
  within(screen.getByRole("group", { name: `Voice ${voice} Dot ${dot}` }))

export type DotOptions = ReturnType<typeof dotOptions>

// Presses one of the buttons of a bar in the strip: Articulation, Accent or
// Ratchet.
export const pick = (options: DotOptions, bar: string, choice: string) =>
  fireEvent.click(
    within(options.getByRole("group", { name: bar })).getByRole("button", {
      name: choice,
    }),
  )

// Picks an item of the strip's ⋯ menu: copy, paste, shift, swap, insert or
// reset.
export const moreItem = (options: DotOptions, item: string) => {
  fireEvent.click(
    options.getByRole("button", {
      name: "Copy, paste, shift, swap, insert, reset",
    }),
  )
  fireEvent.click(
    within(screen.getByRole("menu")).getByRole("button", { name: item }),
  )
}
