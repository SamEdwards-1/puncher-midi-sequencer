import type { Meta, StoryObj } from "@storybook/react-vite"
import { patterned } from "./demoPattern"
import { PianoRollPreview } from "./PianoRollPreview"
import { SequencerStoryScope } from "./SequencerStoryScope"
import { StoryLayout } from "./StoryLayout"

const meta = {
  title: "Sequencer/Piano roll",
  component: PianoRollPreview,
  args: { visibleBeats: 4 },
  argTypes: {
    visibleBeats: { control: "select", options: [64, 16, 4, 1, 0.5] },
  },
  render: ({ visibleBeats }) => {
    const pace =
      visibleBeats === 64 ? "16bar" : visibleBeats === 16 ? "4bar" : "1bar"
    return (
      <StoryLayout
        title="Piano roll"
        description="Drag the ruler to zoom or scroll. Select a voice to edit its velocities, or switch to a CC lane to draw a curve. Changing the step length resets the example."
      >
        <SequencerStoryScope
          key={pace}
          patch={(patch) => patterned({ ...patch, pace })}
        >
          <PianoRollPreview visibleBeats={visibleBeats} />
        </SequencerStoryScope>
      </StoryLayout>
    )
  },
} satisfies Meta<typeof PianoRollPreview>
export default meta
type Story = StoryObj<typeof meta>

export const OneBar: Story = {}
export const SixteenBars: Story = { args: { visibleBeats: 64 } }
export const OneBeat: Story = { args: { visibleBeats: 1 } }
