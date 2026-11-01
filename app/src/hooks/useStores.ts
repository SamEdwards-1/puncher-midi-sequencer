import { createContext, useContext } from "react"
import type { AppStore } from "../stores/AppStore"

// the store of whichever composition is running: the browser's RootStore or
// the plugin editor's (see platform/Platform.ts)
export const StoreContext = createContext<AppStore>(
  null as unknown as AppStore, // never use default value
)
export const useStores = () => useContext(StoreContext)
