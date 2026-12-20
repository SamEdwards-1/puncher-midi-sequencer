import type { Meta, StoryObj } from "@storybook/react-vite"
import { MotionDetail } from "./MotionDetail"

const meta = {
  title: "Sequencer/Voice leading",
  component: MotionDetail,
  args: {
    steps: [
      [45, 55, 60, 64],
      [52, 55, 59, 62],
      [41, 52, 57, 60],
    ],
    selected: 1,
  },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 600, padding: 16 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof MotionDetail>
export default meta
type Story = StoryObj<typeof meta>
export const Movement: Story = {}
export const Tension: Story = { args: { tension: true } }
export const Draft: Story = {
  args: {
    steps: [
      [45, 55, 60, 64],
      [52, 55, 59, 63],
      [41, 52, 57, 60],
    ],
  },
}
export const Jump: Story = { args: { destination: 0 } }
export const Continuity: Story = {
  args: {
    steps: [
      [48, 55, 60, 64],
      [45, 55, 60, 64],
      [53, 57, 60],
    ],
    continuity: true,
  },
}
export const MissingSide: Story = { args: { steps: [[60], [62], []] } }
export const SingleStep: Story = { args: { steps: [[60]], selected: 0 } }
