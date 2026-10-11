import { createRoot } from "react-dom/client"
import "../styles.css"
import "../design-system/stories.css"
import "./theme-editor.css"
import { uiFontReady } from "../uiFontReady"
import { ThemeEditor } from "./ThemeEditor"

const container = document.getElementById("root")
if (container) {
  uiFontReady().then(() => createRoot(container).render(<ThemeEditor />))
}
