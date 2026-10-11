import type { Meta, StoryObj } from "@storybook/react-vite"
import { PianoRollPreview } from "./PianoRollPreview"
import { StoryLayout } from "./StoryLayout"

const meta = {
  title: "Sequencer/Piano roll",
  component: PianoRollPreview,
  args: { visibleBeats: 4 },
  argTypes: {
    visibleBeats: { control: "select", options: [64, 16, 4, 1, 0.5] },
  },
  render: (args) => (
    <StoryLayout
      title="Time, in readable groups."
      description="Alternating column tint follows the production sequencer’s zoom rule: bars at a distance, beats and subdivisions up close. Resize the preview or change visible beats to see the grouping adapt. Notes default to 25% opacity; roll-note-opacity can override this independently of voice colors. The app’s roll draws every voice’s notes in full colour."
    >
      <PianoRollPreview {...args} />
    </StoryLayout>
  ),
} satisfies Meta<typeof PianoRollPreview>
export default meta
type Story = StoryObj<typeof meta>

export const OneBar: Story = {}
export const SixteenBars: Story = { args: { visibleBeats: 64 } }
export const OneBeat: Story = { args: { visibleBeats: 1 } }
