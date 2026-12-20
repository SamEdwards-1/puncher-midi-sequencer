import { SequencerEditor } from "../components/SequencerEditor/SequencerEditor"
import { SequencerProvider } from "../components/SequencerEditor/SequencerProvider"
import { useSelectedVoiceSync } from "../hooks/useActions"
import { useScrollingMark } from "../hooks/useScrollingMark"
import { SequencerStoryScope } from "./SequencerStoryScope"

function Editor() {
  useSelectedVoiceSync()
  useScrollingMark()
  return (
    <SequencerProvider>
      <SequencerEditor />
    </SequencerProvider>
  )
}

export function SequencerDemo({ size }: { size?: number }) {
  return (
    <SequencerStoryScope
      key={size}
      playback
      patch={size === undefined ? undefined : (patch) => ({ ...patch, size })}
    >
      <div className="ds-workstation flex flex-col overflow-hidden">
        <Editor />
      </div>
    </SequencerStoryScope>
  )
}
