import type { Meta, StoryObj } from "@storybook/react-vite"
import HandBackRightIcon from "mdi-react/HandBackRightIcon"
import InformationOutlineIcon from "mdi-react/InformationOutlineIcon"
import PencilIcon from "mdi-react/PencilIcon"
import { expect, userEvent, within } from "storybook/test"
import { Button, IconButton } from "../components/ui/Button"
import { Tooltip } from "../components/ui/Tooltip"
import { StoryLayout } from "./StoryLayout"

const meta = {
  title: "Patterns/Context tooltips",
} satisfies Meta
export default meta
export const Controls: StoryObj<typeof meta> = {
  render: () => (
    <StoryLayout
      title="Help at the point of use."
      description="Hover or focus a control to see contextual help. Tooltips supplement an accessible label, stay within the theme, and dismiss with Escape. They contain information; actions belong in menus or popovers."
    >
      <div className="ds-card ds-row" style={{ minHeight: 150 }}>
        <Tooltip content="Draw envelope values across the grid. Shortcut: B.">
          <IconButton aria-label="Draw envelope">
            <PencilIcon size={18} aria-hidden="true" />
          </IconButton>
        </Tooltip>
        <Tooltip content="Keep the sequencer on this step while the voices continue. Shortcut: H.">
          <Button>
            <HandBackRightIcon size={16} aria-hidden="true" />
            Hold
          </Button>
        </Tooltip>
        <Tooltip content="Active modulation uses the envelope accent. Drag the slider to edit its value.">
          <IconButton aria-label="About modulation">
            <InformationOutlineIcon size={18} aria-hidden="true" />
          </IconButton>
        </Tooltip>
      </div>
      <section className="ds-section">
        <h2>Context labels in the editor</h2>
        <p>
          The piano-roll envelope editor also displays note and velocity value
          labels directly beside the hovered point. Its full working section
          shows these alongside the CC point menus. Existing native title hints
          remain in the app; this themed tooltip is available for controls that
          need richer help.
        </p>
      </section>
    </StoryLayout>
  ),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await userEvent.tab()
    await expect(c.getByRole("tooltip")).toBeVisible()
    await userEvent.keyboard("{Escape}")
    await expect(c.queryByRole("tooltip")).not.toBeInTheDocument()
  },
}
