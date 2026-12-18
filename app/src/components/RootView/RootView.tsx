import { FC, useEffect } from "react"
import { ThemeScope } from "../../design-system/ThemeScope"
import { useSelectedVoiceSync } from "../../hooks/useActions"
import { useKeyboardShortcuts } from "../../hooks/useKeyboardShortcuts"
import { useScrollingMark } from "../../hooks/useScrollingMark"
import { useStores } from "../../hooks/useStores"
import { useWebMCP } from "../../hooks/useWebMCP"
import { SequencerEditor } from "../SequencerEditor/SequencerEditor"
import { SequencerProvider } from "../SequencerEditor/SequencerProvider"

// Standalone shell. Inside Signal, the provider + editor pair becomes a route.
export const RootView: FC = () => {
  const { autoSave } = useStores()
  useKeyboardShortcuts()
  useScrollingMark()
  useSelectedVoiceSync()
  useWebMCP()

  useEffect(() => {
    if (!autoSave) return
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      // A previous snapshot may have been cleared or replaced by another tab.
      // Only interrupt navigation if we cannot preserve the current patch.
      if (!autoSave.save({ force: true })) event.preventDefault()
    }
    window.addEventListener("beforeunload", onBeforeUnload)
    return () => window.removeEventListener("beforeunload", onBeforeUnload)
  }, [autoSave])

  // The stylesheet scopes its own resets to midiseq, so they stop at the
  // sequencer and leave a host page's elements alone.
  return (
    <ThemeScope className="flex h-full flex-col overflow-hidden">
      <SequencerProvider>
        <SequencerEditor />
      </SequencerProvider>
    </ThemeScope>
  )
}
