import { SEQUENCER_SCALES, setStepNotes } from "@midiseq/core"
import AlertOutlineIcon from "mdi-react/AlertOutlineIcon"
import LinkVariantIcon from "mdi-react/LinkVariantIcon"
import LinkVariantOffIcon from "mdi-react/LinkVariantOffIcon"
import RestoreIcon from "mdi-react/RestoreIcon"
import {
  type CSSProperties,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import { SequencerEditor } from "../components/SequencerEditor/SequencerEditor"
import { patterned, SelectDot } from "../design-system/demoPattern"
import { themePresets } from "../design-system/presets"
import { SequencerStoryScope } from "../design-system/SequencerStoryScope"
import { ThemeScope } from "../design-system/ThemeScope"
import {
  componentTokens,
  type DesignToken,
  tokenGroups,
} from "../design-system/tokens"
import { useScrollingMark } from "../hooks/useScrollingMark"
import { useSelectedLane } from "../hooks/useSequencerView"
import {
  fromOKLCH,
  type OKLCH,
  parseColour,
  toHex,
  toOKLCH,
} from "../theme/colour"
import { ColorPicker } from "./ColorPicker"
import { download, saveProject } from "./download"
import { FixWithClaude } from "./FixWithClaude"
import { UNNAMED } from "./fromVSCodeProject"
import { type Part, pickAt, scrollerAt, tokensOf } from "./inspect"
import { LightnessRail } from "./LightnessRail"
import {
  type Assignment,
  addMissingTokens,
  changed,
  contrastChecks,
  createProject,
  exportCSS,
  followers,
  groupByRole,
  knownTokens,
  movePalette,
  outOfGamut,
  type PaletteColor,
  type Project,
  parseProject,
  resetColor,
  resolveTokens,
  setLinked,
  slug,
  usage,
} from "./model"
import { shelveOffscreen } from "./offscreen"
import { PaletteWheel } from "./PaletteWheel"
import { ScrubNumber } from "./ScrubNumber"
import { savedThemes } from "./savedThemes"
import { VSCodeImport } from "./VSCodeImport"

const storageKey = "puncher.theme-studio.project.v1"
const paneKey = "puncher.theme-studio.pane"
// the editor pane's width, in pixels, between the splitter's limits
const PANE = { min: 340, initial: 410, max: 960 }
// the wheel's share of the pane's height, so the list still has room under it
const WHEEL_HEIGHT = 0.55
const RAIL = 54
const initial = () =>
  createProject("Untitled harbor", "dark", themePresets[0].tokens)
// a saved draft, given colors for tokens added since it was saved
const open = (text: string) => {
  const project = parseProject(text)
  const preset = themePresets.find(({ type }) => type === project.type)
  return addMissingTokens(project, preset?.tokens ?? themePresets[0].tokens)
}
const MAJOR = SEQUENCER_SCALES.find(({ name }) => name === "major")?.steps ?? []
/** Opens the demo patch's CC 74 lane (SequencerStoryScope's ramps envelope). */
const OpenLane = () => {
  const [, setLane] = useSelectedLane()
  useEffect(() => {
    setLane({ kind: "cc", cc: 74, channel: 1 })
  }, [setLane])
  return null
}

// Each link group has its own tint, on the wheel's lines and the list's rows.
const namedTints: Record<string, string> = {
  Surfaces: "#8b9bb4",
  Text: "#c8d2e6",
  "Piano roll": "#4fc1a0",
  Accent: "#5fb4ff",
  Status: "#f07b8b",
  Voices: "#c58af9",
  Markers: "#e0a040",
  Neutrals: "#8b9bb4",
  Accents: "#e0a040",
}
const tints = ["#d4c35a", "#7fd6e8", "#e89a6f", "#a3b6ff", "#9ed46f"]
const groupTints = (palette: PaletteColor[]) => {
  const found = new Map<string, string>()
  let next = 0
  for (const { group } of palette)
    if (group && !found.has(group))
      found.set(group, namedTints[group] ?? tints[next++ % tints.length])
  return found
}

const partNames: Record<Part, string> = {
  fill: "Fill",
  text: "Text",
  border: "Border",
}

const percent = (text: string) => {
  const number = Number.parseFloat(text.replace(/[^0-9.-]/g, ""))
  return Number.isFinite(number) ? number / 100 : null
}
const axes = [
  {
    axis: "l",
    label: "Lightness",
    max: 1,
    step: 0.005,
    stops: 8,
    format: (value: number) => `${Number((value * 100).toFixed(1))}%`,
    parse: percent,
  },
  {
    axis: "c",
    label: "Chroma",
    max: 0.4,
    step: 0.002,
    stops: 8,
    format: (value: number) => value.toFixed(3),
  },
  {
    axis: "h",
    label: "Hue",
    max: 360,
    step: 1,
    stops: 12,
    format: (value: number) => `${Math.round(value)}°`,
  },
] as const
// the anchor's color along one axis, as the slider's track
const track = (color: OKLCH, axis: keyof OKLCH, max: number, stops: number) =>
  `linear-gradient(to right, ${Array.from({ length: stops + 1 }, (_, i) =>
    toHex(fromOKLCH({ ...color, [axis]: (i / stops) * max })),
  ).join(", ")})`

const withRole = (
  project: Project,
  key: DesignToken,
  change: Partial<Assignment>,
): Project => {
  const role = project.roles[key]
  return role
    ? { ...project, roles: { ...project.roles, [key]: { ...role, ...change } } }
    : project
}

/**
 * A callback with one identity for good that always runs the latest render's
 * closure, so memoised children don't render again just because the editor
 * did. Only for event handlers: it is updated after a render commits.
 */
function useStable<A extends unknown[], R>(fn: (...args: A) => R) {
  const latest = useRef(fn)
  useLayoutEffect(() => {
    latest.current = fn
  })
  return useCallback((...args: A) => latest.current(...args), [])
}

interface PaletteRowProps {
  color: PaletteColor
  anchor: boolean
  follower: boolean
  tint: string
  count: number
  picking: boolean
  onPick: (color: PaletteColor, element: HTMLElement) => void
  onSelect: (id: string) => void
  onReset: (id: string) => void
  onLink: (id: string, linked: boolean) => void
}

// Memoised, with stable handlers: a move of one color renders only the rows
// it moves, not all of them (dev React spent ~5 ms a move on the list).
const PaletteRow = memo(function PaletteRow({
  color,
  anchor,
  follower,
  tint,
  count,
  picking,
  onPick,
  onSelect,
  onReset,
  onLink,
}: PaletteRowProps) {
  const hex = toHex(fromOKLCH(color))
  const group = color.group || "the whole palette"
  return (
    <li
      data-palette-id={color.id}
      className="te-palette-row"
      data-anchor={anchor || undefined}
      data-follower={follower || undefined}
      style={{ "--te-link": tint } as CSSProperties}
    >
      <button
        type="button"
        className="te-palette-swatch"
        aria-label={`Pick ${color.name}'s color`}
        aria-expanded={picking}
        aria-haspopup="dialog"
        style={{ background: hex }}
        onClick={(event) => onPick(color, event.currentTarget)}
      />
      <button
        type="button"
        className="te-palette-select"
        aria-pressed={anchor}
        onClick={() => onSelect(color.id)}
      >
        <span className="te-palette-text">
          <span className="te-palette-name">{color.name}</span>
          <code>
            {hex}
            {outOfGamut(color) && (
              <span
                className="te-gamut"
                title="Outside sRGB: chroma is reduced for display and export."
              >
                {" "}
                ⚠
              </span>
            )}
          </code>
        </span>
      </button>
      <span
        className="te-palette-uses"
        title={`Used by ${count} role${count === 1 ? "" : "s"}`}
      >
        {count || ""}
      </span>
      {changed(color) && color.start ? (
        <button
          type="button"
          className="te-icon"
          aria-label={`Reset ${color.name}`}
          title={`Reset to ${toHex(fromOKLCH(color.start))}, where it started`}
          onClick={() => onReset(color.id)}
        >
          <RestoreIcon size={16} aria-hidden="true" />
        </button>
      ) : (
        <span />
      )}
      <button
        type="button"
        className="te-icon te-link"
        aria-label={`Link ${color.name}`}
        aria-pressed={!color.unlinked}
        title={
          color.unlinked
            ? `Unlinked: moves on its own. Link it back to ${group}.`
            : `Follows ${group}. Unlink it to move it on its own.`
        }
        onClick={() => onLink(color.id, !!color.unlinked)}
      >
        {color.unlinked ? (
          <LinkVariantOffIcon size={16} aria-hidden="true" />
        ) : (
          <LinkVariantIcon size={16} aria-hidden="true" />
        )}
      </button>
    </li>
  )
})

const previewOf = (frame: HTMLElement | null) =>
  frame?.querySelector<HTMLElement>(".te-preview") ?? null

type Box = { left: number; top: number; width: number; height: number }
type Picked = {
  x: number
  y: number
  colors: { part: Part; color: string; tokens: string[] }[]
  part: Part | null
}

export function ThemeEditor() {
  const [project, setProject] = useState<Project>(() => {
    try {
      const saved = localStorage.getItem(storageKey)
      return saved ? open(saved) : initial()
    } catch {
      return initial()
    }
  })
  const [history, setHistory] = useState<Project[]>([])
  const [future, setFuture] = useState<Project[]>([])
  const [selected, setSelected] = useState("theme")
  const [linked, setLinkedMoves] = useState(true)
  const [all, setAll] = useState(false)
  const [rigid, setRigid] = useState(true)
  const [tab, setTab] = useState("Palette")
  const [search, setSearch] = useState("")
  // the Roles tab's groups the reader has open
  const [opened, setOpened] = useState(() => new Set(["Actions"]))
  const [notice, setNotice] = useState(
    "Drafts save automatically in this browser.",
  )
  const [inspect, setInspect] = useState(true)
  const [vscode, setVSCode] = useState(false)
  // more about one notice, shown on hovering it while it is the notice
  const [noticeDetail, setNoticeDetail] = useState({ notice: "", text: "" })
  const [hovered, setHovered] = useState<string | null>(null)
  const [hoverBox, setHoverBox] = useState<(Box & { part: Part }) | null>(null)
  const [picked, setPicked] = useState<Picked | null>(null)
  const [reveal, setReveal] = useState<{ id: string } | null>(null)
  const [picking, setPicking] = useState<{
    id: string
    anchor: HTMLElement
    original: OKLCH
    palette: PaletteColor[]
  } | null>(null)
  const [pane, setPane] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(paneKey))
      return saved >= PANE.min && saved <= PANE.max ? saved : PANE.initial
    } catch {
      return PANE.initial
    }
  })
  const [space, setSpace] = useState({ width: PANE.initial, height: 720 })
  // made once: only the tokens around it change, so its controls needn't
  // render again for every move of a color
  const demo = useMemo(
    () => (
      // the app's own editor at a desktop window's layout, at full height:
      // voice 1 open on a dot so its card shows, then the step editor and the
      // envelope editor, its CC 74 lane open so its curve and the roll show.
      // 16 steps, not the default 64, so the grid doesn't dwarf the rest.
      // The patch is in C major and the first step's E4 is an F#4, so the
      // step editor shows a note out of key (its error state); with no scale
      // set it would only guess one from the notes, and nothing is ever out
      <SequencerStoryScope
        patch={(patch) => ({
          ...setStepNotes(patterned(patch), 0, [48, 60, 66, 67]),
          size: 16,
          scale: { tonic: 0, name: "major", steps: MAJOR, fit: "up" },
        })}
      >
        <div className="te-preview-app">
          <SequencerEditor />
        </div>
        <SelectDot voice={0} dot={6} />
        <OpenLane />
      </SequencerStoryScope>
    ),
    [],
  )
  const file = useRef<HTMLInputElement>(null)
  const editor = useRef<HTMLElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const card = useRef<HTMLFieldSetElement>(null)
  const layer = useRef<HTMLDivElement>(null)
  const hovering = useRef(0)
  const resizing = useRef<{ x: number; width: number } | null>(null)
  const gesture = useRef<{
    snapshot: Project
    recorded: boolean
    // puts back what shelveOffscreen hid; set on the gesture's first move
    unshelve?: () => void
  } | null>(null)
  const shortcuts = useRef<(event: KeyboardEvent) => void>(() => {})
  useScrollingMark()
  // Hovering the wheel or the preview renders the editor too, without a
  // change to the project; these keep their identities then, so the
  // memoised wheel, rail, rows and preview skip that render.
  const tokens = useMemo(() => resolveTokens(project), [project])
  const anchor =
    project.palette.find(({ id }) => id === selected) ?? project.palette[0]
  const following = useMemo(
    () => followers(project, anchor.id, linked, all),
    [project, anchor.id, linked, all],
  )
  const tintOf = useMemo(() => groupTints(project.palette), [project.palette])
  const tint = useCallback(
    (color: PaletteColor) =>
      (!color.unlinked && tintOf.get(color.group)) || "#8291af",
    [tintOf],
  )
  const uses = useMemo(() => usage(project), [project])
  const takers = useMemo(() => {
    const found = new Map<string, string[]>()
    for (const [key, { source }] of Object.entries(project.roles))
      found.set(source, [...(found.get(source) ?? []), key])
    return found
  }, [project.roles])
  const wheel = Math.round(
    Math.max(
      180,
      Math.min(space.width - RAIL - 14, space.height * WHEEL_HEIGHT, 620),
    ),
  )

  const change = (next: Project) => {
    setHistory((past) => [...past.slice(-99), project])
    setFuture([])
    setProject(next)
  }
  // A drag is one undo step: every move in it starts again from the project
  // as it was when the drag began.
  // While a drag moves colors the preview's own transitions are off: each
  // move would restart them on ~100 elements, nearly doubling the preview's
  // restyle (~20 → ~38 ms a move), and its colors would trail the drag.
  const beginGesture = useStable(() => {
    // a press that never saw its release mustn't leave parts shelved
    gesture.current?.unshelve?.()
    gesture.current = { snapshot: project, recorded: false }
    previewOf(frame.current)?.setAttribute("data-moving", "")
  })
  const endGesture = useStable(() => {
    gesture.current?.unshelve?.()
    gesture.current = null
    previewOf(frame.current)?.removeAttribute("data-moving")
  })
  const apply = (edit: (base: Project) => Project) => {
    const current = gesture.current
    const base = current?.snapshot ?? project
    // Per-frame path: every move of a drag restyles the whole preview, so
    // its out-of-sight parts are shelved for the drag (offscreen.ts). Done on
    // the first move, not the press: a click that moves nothing shouldn't pay
    // for the measuring or the catch-up restyle.
    if (current && !current.unshelve) {
      const scope = previewOf(frame.current)
      current.unshelve = scope ? shelveOffscreen(scope) : () => {}
    }
    if (!current || !current.recorded) {
      setHistory((past) => [...past.slice(-99), base])
      setFuture([])
      if (current) current.recorded = true
    }
    setProject(edit(base))
  }
  const moveColor = useStable((id: string, next: Partial<OKLCH>) =>
    apply((base) => {
      const color = base.palette.find((each) => each.id === id)
      return color
        ? movePalette(base, id, { ...color, ...next }, linked, all, rigid)
        : base
    }),
  )
  const dragHandlers = useMemo(
    () => ({
      onSelect: setSelected,
      onDragStart: beginGesture,
      onDrag: moveColor,
      onDragEnd: endGesture,
      onHover: setHovered,
    }),
    [beginGesture, moveColor, endGesture],
  )

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(project))
    } catch {
      setNotice(
        "Browser storage is unavailable. Save a project file to keep your work.",
      )
    }
  }, [project])
  useEffect(() => {
    try {
      localStorage.setItem(paneKey, String(pane))
    } catch {
      // the width is only a convenience; it resets next time
    }
  }, [pane])
  // the wheel grows with the pane, as far as the pane's height allows
  useLayoutEffect(() => {
    const element = editor.current
    if (!element || typeof ResizeObserver === "undefined") return
    const measure = () => {
      const style = getComputedStyle(element)
      setSpace({
        width:
          element.clientWidth -
          Number.parseFloat(style.paddingLeft) -
          Number.parseFloat(style.paddingRight),
        height: element.clientHeight,
      })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  // a color picked in the preview is scrolled to, clear of the sticky wheel
  useEffect(() => {
    const scroller = editor.current
    const row =
      reveal &&
      scroller?.querySelector(`[data-palette-id="${CSS.escape(reveal.id)}"]`)
    if (!scroller || !row) return
    if (scroller.scrollHeight > scroller.clientHeight + 1) {
      const sticky = scroller.querySelector(".te-wheel-row")
      const top = (sticky ?? scroller).getBoundingClientRect().bottom + 8
      const bottom = scroller.getBoundingClientRect().bottom - 8
      const box = row.getBoundingClientRect()
      if (box.top < top)
        scroller.scrollBy({ top: box.top - top, behavior: "smooth" })
      else if (box.bottom > bottom)
        scroller.scrollBy({ top: box.bottom - bottom, behavior: "smooth" })
    } else {
      row.scrollIntoView({ block: "nearest", behavior: "smooth" })
    }
    row.animate?.(
      [
        { boxShadow: "0 0 0 3px #7ba4f8aa" },
        { boxShadow: "0 0 0 3px #7ba4f800" },
      ],
      { duration: 900, easing: "ease-out" },
    )
  }, [reveal])
  // the picked colors close on a press anywhere but on them or the preview
  useEffect(() => {
    if (!picked) return
    const close = (event: PointerEvent) => {
      const target = event.target as Node
      // the frame holds the preview, the picking layer and the card
      if (!frame.current?.contains(target)) setPicked(null)
    }
    document.addEventListener("pointerdown", close)
    return () => document.removeEventListener("pointerdown", close)
  }, [picked])
  // The picking layer hands the wheel on to the scrolling box under it in
  // the preview, as if it weren't there; with none, the page scrolls.
  // Native and not passive, so it can keep the page still while it does.
  useEffect(() => {
    const element = layer.current
    if (!inspect || !element) return
    const onWheel = (event: WheelEvent) => {
      const scope = previewOf(frame.current)
      // deltaMode 1 counts lines, 2 pages
      const unit =
        event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1
      const dx = event.deltaX * unit
      const dy = event.deltaY * unit
      const box =
        scope &&
        scrollerAt(scope, element, event.clientX, event.clientY, dx, dy)
      if (!box) return
      event.preventDefault()
      box.scrollBy({ left: dx, top: dy })
    }
    element.addEventListener("wheel", onWheel, { passive: false })
    return () => element.removeEventListener("wheel", onWheel)
  }, [inspect])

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
  // Undo and redo answer anywhere on the page, since a drag on the wheel or
  // a number leaves nothing focused; text fields keep their own.
  shortcuts.current = (event) => {
    const target = event.target as HTMLElement
    if (event.key === "Escape") {
      setPicked(null)
      setPicking(null)
    }
    if (
      (event.ctrlKey || event.metaKey) &&
      event.key.toLowerCase() === "z" &&
      !target.matches?.(
        'textarea,input:not([type="range"]):not([type="checkbox"])',
      )
    ) {
      event.preventDefault()
      if (event.shiftKey) redo()
      else undo()
    }
  }
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => shortcuts.current(event)
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])
  const selectRole = (role: string) => {
    setTab("Roles")
    setSearch(role)
    setNotice(`Inspecting ${role}. Clear the search to see every role.`)
  }
  // A swatch opens the picker for its color, which becomes the anchor; the
  // same swatch closes it again.
  const openPicker = useStable((color: PaletteColor, element: HTMLElement) => {
    setSelected(color.id)
    setPicking((open) =>
      open?.anchor === element
        ? null
        : {
            id: color.id,
            anchor: element,
            original: { l: color.l, c: color.c, h: color.h },
            palette: project.palette,
          },
    )
  })
  const resetOne = useStable((id: string) => change(resetColor(project, id)))
  const linkOne = useStable((id: string, link: boolean) =>
    change(setLinked(project, id, link)),
  )
  const pickingColor =
    picking && project.palette.find(({ id }) => id === picking.id)
  // the picker is for the anchor; choosing another color closes it
  useEffect(() => {
    if (picking && picking.id !== anchor.id) setPicking(null)
  }, [picking, anchor.id])
  const selectColor = (id: string) => {
    setTab("Palette")
    setSelected(id)
    setReveal({ id })
  }
  // A token picked in the preview selects the palette color behind it, or,
  // for a custom value, its role.
  const goTo = (token: string, part: Part) => {
    const source = project.roles[token as DesignToken]?.source
    const color = project.palette.find(({ id }) => id === source)
    if (!color) {
      selectRole(token)
      return
    }
    selectColor(color.id)
    setNotice(`${partNames[part]} here is ${token}, from ${color.name}.`)
  }
  const relative = (box: DOMRect): Box => {
    const origin = frame.current?.getBoundingClientRect()
    return {
      left: box.left - (origin?.left ?? 0),
      top: box.top - (origin?.top ?? 0),
      width: box.width,
      height: box.height,
    }
  }
  const resize = (width: number) =>
    setPane(Math.round(Math.min(PANE.max, Math.max(PANE.min, width))))

  const groups = { ...tokenGroups, "Component overrides": componentTokens }
  const hoveredColor = project.palette.find(({ id }) => id === hovered)
  const hoveredTokens = hoveredColor ? (takers.get(hoveredColor.id) ?? []) : []
  const tokenList =
    hoveredTokens.slice(0, 2).join(", ") +
    (hoveredTokens.length > 2 ? ` +${hoveredTokens.length - 2}` : "")
  return (
    <div className="theme-studio">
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
          <button type="button" onClick={() => setVSCode(true)}>
            From VS Code…
          </button>
          <FixWithClaude
            project={project}
            onNotice={setNotice}
            onApply={(next, replace) => {
              // trying another of Claude's takes swaps it in for the last
              // one, so Undo still goes back to the draft before Claude
              if (replace) setProject(next)
              else change(next)
              // Claude's own account is in the button's popover, too long
              // for this line
              setNotice(
                `Claude reworked the theme as ${next.name}. Undo restores your draft.`,
              )
            }}
            onUndo={undo}
          />
          <button type="button" onClick={() => saveProject(project)}>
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
              const next = open(await imported.text())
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
        <VSCodeImport
          open={vscode}
          onClose={() => setVSCode(false)}
          onNamed={(name) => {
            // only while the draft still has the placeholder: a name typed,
            // or another theme opened, in the meantime stays
            setProject((current) =>
              current.name === UNNAMED ? { ...current, name } : current,
            )
            setNotice((notice) =>
              notice.startsWith(`Converted ${UNNAMED}.`)
                ? notice.replace(UNNAMED, `it, and Claude named it ${name}`)
                : notice,
            )
          }}
          onConvert={(next, notes) => {
            change(next)
            setSelected("theme")
            const message = `Converted ${next.name}.${
              notes.length
                ? ` ${notes.length} things it left out were filled in (hover to see them).`
                : ""
            } Undo restores your previous draft.`
            setNotice(message)
            setNoticeDetail({ notice: message, text: notes.join("\n") })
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
              // a saved theme opens as its project, groups and links intact
              const saved = savedThemes.find(
                ({ id }) => `saved:${id}` === event.target.value,
              )
              if (saved) {
                change(open(JSON.stringify(saved.project)))
                setSelected("theme")
                setNotice(
                  `Started from ${saved.label}. Undo restores your previous draft.`,
                )
                return
              }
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
              Choose a theme…
            </option>
            <optgroup label="Defaults">
              {themePresets.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.name}
                </option>
              ))}
            </optgroup>
            {savedThemes.length > 0 && (
              <optgroup label="Saved themes">
                {savedThemes.map(({ id, label, project: { type } }) => (
                  <option key={id} value={`saved:${id}`}>
                    {label} · {type}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </label>
        <output
          className="te-status"
          title={noticeDetail.notice === notice ? noticeDetail.text : undefined}
        >
          {notice}
        </output>
      </div>
      <main
        className="te-workspace"
        style={{ "--te-pane": `${pane}px` } as CSSProperties}
      >
        <section ref={editor} className="te-editor" aria-label="Theme editor">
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
              <div className="te-wheel-row">
                <div className="te-wheel-area">
                  <PaletteWheel
                    size={wheel}
                    palette={project.palette}
                    anchorId={anchor.id}
                    followers={following}
                    tint={tint}
                    {...dragHandlers}
                  />
                  {hoveredColor && (
                    <output className="te-wheel-token">
                      <span
                        style={{
                          background: toHex(fromOKLCH(hoveredColor)),
                        }}
                      />
                      {hoveredTokens.length === 0
                        ? `${hoveredColor.name} · no role`
                        : hoveredTokens.includes(hoveredColor.name)
                          ? tokenList
                          : `${hoveredColor.name} → ${tokenList}`}
                    </output>
                  )}
                </div>
                <LightnessRail
                  height={wheel}
                  palette={project.palette}
                  anchorId={anchor.id}
                  followers={following}
                  {...dragHandlers}
                />
              </div>
              <div className="te-moves">
                <div className="te-options">
                  <label>
                    <input
                      type="checkbox"
                      checked={linked}
                      onChange={(event) => setLinkedMoves(event.target.checked)}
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
              <section className="te-anchor" aria-label="Anchor color">
                <h2 className="te-section-title">
                  Anchor: {anchor.name}
                  <span>
                    {anchor.unlinked
                      ? "unlinked"
                      : `${following.size} follower${following.size === 1 ? "" : "s"}`}
                  </span>
                </h2>
                <div className="te-anchor-head">
                  <button
                    type="button"
                    className="te-anchor-swatch"
                    aria-label={`Pick ${anchor.name}'s color`}
                    aria-expanded={picking?.id === anchor.id}
                    aria-haspopup="dialog"
                    style={{ background: toHex(fromOKLCH(anchor)) }}
                    onClick={(event) => openPicker(anchor, event.currentTarget)}
                  />
                  <input
                    className="te-hex"
                    aria-label="Anchor hex"
                    spellCheck={false}
                    key={toHex(fromOKLCH(anchor))}
                    defaultValue={toHex(fromOKLCH(anchor))}
                    onBlur={(event) => {
                      const color = parseColour(event.target.value)
                      if (color) {
                        if (event.target.value !== toHex(fromOKLCH(anchor)))
                          moveColor(anchor.id, toOKLCH(color))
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
                  {outOfGamut(anchor) && (
                    <span
                      className="te-gamut"
                      title="Outside sRGB: chroma is reduced for display and export."
                    >
                      <AlertOutlineIcon size={14} aria-hidden="true" /> gamut
                    </span>
                  )}
                </div>
                <div className="te-anchor-fields">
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
                    {[...tintOf.keys()].map((group) => (
                      <option key={group} value={group} />
                    ))}
                  </datalist>
                </div>
                {axes.map(
                  ({ axis, label, max, step, stops, format, ...rest }) => (
                    <div key={axis} className="te-axis">
                      <div className="te-axis-head">
                        <span>{label}</span>
                        <ScrubNumber
                          label={`${label} value`}
                          value={anchor[axis]}
                          min={0}
                          max={max}
                          step={step}
                          format={format}
                          parse={"parse" in rest ? rest.parse : undefined}
                          onStart={beginGesture}
                          onEnd={endGesture}
                          onChange={(value) =>
                            moveColor(anchor.id, { [axis]: value })
                          }
                        />
                      </div>
                      <input
                        type="range"
                        aria-label={label}
                        style={
                          {
                            "--te-track": track(anchor, axis, max, stops),
                          } as CSSProperties
                        }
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
                          moveColor(anchor.id, {
                            [axis]: Number(event.target.value),
                          })
                        }
                      />
                    </div>
                  ),
                )}
              </section>
              <h2 className="te-section-title">
                Palette
                <button
                  type="button"
                  className="te-add"
                  onClick={() => {
                    const id = `color-${crypto.randomUUID()}`
                    const { unlinked: _, ...base } = anchor
                    const { l, c, h } = anchor
                    change({
                      ...project,
                      palette: [
                        ...project.palette,
                        {
                          ...base,
                          id,
                          name: "New color",
                          group: "",
                          start: { l, c, h },
                        },
                      ],
                    })
                    selectColor(id)
                  }}
                >
                  + Add color
                </button>
              </h2>
              <ul className="te-palette-list" aria-label="Palette colors">
                {project.palette.map((color) => (
                  <PaletteRow
                    key={color.id}
                    color={color}
                    anchor={color.id === anchor.id}
                    follower={following.has(color.id)}
                    tint={tint(color)}
                    count={uses.get(color.id) ?? 0}
                    picking={picking?.id === color.id}
                    onPick={openPicker}
                    onSelect={setSelected}
                    onReset={resetOne}
                    onLink={linkOne}
                  />
                ))}
              </ul>
              <div className="te-legend">
                {[...tintOf].map(([group, color]) => (
                  <span key={group}>
                    <span style={{ background: color }} /> {group}
                  </span>
                ))}
                <button
                  type="button"
                  className="te-add"
                  title="Put each token's color back in its role's link group, linked: surfaces, text, piano roll, accent, status, voices and markers"
                  onClick={() => {
                    change(groupByRole(project))
                    setNotice(
                      "Grouped colors by role. Undo restores your groups.",
                    )
                  }}
                >
                  Group by role
                </button>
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
                const shown = Boolean(search) || opened.has(group)
                return (
                  matches.length > 0 && (
                    <details
                      key={group}
                      open={shown}
                      onToggle={(event) => {
                        // a search opens every group for itself; only the
                        // reader's own opening and closing is remembered
                        if (search) return
                        const isOpen = event.currentTarget.open
                        setOpened((was) => {
                          const next = new Set(was)
                          if (isOpen) next.add(group)
                          else next.delete(group)
                          return next
                        })
                      }}
                    >
                      <summary>
                        {group}
                        <span>{matches.length}</span>
                      </summary>
                      {/* A closed group's roles aren't rendered: all of them
                          at once, each with a select of every palette color,
                          made the Roles tab take ~300 ms to open. */}
                      {shown &&
                        matches.map((key) => {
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
                                  <option value="">
                                    Inherit / custom value
                                  </option>
                                  {project.palette.map((color) => (
                                    <option key={color.id} value={color.id}>
                                      {color.name}
                                    </option>
                                  ))}
                                </select>
                              </label>
                              {role && (
                                <div className="te-role-offsets">
                                  {/* biome-ignore lint/a11y/noLabelWithoutControl: the control is the ScrubNumber */}
                                  <label>
                                    Lightness offset
                                    <ScrubNumber
                                      label={`${key} lightness offset`}
                                      value={role.lightness}
                                      min={-1}
                                      max={1}
                                      step={0.01}
                                      format={(value) =>
                                        `${value > 0 ? "+" : ""}${value.toFixed(2)}`
                                      }
                                      onStart={beginGesture}
                                      onEnd={endGesture}
                                      onChange={(lightness) =>
                                        apply((base) =>
                                          withRole(base, key, { lightness }),
                                        )
                                      }
                                    />
                                  </label>
                                  {/* biome-ignore lint/a11y/noLabelWithoutControl: the control is the ScrubNumber */}
                                  <label>
                                    Opacity
                                    <ScrubNumber
                                      label={`${key} opacity`}
                                      value={role.alpha}
                                      min={0}
                                      max={1}
                                      step={0.01}
                                      format={(value) => value.toFixed(2)}
                                      onStart={beginGesture}
                                      onEnd={endGesture}
                                      onChange={(alpha) =>
                                        apply((base) =>
                                          withRole(base, key, { alpha }),
                                        )
                                      }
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
                  onClick={() => saveProject(project)}
                >
                  Save project
                </button>
                <button
                  type="button"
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
              </div>
              <ol>
                <li>
                  Put the saved project in <code>app/src/theme/themes/</code>.
                </li>
                <li>
                  Choose your theme under Settings in Puncher. The build makes
                  each project there a theme, so there is nothing else to add.
                </li>
              </ol>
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
        {/* biome-ignore lint/a11y/useSemanticElements: an <hr> can't be dragged or focused as a splitter */}
        <div
          className="te-splitter"
          style={{ "--te-pane": `${pane}px` } as CSSProperties}
          role="separator"
          tabIndex={0}
          aria-label="Resize the editor"
          aria-orientation="vertical"
          aria-valuemin={PANE.min}
          aria-valuemax={PANE.max}
          aria-valuenow={pane}
          title="Drag to resize · double-click to reset"
          onPointerDown={(event) => {
            if (event.button !== 0 || !editor.current) return
            event.preventDefault()
            event.currentTarget.setPointerCapture(event.pointerId)
            resizing.current = {
              x: event.clientX,
              width: editor.current.getBoundingClientRect().width,
            }
            document.documentElement.dataset.teResizing = ""
          }}
          onPointerMove={(event) => {
            const from = resizing.current
            if (from) resize(from.width + event.clientX - from.x)
          }}
          onLostPointerCapture={() => {
            resizing.current = null
            delete document.documentElement.dataset.teResizing
          }}
          onDoubleClick={() => resize(PANE.initial)}
          onKeyDown={(event) => {
            const by = event.shiftKey ? 64 : 16
            if (event.key === "ArrowLeft") resize(pane - by)
            else if (event.key === "ArrowRight") resize(pane + by)
            else return
            event.preventDefault()
          }}
        />
        <section className="te-preview-area" aria-label="Live Puncher preview">
          <div className="te-preview-heading">
            <div>
              <span className="te-badge">LIVE PREVIEW</span>
              <h2>{project.name || "Untitled theme"}</h2>
            </div>
            <label title="Turn off to use the preview's controls">
              <input
                type="checkbox"
                checked={inspect}
                onChange={(event) => {
                  setInspect(event.target.checked)
                  setPicked(null)
                  setHoverBox(null)
                }}
              />
              Pick colors
            </label>
          </div>
          <p className="te-preview-note">
            {inspect
              ? "Click any part to select its palette color: on text for its text color, on an edge for its border, anywhere else for its fill."
              : "Real Puncher controls · independent demo state · no audio or MIDI"}
          </p>
          <div
            className="te-preview-frame"
            ref={frame}
            data-inspect={inspect ? "" : undefined}
          >
            <ThemeScope
              tokens={tokens}
              colorScheme={project.type}
              density="compact"
              className="te-preview"
            >
              {demo}
            </ThemeScope>
            {inspect && (
              <div
                ref={layer}
                className="te-inspect-layer"
                aria-hidden="true"
                onPointerMove={(event) => {
                  const { clientX, clientY, currentTarget } = event
                  cancelAnimationFrame(hovering.current)
                  hovering.current = requestAnimationFrame(() => {
                    const scope = previewOf(frame.current)
                    const pick =
                      scope && pickAt(scope, currentTarget, clientX, clientY)
                    setHoverBox(
                      pick ? { ...relative(pick.box), part: pick.guess } : null,
                    )
                  })
                }}
                onPointerLeave={() => {
                  cancelAnimationFrame(hovering.current)
                  setHoverBox(null)
                }}
                onClick={(event) => {
                  event.preventDefault()
                  const scope = previewOf(frame.current)
                  const pick =
                    scope &&
                    pickAt(
                      scope,
                      event.currentTarget,
                      event.clientX,
                      event.clientY,
                    )
                  if (!scope || !pick) return
                  const found = tokensOf(scope, pick.samples, knownTokens)
                  const colors = pick.samples
                    .map(({ part, element, property }, i) => ({
                      part,
                      color:
                        getComputedStyle(element).getPropertyValue(property),
                      tokens: found[i],
                    }))
                    .filter(({ tokens }) => tokens.length > 0)
                  const chosen =
                    colors.find(({ part }) => part === pick.guess) ?? colors[0]
                  const origin = frame.current?.getBoundingClientRect()
                  setPicked({
                    x: event.clientX - (origin?.left ?? 0),
                    y: event.clientY - (origin?.top ?? 0),
                    colors,
                    part: chosen?.part ?? null,
                  })
                  if (chosen) goTo(chosen.tokens[0], chosen.part)
                }}
              />
            )}
            {inspect && hoverBox && (
              <div
                className="te-inspect-box"
                style={{
                  left: hoverBox.left,
                  top: hoverBox.top,
                  width: hoverBox.width,
                  height: hoverBox.height,
                }}
              >
                <span>{partNames[hoverBox.part]}</span>
              </div>
            )}
            {picked && (
              <fieldset
                ref={card}
                className="te-inspect-card"
                aria-label="Colors here"
                style={{
                  left: Math.max(
                    0,
                    Math.min(
                      picked.x + 12,
                      (frame.current?.clientWidth ?? 0) - 290,
                    ),
                  ),
                  top: picked.y + 14,
                }}
              >
                {picked.colors.length === 0 && (
                  <p>No theme token colors this.</p>
                )}
                {picked.colors.map(
                  ({ part, color, tokens: [token, ...more] }) => {
                    const source = project.roles[token as DesignToken]?.source
                    const from = project.palette.find(({ id }) => id === source)
                    return (
                      <button
                        type="button"
                        key={part}
                        aria-pressed={picked.part === part}
                        title={
                          more.length ? `Also ${more.join(", ")}` : undefined
                        }
                        onClick={() => {
                          setPicked({ ...picked, part })
                          goTo(token, part)
                        }}
                      >
                        <span
                          className="te-inspect-swatch"
                          style={{ background: color }}
                        />
                        <span className="te-inspect-part">
                          {partNames[part]}
                        </span>
                        <code>{token}</code>
                        <span className="te-inspect-source">
                          {from
                            ? from.name === token
                              ? ""
                              : `→ ${from.name}`
                            : project.overrides[token as DesignToken]
                              ? "custom value"
                              : "inherited"}
                        </span>
                      </button>
                    )
                  },
                )}
              </fieldset>
            )}
          </div>
          <div className="te-preview-links">
            {[
              "background",
              "theme",
              "step",
              "step-ring",
              "grid-dot",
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
      {picking && pickingColor && (
        <ColorPicker
          name={pickingColor.name}
          color={pickingColor}
          original={picking.original}
          anchor={picking.anchor}
          onStart={beginGesture}
          onChange={(next) => moveColor(pickingColor.id, next)}
          onEnd={endGesture}
          onRestore={() => {
            // its followers too, which may not come back by moving it alone
            const was = new Map(
              picking.palette.map((color) => [color.id, color]),
            )
            change({
              ...project,
              palette: project.palette.map((color) => {
                const before = was.get(color.id)
                return before
                  ? { ...color, l: before.l, c: before.c, h: before.h }
                  : color
              }),
            })
          }}
          onClose={() => setPicking(null)}
        />
      )}
    </div>
  )
}
