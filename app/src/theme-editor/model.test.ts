import { describe, expect, it } from "vitest"
import {
  createProject,
  exportCSS,
  movePalette,
  parseProject,
  resolveTokens,
  slug,
} from "./model"

const make = () =>
  createProject("Ocean dusk", "dark", {
    background: "#212836",
    fg: "#97a7c8",
    theme: "#4b76cf",
    "voice-0": "#9765cf",
    "roll-band": "#00000024",
    radius: "0.25rem",
  })

describe("native Puncher theme projects", () => {
  it("round trips palette relationships, role offsets, opacity and component values", () => {
    const project = make()
    project.roles["voice-1"] = { source: "voice-0", lightness: 0.1, alpha: 0.6 }
    project.overrides["field-hover"] =
      "color-mix(in srgb, var(--midiseq-fg) 5%, var(--midiseq-background))"
    expect(parseProject(JSON.stringify(project))).toEqual(project)
    expect(resolveTokens(project).background).toBe("#212836")
    expect(resolveTokens(project)["roll-band"]).toBe("#00000024")
    expect(resolveTokens(project).radius).toBe("0.25rem")
    expect(resolveTokens(project)["voice-1"]).not.toBe(
      resolveTokens(project)["voice-0"],
    )
  })
  it("moves linked colors together and leaves other groups alone", () => {
    const project = make()
    const anchor = project.palette[2]
    const next = movePalette(
      project,
      anchor.id,
      { ...anchor, h: anchor.h + 30 },
      true,
      false,
      true,
    )
    const voice = project.palette[3]
    expect(next.palette.find(({ id }) => id === voice.id)?.h).toBeCloseTo(
      (voice.h + 30) % 360,
    )
    expect(next.palette.find(({ id }) => id === "background")).toEqual(
      project.palette.find(({ id }) => id === "background"),
    )
  })
  it("rigid whole-palette moves stop at a boundary without changing offsets", () => {
    const project = make()
    const anchor = project.palette[0]
    const next = movePalette(
      project,
      anchor.id,
      { ...anchor, l: 0 },
      true,
      true,
      true,
    )
    expect(next.palette.map(({ l }) => l)).toEqual(
      project.palette.map(({ l }) => l),
    )
  })
  it("rejects malformed files, missing palette links and injected CSS declarations", () => {
    expect(() => parseProject("null")).toThrow()
    expect(() =>
      parseProject(JSON.stringify({ ...make(), palette: [] })),
    ).toThrow()
    const project = make()
    project.roles.theme = { source: "missing", lightness: 0, alpha: 1 }
    expect(() => parseProject(JSON.stringify(project))).toThrow()
    project.roles.theme.source = "theme"
    project.overrides.theme = "red; color: white"
    expect(() => parseProject(JSON.stringify(project))).toThrow()
  })
  it("exports the selector and metadata ID used by Puncher's theme loader", () => {
    const project = make()
    expect(slug(project.name)).toBe("custom-ocean-dusk")
    expect(exportCSS(project)).toContain(
      ':root[data-theme="custom-ocean-dusk"]',
    )
    expect(exportCSS(project)).toContain("--midiseq-radius: 0.25rem;")
    expect(exportCSS(project)).toContain("color-scheme: dark;")
  })
})
