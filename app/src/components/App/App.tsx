import { BROWSER_UI } from "../../platform/browserUI"
import RootStore from "../../stores/RootStore"
import { AppShell } from "./AppShell"

/** The browser app: the editor with the browser's store and audio UI. */
export function App({ rootStore }: { rootStore: RootStore }) {
  return <AppShell rootStore={rootStore} ui={BROWSER_UI} />
}
