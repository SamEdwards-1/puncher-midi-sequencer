import { useEffect, useRef, useState } from "react"
import { themePresets } from "../design-system/presets"
import { SequencerDemo } from "../design-system/SequencerDemo"
import { SequencerStoryScope } from "../design-system/SequencerStoryScope"
import { ThemeScope } from "../design-system/ThemeScope"
import {
  componentTokens,
  type DesignToken,
  tokenGroups,
} from "../design-system/tokens"
import { fromOKLCH, parseColour, toHex, toOKLCH } from "../theme/colour"
import {
  contrastChecks,
  createProject,
  exportCSS,
  movePalette,
  type Project,
  parseProject,
  resolveTokens,
  slug,
} from "./model"

const storageKey = "puncher.theme-studio.project.v1"
const initial = () =>
  createProject("Untitled harbor", "dark", themePresets[0].tokens)
const download = (
  name: string,
  contents: string,
  type = "application/json",
) => {
  const url = URL.createObjectURL(new Blob([contents], { type }))
  const link = document.createElement("a")
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function ThemeEditor() {
  const [project, setProject] = useState<Project>(() => {
    try {
      const saved = localStorage.getItem(storageKey)
      return saved ? parseProject(saved) : initial()
    } catch {
      return initial()
    }
  })
  const [history, setHistory] = useState<Project[]>([])
  const [future, setFuture] = useState<Project[]>([])
  const [selected, setSelected] = useState("theme")
  const [linked, setLinked] = useState(true)
  const [all, setAll] = useState(false)
  const [rigid, setRigid] = useState(true)
  const [tab, setTab] = useState("Palette")
  const [search, setSearch] = useState("")
  const [notice, setNotice] = useState(
    "Drafts save automatically in this browser.",
  )
  const [inspect, setInspect] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const gesture = useRef<{ snapshot: Project; recorded: boolean } | null>(null)
  const tokens = resolveTokens(project)
  const anchor =
    project.palette.find(({ id }) => id === selected) ?? project.palette[0]
  const change = (next: Project) => {
    setHistory((past) => [...past.slice(-99), project])
    setFuture([])
    setProject(next)
  }
  const beginGesture = () => {
    gesture.current = { snapshot: project, recorded: false }
  }
  const endGesture = () => {
    gesture.current = null
  }
  const moveAnchor = (next: { l: number; c: number; h: number }) => {
    const current = gesture.current
    const snapshot = current?.snapshot ?? project
    if (!current || !current.recorded) {
      setHistory((past) => [...past.slice(-99), snapshot])
      setFuture([])
      if (current) current.recorded = true
    }
    setProject(movePalette(snapshot, anchor.id, next, linked, all, rigid))
  }
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(project))
    } catch {
      setNotice(
        "Browser storage is unavailable. Save a project file to keep your work.",
      )
    }
  }, [project])
  const undo = () => {
    const previous = history.at(-1)
    if (previous) {
      setHistory(history.slice(0, -1))
      setFuture([project, ...future])
      setProject(previous)
      setNotice("Undid the last edit.")
    }
  }
  const redo = () => {
    if (future[0]) {
      setHistory([...history, project])
      setProject(future[0])
      setFuture(future.slice(1))
      setNotice("Redid the last edit.")
    }
  }
  const selectRole = (role: string) => {
    setTab("Roles")
    setSearch(role)
    setNotice(`Inspecting ${role}. Clear the search to see every role.`)
  }
  const groups = { ...tokenGroups, "Component overrides": componentTokens }
  return (
    <div
      className="theme-studio"
      onKeyDown={(event) => {
        const target = event.target as HTMLElement
        if (
          (event.ctrlKey || event.metaKey) &&
          event.key.toLowerCase() === "z" &&
          !target.matches(
            'textarea,input:not([type="range"]):not([type="checkbox"])',
          )
        ) {
          event.preventDefault()
          if (event.shiftKey) redo()
          else undo()
        }
      }}
    >
      <header className="te-header">
        <div>
          <a className="te-brand" href="/">
            PUNCHER
          </a>
          <span className="te-badge">THEME STUDIO · DEV</span>
        </div>
        <nav aria-label="Project actions">
          <button type="button" disabled={!history.length} onClick={undo}>
            Undo
          </button>
          <button type="button" disabled={!future.length} onClick={redo}>
            Redo
          </button>
          <button type="button" onClick={() => file.current?.click()}>
            Import project
          </button>
          <button
            type="button"
            onClick={() =>
              download(
                `${slug(project.name)}.puncher.json`,
                JSON.stringify(project, null, 2),
              )
            }
          >
            Save project
          </button>
          <button
            type="button"
            className="te-primary"
            onClick={() => {
              setTab("Export")
              setSearch("")
            }}
          >
            Export theme ↗
          </button>
        </nav>
        <input
          ref={file}
          type="file"
          accept=".json,application/json"
          hidden
          aria-label="Import Puncher project"
          onChange={async (event) => {
            const input = event.currentTarget
            const imported = input.files?.[0]
            if (!imported) return
            try {
              if (imported.size > 1_000_000)
                throw new Error("Choose a project smaller than 1 MB.")
              const next = parseProject(await imported.text())
              change(next)
              setSelected(next.palette[0].id)
              setNotice(`Imported ${next.name}.`)
            } catch (error) {
              setNotice(
                error instanceof Error
                  ? error.message
                  : "Unable to import this project.",
              )
            }
            input.value = ""
          }}
        />
      </header>
      <div className="te-project">
        <label>
          Theme name
          <input
            value={project.name}
            onChange={(event) =>
              change({ ...project, name: event.target.value })
            }
          />
        </label>
        <label>
          Appearance
          <select
            value={project.type}
            onChange={(event) =>
              change({
                ...project,
                type: event.target.value as Project["type"],
              })
            }
          >
            <option value="dark">Dark</option>
            <option value="light">Light</option>
          </select>
        </label>
        <label>
          Start a new theme
          <select
            value=""
            onChange={(event) => {
              const preset = themePresets.find(
                ({ id }) => id === event.target.value,
              )
              if (preset) {
                change(
                  createProject(
                    `Untitled ${preset.type}`,
                    preset.type,
                    preset.tokens,
                  ),
                )
                setSelected("theme")
                setNotice(
                  `Started from ${preset.name}. Undo restores your previous draft.`,
                )
              }
            }}
          >
            <option value="" disabled>
              Choose a default…
            </option>
            {themePresets.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.name}
              </option>
            ))}
          </select>
        </label>
        <output className="te-status">{notice}</output>
      </div>
      <main className="te-workspace">
        <section className="te-editor" aria-label="Theme editor">
          <nav className="te-tabs" aria-label="Editor sections">
            {["Palette", "Roles", "Contrast", "Export"].map((name) => (
              <button
                key={name}
                type="button"
                aria-pressed={tab === name}
                onClick={() => setTab(name)}
              >
                {name}
              </button>
            ))}
          </nav>
          {tab === "Palette" && (
            <>
              <div className="te-section-heading">
                <div>
                  <h1>A palette that moves together.</h1>
                  <p>
                    Edit an anchor in OKLCH. Linked colors follow its hue,
                    chroma and lightness changes.
                  </p>
                </div>
              </div>
              <div className="te-palette-layout">
                <section
                  className="te-wheel"
                  aria-label="Palette hue and chroma map"
                >
                  <span className="te-wheel-label">OKLCH</span>
                  {project.palette.map((color) => {
                    const radians = (color.h * Math.PI) / 180
                    const radius = Math.min(color.c / 0.4, 1) * 44
                    return (
                      <button
                        type="button"
                        key={color.id}
                        title={color.name}
                        aria-label={`Select ${color.name} palette color`}
                        aria-pressed={anchor.id === color.id}
                        style={{
                          left: `${50 + Math.cos(radians) * radius}%`,
                          top: `${50 + Math.sin(radians) * radius}%`,
                          background: toHex(fromOKLCH(color)),
                        }}
                        onClick={() => setSelected(color.id)}
                        onPointerDown={(event) => {
                          setSelected(color.id)
                          beginGesture()
                          event.currentTarget.setPointerCapture(event.pointerId)
                        }}
                        onPointerMove={(event) => {
                          if (
                            !event.currentTarget.hasPointerCapture(
                              event.pointerId,
                            )
                          )
                            return
                          const box =
                            event.currentTarget.parentElement?.getBoundingClientRect()
                          if (!box) return
                          const x =
                            (event.clientX - box.left - box.width / 2) /
                            (box.width * 0.44)
                          const y =
                            (event.clientY - box.top - box.height / 2) /
                            (box.height * 0.44)
                          moveAnchor({
                            ...color,
                            c: Math.min(0.4, Math.hypot(x, y) * 0.4),
                            h: ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360,
                          })
                        }}
                        onPointerUp={endGesture}
                        onPointerCancel={endGesture}
                      />
                    )
                  })}
                </section>
                <div className="te-anchor">
                  <label>
                    Anchor
                    <select
                      value={anchor.id}
                      onChange={(event) => setSelected(event.target.value)}
                    >
                      {project.palette.map((color) => (
                        <option key={color.id} value={color.id}>
                          {color.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Color name
                    <input
                      value={anchor.name}
                      onChange={(event) =>
                        change({
                          ...project,
                          palette: project.palette.map((color) =>
                            color.id === anchor.id
                              ? { ...color, name: event.target.value }
                              : color,
                          ),
                        })
                      }
                    />
                  </label>
                  <label>
                    Link group
                    <input
                      list="te-groups"
                      value={anchor.group}
                      placeholder="Unlinked"
                      onChange={(event) =>
                        change({
                          ...project,
                          palette: project.palette.map((color) =>
                            color.id === anchor.id
                              ? { ...color, group: event.target.value }
                              : color,
                          ),
                        })
                      }
                    />
                  </label>
                  <datalist id="te-groups">
                    {[
                      ...new Set(
                        project.palette
                          .map(({ group }) => group)
                          .filter(Boolean),
                      ),
                    ].map((group) => (
                      <option key={group} value={group} />
                    ))}
                  </datalist>
                  <label>
                    Anchor hex
                    <input
                      key={toHex(fromOKLCH(anchor))}
                      defaultValue={toHex(fromOKLCH(anchor))}
                      onBlur={(event) => {
                        const color = parseColour(event.target.value)
                        if (color) {
                          if (event.target.value !== toHex(fromOKLCH(anchor)))
                            moveAnchor(toOKLCH(color))
                        } else {
                          setNotice(
                            "Use a hex, rgb(), or hsl() color for the anchor.",
                          )
                          event.target.value = toHex(fromOKLCH(anchor))
                        }
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") event.currentTarget.blur()
                      }}
                    />
                  </label>
                </div>
              </div>
              <div className="te-controls">
                {(
                  [
                    { axis: "l", label: "Lightness", max: 1, step: 0.005 },
                    { axis: "c", label: "Chroma", max: 0.4, step: 0.002 },
                    { axis: "h", label: "Hue", max: 360, step: 1 },
                  ] as const
                ).map(({ axis, label, max, step }) => (
                  <label key={axis} className="te-axis">
                    <span>
                      {label}
                      <output>
                        {axis === "h"
                          ? `${Math.round(anchor[axis])}°`
                          : anchor[axis].toFixed(3)}
                      </output>
                    </span>
                    <input
                      type="range"
                      aria-label={label}
                      onPointerDown={beginGesture}
                      onPointerUp={endGesture}
                      onPointerCancel={endGesture}
                      onKeyDown={() => {
                        if (!gesture.current) beginGesture()
                      }}
                      onKeyUp={endGesture}
                      onBlur={endGesture}
                      min={0}
                      max={max}
                      step={step}
                      value={anchor[axis]}
                      onChange={(event) =>
                        moveAnchor({
                          ...anchor,
                          [axis]: Number(event.target.value),
                        })
                      }
                    />
                  </label>
                ))}
                <div className="te-options">
                  <label>
                    <input
                      type="checkbox"
                      checked={linked}
                      onChange={(event) => setLinked(event.target.checked)}
                    />
                    Move linked colors
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={all}
                      disabled={!linked}
                      onChange={(event) => setAll(event.target.checked)}
                    />
                    Whole palette
                  </label>
                </div>
                <label>
                  At the lightness / chroma boundary
                  <select
                    value={rigid ? "rigid" : "clamp"}
                    onChange={(event) =>
                      setRigid(event.target.value === "rigid")
                    }
                  >
                    <option value="rigid">
                      Rigid — stop the group together
                    </option>
                    <option value="clamp">
                      Clamp — limit each color separately
                    </option>
                  </select>
                </label>
              </div>
              <div className="te-section-heading">
                <h2>Palette colors</h2>
                <button
                  type="button"
                  onClick={() => {
                    const id = `color-${crypto.randomUUID()}`
                    change({
                      ...project,
                      palette: [
                        ...project.palette,
                        { ...anchor, id, name: "New color", group: "" },
                      ],
                    })
                    setSelected(id)
                  }}
                >
                  + Add color
                </button>
              </div>
              <div className="te-swatches">
                {project.palette.map((color) => (
                  <button
                    type="button"
                    key={color.id}
                    aria-pressed={anchor.id === color.id}
                    onClick={() => setSelected(color.id)}
                  >
                    <span style={{ background: toHex(fromOKLCH(color)) }} />
                    <span>
                      {color.name}
                      <small>{color.group || "Unlinked"}</small>
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}
          {tab === "Roles" && (
            <>
              <h1>Give each color a role.</h1>
              <p>
                Assign palette colors, then adjust lightness and opacity per
                role. Component overrides accept CSS colors, variables, and
                values such as sizes and fonts; leave blank to inherit.
              </p>
              <label>
                Find a token
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="background, voice, slider…"
                />
              </label>
              {Object.entries(groups).map(([group, keys]) => {
                const matches = keys.filter((key) =>
                  key.includes(search.toLowerCase()),
                )
                return (
                  matches.length > 0 && (
                    <details
                      key={group}
                      open={Boolean(search) || group === "Actions"}
                    >
                      <summary>
                        {group}
                        <span>{matches.length}</span>
                      </summary>
                      {matches.map((key) => {
                        const role = project.roles[key]
                        return (
                          <div className="te-role" key={key}>
                            <label>
                              {key}
                              <select
                                value={role?.source ?? ""}
                                onChange={(event) => {
                                  const roles = { ...project.roles }
                                  const overrides = { ...project.overrides }
                                  delete overrides[key]
                                  if (event.target.value)
                                    roles[key] = {
                                      source: event.target.value,
                                      lightness: role?.lightness ?? 0,
                                      alpha: role?.alpha ?? 1,
                                    }
                                  else delete roles[key]
                                  change({ ...project, roles, overrides })
                                }}
                              >
                                <option value="">Inherit / custom value</option>
                                {project.palette.map((color) => (
                                  <option key={color.id} value={color.id}>
                                    {color.name}
                                  </option>
                                ))}
                              </select>
                            </label>
                            {role && (
                              <div className="te-role-offsets">
                                <label>
                                  Lightness offset
                                  <input
                                    type="number"
                                    min={-1}
                                    max={1}
                                    step={0.01}
                                    value={role.lightness}
                                    onChange={(event) => {
                                      const lightness = Number(
                                        event.target.value,
                                      )
                                      if (lightness >= -1 && lightness <= 1)
                                        change({
                                          ...project,
                                          roles: {
                                            ...project.roles,
                                            [key]: { ...role, lightness },
                                          },
                                        })
                                    }}
                                  />
                                </label>
                                <label>
                                  Opacity
                                  <input
                                    type="number"
                                    min={0}
                                    max={1}
                                    step={0.05}
                                    value={role.alpha}
                                    onChange={(event) => {
                                      const alpha = Number(event.target.value)
                                      if (alpha >= 0 && alpha <= 1)
                                        change({
                                          ...project,
                                          roles: {
                                            ...project.roles,
                                            [key]: { ...role, alpha },
                                          },
                                        })
                                    }}
                                  />
                                </label>
                              </div>
                            )}
                            <label>
                              CSS override
                              <input
                                value={project.overrides[key] ?? ""}
                                placeholder={tokens[key] ?? "Inherit"}
                                onChange={(event) => {
                                  const value = event.target.value
                                  if (/[;{}<>]|\/\*|url\s*\(/i.test(value)) {
                                    setNotice(
                                      "Use a CSS value without declarations or URLs.",
                                    )
                                    return
                                  }
                                  const overrides = { ...project.overrides }
                                  if (value.trim()) overrides[key] = value
                                  else delete overrides[key]
                                  change({ ...project, overrides })
                                }}
                              />
                            </label>
                          </div>
                        )
                      })}
                    </details>
                  )
                )
              })}
            </>
          )}
          {tab === "Contrast" && (
            <>
              <h1>Check the important pairs.</h1>
              <p>
                These checks report contrast; they do not lock your palette.
                Translucent text is composited over its paired background.
                Custom CSS expressions may not be measurable here.
              </p>
              <div className="te-checks">
                {contrastChecks(tokens).map((check) => (
                  <div key={check.label}>
                    <span>
                      {check.label}
                      <small>Target {check.minimum}:1</small>
                    </span>
                    <strong
                      data-pass={
                        check.ratio !== null && check.ratio >= check.minimum
                      }
                    >
                      {check.ratio === null
                        ? "CSS value"
                        : `${check.ratio.toFixed(2)}:1`}
                    </strong>
                  </div>
                ))}
              </div>
              <p>
                Check low-contrast states in the preview too. Dimmed notes and
                disabled controls intentionally use less contrast.
              </p>
            </>
          )}
          {tab === "Export" && (
            <>
              <h1>Make it a Puncher theme.</h1>
              <p>
                The CSS contains the resolved palette and component overrides.
                The project file retains the editable palette, link groups and
                assignments.
              </p>
              <div className="te-export-actions">
                <button
                  type="button"
                  className="te-primary"
                  onClick={() =>
                    download(
                      `${slug(project.name)}.css`,
                      exportCSS(project),
                      "text/css",
                    )
                  }
                >
                  Download theme CSS
                </button>
                <button
                  type="button"
                  onClick={() =>
                    download(
                      `${slug(project.name)}.manifest.json`,
                      JSON.stringify(
                        {
                          id: slug(project.name),
                          name: project.name,
                          type: project.type,
                          source: "native",
                        },
                        null,
                        2,
                      ),
                    )
                  }
                >
                  Download manifest entry
                </button>
                <button
                  type="button"
                  onClick={() =>
                    download(
                      `${slug(project.name)}.puncher.json`,
                      JSON.stringify(project, null, 2),
                    )
                  }
                >
                  Save editable project
                </button>
              </div>
              <ol>
                <li>
                  Place the CSS in <code>app/src/theme/themes/</code>.
                </li>
                <li>
                  Add the manifest object to the array in{" "}
                  <code>app/src/theme/themes/themes.json</code>.
                </li>
                <li>Choose your theme under Settings in Puncher.</li>
              </ol>
              <p>
                The manifest marks this as a native theme, so{" "}
                <code>npm run theme -- --all</code> preserves it when
                regenerating themes from VS Code sources.
              </p>
              <textarea
                aria-label="Exported Puncher theme CSS"
                readOnly
                value={exportCSS(project)}
              />
              <p>
                This editor exists only on the development server. Its entry,
                styling and editable draft data are absent from the production
                build.
              </p>
            </>
          )}
        </section>
        <section className="te-preview-area" aria-label="Live Puncher preview">
          <div className="te-preview-heading">
            <div>
              <span className="te-badge">LIVE PREVIEW</span>
              <h2>{project.name || "Untitled theme"}</h2>
            </div>
            <label>
              <input
                type="checkbox"
                checked={inspect}
                onChange={(event) => setInspect(event.target.checked)}
              />
              Inspect colors
            </label>
          </div>
          <p className="te-preview-note">
            Real Puncher controls · independent demo state · no audio or MIDI
          </p>
          <ThemeScope
            tokens={tokens}
            colorScheme={project.type}
            density="compact"
            className="te-preview"
            onClickCapture={(event) => {
              if (!inspect) return
              event.preventDefault()
              event.stopPropagation()
              const target = event.target as Element
              let role: DesignToken = "background"
              if (target.closest(".ds-step")) role = "step"
              else if (target.closest(".ds-voice-badge")) role = "voice-0"
              else if (target.closest(".ds-roll-preview")) role = "roll-white"
              else if (target.closest(".slider")) role = "slider-track"
              else if (target.closest("input,.ds-combobox")) role = "field-bg"
              else if (target.closest("button")) role = "theme"
              selectRole(role)
            }}
          >
            <SequencerStoryScope>
              <SequencerDemo />
            </SequencerStoryScope>
          </ThemeScope>
          <div className="te-preview-links">
            {[
              "background",
              "theme",
              "step",
              "voice-0",
              "roll-white",
              "slider-track",
              "envelope",
            ].map((role) => (
              <button type="button" key={role} onClick={() => selectRole(role)}>
                {role}
              </button>
            ))}
          </div>
          <p className="te-footnote">
            Inspired by{" "}
            <a
              href="https://themepunch.netlify.app/"
              target="_blank"
              rel="noreferrer"
            >
              ThemePunch
            </a>
            . The palette uses OKLCH relationships and sRGB gamut mapping.
            Choose a single anchor, linked group, or the whole palette before
            moving a slider.
          </p>
        </section>
      </main>
    </div>
  )
}
