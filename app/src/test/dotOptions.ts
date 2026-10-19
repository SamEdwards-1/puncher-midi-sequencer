import { fireEvent, screen, within } from "@testing-library/react"
import { vi } from "vitest"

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

// Presses one of the edits at the strip's far end: copy, paste, shift, swap,
// insert or reset. jsdom lays nothing out, so a strip always has the room
// to show them as buttons.
export const dotEdit = (options: DotOptions, edit: string) =>
  fireEvent.click(options.getByRole("button", { name: edit }))

// Makes every strip opened from now on too narrow for its edits, which go
// behind its ⋯ button, as they do where a voice's column is narrow.
export const narrowStrips = () =>
  vi
    .spyOn(HTMLElement.prototype, "getBoundingClientRect")
    .mockImplementation(function (this: HTMLElement) {
      const width = this.matches("[data-dot-options]") ? 750 : 100
      return {
        left: 0,
        top: 0,
        right: width,
        bottom: 40,
        width,
        height: 40,
      } as DOMRect
    })

// The overflow is a menu when it holds edits alone, otherwise a panel
// holding the folded controls and edit buttons together.
export const moreItem = (options: DotOptions, item: string) => {
  fireEvent.click(
    options.getByRole("button", {
      name: /Copy, paste, shift, swap, insert, reset|More dot options and edits/,
    }),
  )
  const menu = screen.queryByRole("menu")
  fireEvent.click(
    menu
      ? within(menu).getByRole("menuitem", { name: item })
      : within(
          screen.getByRole("dialog", { name: "More dot options and edits" }),
        ).getByRole("button", { name: item }),
  )
}
