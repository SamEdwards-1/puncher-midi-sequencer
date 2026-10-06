import { describe, expect, it } from "vitest"
import {
  changed,
  createProject,
  exportCSS,
  followers,
  groupByRole,
  movePalette,
  outOfGamut,
  parseProject,
  resetColor,
  resolveTokens,
  setLinked,
  slug,
  usage,
} from "./model"

const make = () =>
  createProject("Ocean dusk", "dark", {
    background: "#212836",
    fg: "#97a7c8",
    theme: "#4b76cf",
    envelope: "#517dd6",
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
    for (const other of ["background", "voice-0"])
      expect(next.palette.find(({ id }) => id === other)).toEqual(
        project.palette.find(({ id }) => id === other),
      )
  })
  it("groups colors by the job they do, leaving end-of-scale overlays unlinked", () => {
    const project = createProject("Roles", "dark", {
      background: "#212836",
      "roll-white": "#222735",
      "piano-label": "#a5adc2",
      record: "#f44747",
      theme: "#4b76cf",
      "on-surface": "#ffffff",
      shadow: "#0000001a",
    })
    const groups = Object.fromEntries(
      project.palette.map(({ id, group }) => [id, group]),
    )
    expect(groups).toEqual({
      background: "Surfaces",
      "roll-white": "Piano roll",
      "piano-label": "Piano roll",
      record: "Status",
      theme: "Accent",
      "on-surface": "",
      shadow: "",
    })
    // an older draft's groups go back to the roles' groups, linked
    const older = {
      ...project,
      palette: project.palette.map((color) => ({
        ...color,
        group: "Neutrals",
        unlinked: true,
      })),
    }
    const regrouped = groupByRole(older)
    expect(regrouped.palette.map(({ group }) => group)).toEqual(
      project.palette.map(({ group }) => group),
    )
    expect(regrouped.palette.some(({ unlinked }) => unlinked)).toBe(false)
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
  it("leaves an unlinked color where it is, and moves it again once linked back", () => {
    const project = make()
    const anchor = project.palette[2]
    const voice = project.palette[3]
    const move = (from: typeof project) =>
      movePalette(
        from,
        anchor.id,
        { ...anchor, h: anchor.h + 30 },
        true,
        false,
        true,
      )
    const unlinked = setLinked(project, voice.id, false)
    expect(followers(unlinked, anchor.id, true, false).has(voice.id)).toBe(
      false,
    )
    expect(move(unlinked).palette[3]).toEqual(unlinked.palette[3])
    // its group is kept, so linking it back restores the link
    const relinked = setLinked(unlinked, voice.id, true)
    expect(relinked.palette[3]).toEqual(project.palette[3])
    expect(move(relinked).palette[3].h).toBeCloseTo((voice.h + 30) % 360)
    // an unlinked anchor moves on its own
    expect(
      followers(setLinked(project, anchor.id, false), anchor.id, true, true)
        .size,
    ).toBe(0)
  })
  it("resets a color to where it started without moving the rest", () => {
    const project = make()
    const anchor = project.palette[2]
    const moved = movePalette(
      project,
      anchor.id,
      { ...anchor, l: anchor.l - 0.2 },
      true,
      false,
      true,
    )
    expect(changed(moved.palette[2])).toBe(true)
    const reset = resetColor(moved, anchor.id)
    expect(changed(reset.palette[2])).toBe(false)
    expect(reset.palette[2].l).toBeCloseTo(anchor.l)
    expect(reset.palette[3]).toEqual(moved.palette[3])
  })
  it("counts the roles each color has and spots colors sRGB can't show", () => {
    const project = make()
    project.roles["voice-1"] = { source: "voice-0", lightness: 0, alpha: 1 }
    expect(usage(project).get("voice-0")).toBe(2)
    expect(outOfGamut({ l: 0.7, c: 0.1, h: 250 })).toBe(false)
    expect(outOfGamut({ l: 0.95, c: 0.3, h: 30 })).toBe(true)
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
    const loose = make()
    loose.palette[0] = { ...loose.palette[0], start: { l: 2, c: 0, h: 0 } }
    expect(() => parseProject(JSON.stringify(loose))).toThrow()
    loose.palette[0] = { ...make().palette[0], unlinked: "yes" as never }
    expect(() => parseProject(JSON.stringify(loose))).toThrow()
    // projects saved before colors kept their start open, starting from there
    const { start: _, ...older } = make().palette[0]
    const opened = parseProject(
      JSON.stringify({
        ...make(),
        palette: [older, ...make().palette.slice(1)],
      }),
    )
    expect(opened.palette[0].start).toEqual({
      l: older.l,
      c: older.c,
      h: older.h,
    })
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
