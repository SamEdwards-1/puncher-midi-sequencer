import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, userEvent, within } from "storybook/test"
import { SequencerDemo } from "../../../../design-system/SequencerDemo"

const meta = {
  title: "Sequencer/Voicing",
  component: SequencerDemo,
  parameters: { workstation: true },
} satisfies Meta<typeof SequencerDemo>
export default meta
type Story = StoryObj<typeof meta>
export const Spread: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(await canvas.findByRole("tab", { name: "Voicing" }))
    await expect(
      canvas.getByRole("button", { name: "Spread" }),
    ).toHaveAttribute("aria-pressed", "true")
  },
}
export const TopLine: Story = {
  args: { size: 32 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(await canvas.findByRole("tab", { name: "Voicing" }))
    await userEvent.click(canvas.getByRole("button", { name: "Top line" }))
    await expect(canvas.getByRole("region", { name: "Top line" })).toBeVisible()
  },
}
