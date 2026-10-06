import { useEffect } from "react"
import { useFileActions } from "../actions/file"
import { useSelectionActions } from "../actions/selection"
import { useStores } from "./useStores"

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  ["INPUT", "SELECT", "TEXTAREA"].includes(target.tagName)

// Text selected on the page is the browser's to copy — unless a control,
// a step say, has taken the focus since: clicking a step leaves the text
// selected, but it is the step that is meant.
const copyingText = () => {
  const selection = window.getSelection()
  if (!selection || selection.isCollapsed) {
    return false
  }
  const focused = document.activeElement
  return (
    focused === null ||
    focused === document.body ||
    focused.contains(selection.anchorNode)
  )
}

// Ctrl/Cmd+Z undoes, Ctrl/Cmd+Shift+Z or Ctrl+Y redoes, Ctrl/Cmd+C and V
// copy and paste the selected steps, as the step menu's Copy and Paste do.
export function useKeyboardShortcuts() {
  const { history } = useStores()
  const { open, save, saveAs } = useFileActions()
  const selection = useSelectionActions()

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTyping(event.target) || !(event.ctrlKey || event.metaKey)) {
        return
      }
      const copy = event.code === "KeyC" && !event.shiftKey
      const pasting = event.code === "KeyV" && !event.shiftKey
      if (copy && copyingText()) {
        return
      }
      if (copy) {
        event.preventDefault()
        selection.copy()
        return
      }
      if (pasting) {
        event.preventDefault()
        selection.paste()
        return
      }
      const redo =
        event.code === "KeyY" || (event.code === "KeyZ" && event.shiftKey)
      if (redo) {
        event.preventDefault()
        history.redo()
      } else if (event.code === "KeyZ") {
        event.preventDefault()
        history.undo()
      } else if (event.code === "KeyS") {
        event.preventDefault()
        void (event.shiftKey ? saveAs() : save())
      } else if (event.code === "KeyO") {
        event.preventDefault()
        void open()
      }
    }

    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [history, open, save, saveAs, selection])
}
