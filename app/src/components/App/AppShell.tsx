import React, { ReactNode } from "react"
import { StoreContext } from "../../hooks/useStores"
import { PlatformUI, PlatformUIContext } from "../../platform/PlatformUI"
import type { AppStore } from "../../stores/AppStore"
import { ThemeProvider } from "../../theme/ThemeProvider"
import { RootView } from "../RootView/RootView"
import { LocalizationProvider } from "./LocalizationProvider"

/**
 * The editor on any platform: its store and its UI slots handed in. The
 * browser's App and the plugin editor's entry each compose one; this module
 * imports neither composition. `view` replaces the sequencer inside the same
 * providers (the plugin's voice-output panel, #464).
 */
export function AppShell({
  rootStore,
  ui,
  view,
}: {
  rootStore: AppStore
  ui: PlatformUI
  view?: ReactNode
}) {
  return (
    <React.StrictMode>
      <StoreContext.Provider value={rootStore}>
        <PlatformUIContext.Provider value={ui}>
          <ThemeProvider>
            <LocalizationProvider>{view ?? <RootView />}</LocalizationProvider>
          </ThemeProvider>
        </PlatformUIContext.Provider>
      </StoreContext.Provider>
    </React.StrictMode>
  )
}
