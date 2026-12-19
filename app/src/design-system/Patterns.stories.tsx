import type { Meta, StoryObj } from "@storybook/react-vite"
import { useState } from "react"
import { ExportMidiDialog } from "../components/FileMenu/ExportMidiDialog"
import { Button } from "../components/ui/Button"
import { patterned } from "./demoPattern"
import { SequencerStoryScope } from "./SequencerStoryScope"
import { StoryLayout } from "./StoryLayout"

const meta = { title: "Patterns/Disclosure & dialogs" } satisfies Meta
export default meta

function MidiExport({ step }: { step?: number }) {
  const [open, setOpen] = useState(true)
  return (
    <SequencerStoryScope patch={patterned}>
      <StoryLayout
        title={step === undefined ? "Export sequence" : "Export step"}
        description="Choose voices and controllers to include. Export downloads a MIDI file from the example patch."
      >
        <Button primary onClick={() => setOpen(true)}>
          Open export settings
        </Button>
      </StoryLayout>
      {open && <ExportMidiDialog step={step} onClose={() => setOpen(false)} />}
    </SequencerStoryScope>
  )
}

export const ExportSettings: StoryObj<typeof meta> = {
  render: () => <MidiExport />,
}

export const ExportStep: StoryObj<typeof meta> = {
  render: () => <MidiExport step={0} />,
}
