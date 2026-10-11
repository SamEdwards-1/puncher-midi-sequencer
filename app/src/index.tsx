import { configure } from "mobx"
import { createRoot } from "react-dom/client"
import { App } from "./components/App/App"
import { trackUncaughtErrors } from "./services/analytics"
import RootStore from "./stores/RootStore"
import "./styles.css"
import { uiFontReady } from "./uiFontReady"

configure({
  enforceActions: "never",
})

trackUncaughtErrors(window)

const rootStore = new RootStore()
rootStore.init()

// a handle for poking at the app from the console while developing
if (import.meta.env.DEV) {
  ;(window as unknown as { midiseq: RootStore }).midiseq = rootStore
}

const container = document.querySelector("#root")
if (container === null) {
  throw new Error("#root element not found")
}
uiFontReady().then(() =>
  createRoot(container).render(<App rootStore={rootStore} />),
)
