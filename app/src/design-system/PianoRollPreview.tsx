import { useEffect } from "react"
import { EnvelopeEditor } from "../components/StepEditor/EnvelopeEditor"
import { Panel } from "../components/ui/Panel"
import { useRollView } from "../hooks/useSequencerView"

export function PianoRollPreview({
  visibleBeats = 4,
}: {
  visibleBeats?: number
}) {
  const [, setView] = useRollView()
  useEffect(() => {
    // Short examples zoom into a bar. Longer ones show a whole longer step.
    setView({ start: 0, end: Math.min(1, visibleBeats / 4) })
  }, [setView, visibleBeats])
  return (
    <Panel>
      <EnvelopeEditor step={0} />
    </Panel>
  )
}
