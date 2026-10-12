import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, it } from "vitest"
import {
  builtInPalettes,
  commentedColours,
  paletteOf,
  parseJSONC,
  themeCSS,
  themeFromVSCode,
} from "../theme/fromVSCode"
import { applyClaudeFix, defaultDirection, directionText } from "./claudeFix"
import { projectFromVSCode } from "./fromVSCodeProject"
import {
  addMissingTokens,
  changed,
  contrastChecks,
  createProject,
  exportCSS,
  followers,
  groupByRole,
  movePalette,
  outOfGamut,
  parseProject,
  resetColor,
  resolveTokens,
  roleGroup,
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
  it("gives a draft saved before grid-dot and step-ring its own colors for them", () => {
    // make() predates both tokens, as an autosaved draft from before them does
    const project = addMissingTokens(make(), {
      "grid-dot": "#323b4e",
      "step-ring": "#ff0000",
    })
    const css = exportCSS(project)
    expect(css).toContain("--midiseq-grid-dot: #323b4e;")
    // the ring starts as the draft's accent, not the default theme's
    expect(css).toContain("--midiseq-step-ring: #4b76cf;")
    expect(project.palette.find(({ id }) => id === "step-ring")?.group).toBe(
      project.palette.find(({ id }) => id === "theme")?.group,
    )
    // a draft that has them is left as it is
    expect(addMissingTokens(project, { "grid-dot": "#000000" })).toBe(project)
  })
  it("turns a pasted VS Code theme into the colors npm run theme makes from it", () => {
    const read = (path: string) =>
      readFileSync(resolve(import.meta.dirname, path), "utf8")
    const bases = builtInPalettes(read("../theme/layout.css"))
    const convert = (text: string) =>
      projectFromVSCode(text, bases, (type) => ({
        ...bases[type],
        radius: "0.25rem",
      }))
    const text = read("fixtures/abyss.vscode.json")
    const { project } = convert(text)
    expect(project.type).toBe("dark")
    // the stylesheet npm run theme writes for it, with its default options
    const shipped = paletteOf(
      themeCSS(
        "abyss",
        "Abyss",
        themeFromVSCode(parseJSONC(text), bases, {
          commented: commentedColours(text),
        }),
      ),
      ':root[data-theme="abyss"]',
    )
    const made = resolveTokens(project)
    for (const [name, value] of Object.entries(shipped))
      expect([name, made[name as keyof typeof made]]).toEqual([
        name,
        // voice-on-N is var(--midiseq-on-surface) in the stylesheet
        value.startsWith("var(") ? made["on-surface"] : value,
      ])
    // the converter makes colors only; the rest is the default theme's
    expect(made.radius).toBe("0.25rem")
    expect(() => convert('{ "name": "x" }')).toThrow(/colors/)
    expect(() => convert("{ nope")).toThrow(/JSON/)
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
  it("takes Claude's answer only for colors and tokens the draft has, kept in range", () => {
    const project = make()
    const next = applyClaudeFix(project, {
      summary: "",
      palette: [
        { id: "background", l: 0.2, c: 0.02, h: 250 },
        { id: "invented", l: 0.5, c: 0.1, h: 10 },
        { id: "theme", l: 7, c: -1, h: 400 },
      ],
      roles: [
        { token: "voice-0", source: "theme", lightness: 0.1, alpha: 0.5 },
        { token: "not-a-token", source: "theme", lightness: 0, alpha: 1 },
        { token: "fg", source: "invented", lightness: 0, alpha: 1 },
      ],
    })
    expect(next.palette.map(({ id }) => id)).toEqual(
      project.palette.map(({ id }) => id),
    )
    const theme = next.palette.find(({ id }) => id === "theme")
    expect([theme?.l, theme?.c, theme?.h]).toEqual([1, 0, 40])
    expect(next.roles["voice-0"]).toEqual({
      source: "theme",
      lightness: 0.1,
      alpha: 0.5,
    })
    expect(next.roles.fg).toEqual(project.roles.fg)
    expect("not-a-token" in next.roles).toBe(false)
    // its name too: tidied to one plain line, and only if it has a letter
    const rename = (name: unknown) =>
      applyClaudeFix(project, {
        name,
        summary: "",
        palette: [],
        roles: [],
      } as never).name
    expect(rename("  Tidal\n  Glass  ")).toBe("Tidal Glass")
    expect(rename('Dusk"; }<x')).toBe("Dusk x")
    expect(rename("  ")).toBe(project.name)
    expect(rename(42)).toBe(project.name)
    expect(slug(rename("Tidal Glass"))).toBe("custom-tidal-glass")
  })
  it("starts each voice's text as on-surface, so a bright voice can be given dark text", () => {
    const project = createProject("Bright", "dark", {
      background: "#101010",
      "on-surface": "#ffffff",
      "voice-1": "#ffe14d",
    })
    expect(project.roles["voice-on-1"]).toEqual(project.roles["on-surface"])
    // drafts saved before the tokens catch up the same way
    const { "voice-on-1": _, ...older } = project.roles
    expect(
      addMissingTokens({ ...project, roles: older }, {}).roles["voice-on-1"],
    ).toEqual(project.roles["on-surface"])
    const check = (from: typeof project) =>
      contrastChecks(resolveTokens(from)).find(
        ({ label }) => label === "Voice 2 text",
      )
    expect(check(project)?.ratio).toBeLessThan(3)
    const dark = {
      ...project,
      roles: {
        ...project.roles,
        "voice-on-1": { source: "background", lightness: 0, alpha: 1 },
      },
    }
    expect(exportCSS(dark)).toContain("--midiseq-voice-on-1: #101010;")
    expect(check(dark)?.ratio).toBeGreaterThan(3)
  })
  it("gives the step border a color of its own, starting at step's", () => {
    // as the defaults in styles.css give it
    const project = createProject("Borders", "dark", {
      step: "#585b61",
      "step-border": "var(--midiseq-step)",
    })
    const own = project.palette.find(({ id }) => id === "step-border")
    expect(project.roles["step-border"]?.source).toBe("step-border")
    expect(own?.group).toBe(roleGroup("step"))
    expect(project.overrides["step-border"]).toBeUndefined()
    expect(exportCSS(project)).toContain("--midiseq-step-border: #585b61;")
    // a draft without one, or one sharing step's color, catches up
    const { "step-border": _, ...older } = project.roles
    const shared = {
      ...project,
      palette: project.palette.filter(({ id }) => id !== "step-border"),
      roles: { ...older, "step-border": { ...project.roles.step } },
    }
    for (const draft of [{ ...shared, roles: older }, shared]) {
      const caught = addMissingTokens(draft, {})
      expect(caught.roles["step-border"]?.source).toBe("step-border")
      expect(resolveTokens(caught)["step-border"]).toBe("#585b61")
    }
  })
  it("keeps what the direction says to keep, whatever Claude returns", () => {
    const project = make()
    const fix = {
      name: "Neon Pier",
      type: "light",
      summary: "",
      palette: [
        { id: "theme", l: 0.5, c: 0.2, h: 10 },
        { id: "voice-0", l: 0.5, c: 0.2, h: 10 },
        { id: "background", l: 0.9, c: 0.01, h: 90 },
      ],
      roles: [
        { token: "theme", source: "background", lightness: 0, alpha: 1 },
        { token: "voice-0", source: "background", lightness: 0, alpha: 1 },
      ],
    }
    const color = (from: typeof project, id: string) =>
      from.palette.find((each) => each.id === id)
    const kept = applyClaudeFix(project, fix, {
      accent: true,
      voices: true,
      name: true,
    })
    expect(color(kept, "theme")).toEqual(color(project, "theme"))
    expect(color(kept, "voice-0")).toEqual(color(project, "voice-0"))
    expect([kept.roles.theme, kept.roles["voice-0"]]).toEqual([
      project.roles.theme,
      project.roles["voice-0"],
    ])
    expect([kept.name, kept.type]).toEqual([project.name, "dark"])
    // the rest still moves
    expect(color(kept, "background")?.l).toBe(0.9)
    // the kind is the designer's choice, not Claude's
    const free = applyClaudeFix(project, fix, {})
    expect(color(free, "theme")?.h).toBe(10)
    expect([free.name, free.type]).toEqual(["Neon Pier", "dark"])
    expect(applyClaudeFix(project, fix, {}, "light").type).toBe("light")
  })
  it("tells Claude each slider in words, with the moods, brief and keeps", () => {
    const text = directionText(
      {
        ...defaultDirection,
        change: 0,
        drama: 100,
        moods: ["Club", "not a mood"],
        brief: "  a  1970s  Moog   panel ",
      },
      "dark",
      { index: 1, of: 3 },
      true,
    )
    expect(text).toContain("Polish only")
    expect(text).toContain("Drama: theatrical")
    expect(text).toContain("Mood: Club.")
    expect(text).not.toContain("not a mood")
    expect(text).toContain('brief: "a 1970s Moog panel"')
    expect(text).toContain("reference image is attached")
    expect(text).toContain("Keep the accent")
    expect(text).toContain("It stays a dark theme.")
    expect(text).toContain("take 2 of 3: a clearly different reading")
    expect(
      directionText({ ...defaultDirection, change: 100 }, "light"),
    ).toContain("Reinvent")
    expect(
      directionText({ ...defaultDirection, kind: "light" }, "dark"),
    ).toContain("Make it a light theme (it is dark now)")
  })
})
