// The studio's "From VS Code" dialog: paste a VS Code color theme's JSON
// (comments and trailing commas welcome, as VS Code writes it) and Convert
// makes it the draft, converted as `npm run theme` converts one
// (fromVSCodeProject.ts), and closes so the preview shows the result.

import { type ClipboardEvent, useEffect, useRef, useState } from "react"
import { themePresets } from "../design-system/presets"
import { builtInPalettes, type ThemeKind } from "../theme/fromVSCode"
import layout from "../theme/layout.css?raw"
import { nameFromClaude } from "./claudeFix"
import { projectFromVSCode } from "./fromVSCodeProject"
import type { Project } from "./model"

const bases = builtInPalettes(layout)
const defaults = (type: ThemeKind) =>
  (themePresets.find((preset) => preset.type === type) ?? themePresets[0])
    .tokens

// A paste goes into the text as a plain string, not through the browser's
// editing: Chromium inserts a theme-sized paste (10–20 kB) into a textarea
// in about half a second, freezing the page, where setting the value takes
// a few milliseconds. The cost is that Ctrl+Z in the box doesn't undo it.
const pasteInto = (
  event: ClipboardEvent<HTMLTextAreaElement>,
  set: (text: string) => void,
) => {
  const pasted = event.clipboardData.getData("text/plain")
  if (!pasted) return
  event.preventDefault()
  const box = event.currentTarget
  const { selectionStart: start, selectionEnd: end, value } = box
  set(value.slice(0, start) + pasted + value.slice(end))
  requestAnimationFrame(() =>
    box.setSelectionRange(start + pasted.length, start + pasted.length),
  )
}

export function VSCodeImport({
  open,
  onClose,
  onConvert,
  onNamed,
}: {
  open: boolean
  onClose: () => void
  onConvert: (project: Project, notes: string[]) => void
  // a name from Claude for a theme that came without one, a moment after
  // the conversion; the draft may have moved on by then
  onNamed: (name: string) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [text, setText] = useState("")
  const [type, setType] = useState<ThemeKind | "">("")
  const [error, setError] = useState("")
  useEffect(() => {
    const element = dialog.current
    if (!element) return
    if (open && !element.open) {
      setError("")
      element.showModal()
    } else if (!open && element.open) element.close()
  }, [open])

  const convert = () => {
    if (!text.trim()) return
    try {
      const { project, notes, named } = projectFromVSCode(
        text,
        bases,
        defaults,
        type || undefined,
      )
      setError("")
      onConvert(project, notes)
      onClose()
      if (!named)
        nameFromClaude(project).then((name) => {
          if (name) onNamed(name)
        })
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Unable to convert this.",
      )
    }
  }

  return (
    <dialog
      ref={dialog}
      className="te-vscode"
      aria-labelledby="te-vscode-title"
      onClose={onClose}
    >
      <h2 id="te-vscode-title">Convert a VS Code theme</h2>
      <p>
        Paste the theme's <code>*-color-theme.json</code>, or what{" "}
        <em>Developer: Generate Color Theme From Current Settings</em> writes
        out. It replaces the draft; Undo brings the draft back.
      </p>
      <textarea
        aria-label="VS Code theme JSON"
        value={text}
        spellCheck={false}
        autoComplete="off"
        placeholder={
          '{\n  "name": "…",\n  "type": "dark",\n  "colors": { … },\n  "tokenColors": [ … ]\n}'
        }
        onPaste={(event) => pasteInto(event, setText)}
        onChange={(event) => {
          setText(event.target.value)
          setError("")
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
            event.preventDefault()
            convert()
          }
        }}
      />
      {error && (
        <p className="te-vscode-error" role="alert">
          {error}
        </p>
      )}
      <div className="te-vscode-actions">
        <label>
          Appearance
          <select
            value={type}
            onChange={(event) => setType(event.target.value as ThemeKind | "")}
          >
            <option value="">As the theme says</option>
            <option value="dark">Dark</option>
            <option value="light">Light</option>
          </select>
        </label>
        <button type="button" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="te-primary"
          disabled={!text.trim()}
          onClick={convert}
          title="Ctrl+Enter"
        >
          Convert
        </button>
      </div>
    </dialog>
  )
}
