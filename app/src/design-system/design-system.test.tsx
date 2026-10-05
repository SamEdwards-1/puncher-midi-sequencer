import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { Button } from "../components/ui/Button"
import { builtInPalettes } from "../theme/fromVSCode"
import { StepPad } from "./SequencerPrimitives"
import { ThemeScope } from "./ThemeScope"
import { exportThemeCSS, tokenGroups } from "./tokens"

afterEach(cleanup)

describe("the design-system theme contract", () => {
  it("catalogs every default palette color without copying their values", () => {
    const css = readFileSync(
      resolve(import.meta.dirname, "../styles.css"),
      "utf8",
    )
    for (const palette of Object.values(builtInPalettes(css))) {
      const names = Object.keys(palette).filter(
        (name) => !name.includes("font"),
      )
      expect(Object.values(tokenGroups).flat().sort()).toEqual(names.sort())
    }
  })

  it("updates a local theme without changing the document or a sibling scope", () => {
    const globalTheme = document.documentElement.dataset.theme
    const Example = ({ accent }: { accent: string }) => (
      <>
        <ThemeScope data-testid="custom" tokens={{ theme: accent }}>
          <Button primary>Custom</Button>
          <ThemeScope data-testid="nested" tokens={{ radius: "8px" }} />
        </ThemeScope>
        <ThemeScope data-testid="sibling">
          <Button>Default</Button>
        </ThemeScope>
      </>
    )
    const { rerender } = render(<Example accent="oklch(65% 0.2 250)" />)
    rerender(<Example accent="#ff00aa" />)
    expect(
      screen.getByTestId("custom").style.getPropertyValue("--midiseq-theme"),
    ).toBe("#ff00aa")
    expect(
      screen.getByTestId("nested").style.getPropertyValue("--midiseq-theme"),
    ).toBe("")
    expect(
      screen.getByTestId("sibling").style.getPropertyValue("--midiseq-theme"),
    ).toBe("")
    expect(document.documentElement.dataset.theme).toBe(globalTheme)
  })

  it("exports alpha and CSS expressions intact, omitting cleared overrides", () => {
    const css = exportThemeCSS({
      theme: "oklch(65% 0.2 250)",
      shadow: "#00000024",
      "button-bg": "var(--midiseq-voice-0)",
      radius: "",
    })
    expect(css).toContain("--midiseq-shadow: #00000024;")
    expect(css).toContain("--midiseq-theme: oklch(65% 0.2 250);")
    expect(css).toContain("--midiseq-button-bg: var(--midiseq-voice-0);")
    expect(css).not.toContain("--midiseq-radius")
  })
})

it("exposes musical step state without relying on color and respects disabled", () => {
  const onClick = vi.fn()
  render(
    <StepPad
      step={8}
      state="rest"
      selected
      playing
      disabled
      onClick={onClick}
    />,
  )
  const pad = screen.getByRole("button", { name: "Step 8, rest, playing" })
  expect(pad).toHaveAttribute("aria-pressed", "true")
  fireEvent.click(pad)
  expect(onClick).not.toHaveBeenCalled()
})
