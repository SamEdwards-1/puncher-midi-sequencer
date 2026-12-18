import type { Meta, StoryObj } from "@storybook/react-vite"
import { useState } from "react"
import { Accordion } from "../components/ui/Accordion"
import { Button } from "../components/ui/Button"
import { Checkbox } from "../components/ui/Checkbox"
import { Dialog } from "../components/ui/Dialog"
import { StoryLayout } from "./StoryLayout"

const meta = { title: "Patterns/Disclosure & dialogs" } satisfies Meta
export default meta
export const ExportSettings: StoryObj<typeof meta> = {
  render: function Settings() {
    const [dialog, setDialog] = useState(false)
    const [advanced, setAdvanced] = useState(false)
    const [clock, setClock] = useState(true)
    return (
      <StoryLayout
        title="Room for the details."
        description="Disclosure keeps secondary settings nearby. Dialog and accordion colors inherit the surrounding theme scope."
      >
        <Button primary onClick={() => setDialog(true)}>
          Open export settings
        </Button>
        {dialog && (
          <Dialog
            feature="midi_export"
            title="Export MIDI"
            closeLabel="Close"
            onClose={() => setDialog(false)}
            narrow
          >
            <div style={{ width: "100%" }}>
              <p className="ds-muted">
                A visual specimen of the app’s export controls.
              </p>
              <Accordion
                label="Advanced settings"
                summary="MIDI timing"
                open={advanced}
                onOpen={setAdvanced}
              >
                <Checkbox
                  label="Include MIDI clock"
                  checked={clock}
                  onChange={setClock}
                />
              </Accordion>
            </div>
          </Dialog>
        )}
      </StoryLayout>
    )
  },
}
