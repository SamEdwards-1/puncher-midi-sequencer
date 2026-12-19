import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, userEvent, within } from "storybook/test"
import { SequencerDemo } from "./SequencerDemo"

const meta = {
  title: "Sequencer/Workstation",
  component: SequencerDemo,
  argTypes: { size: { control: "select", options: [16, 32, 64] } },
  parameters: { workstation: true },
} satisfies Meta<typeof SequencerDemo>
export default meta
type Story = StoryObj<typeof meta>

export const Grid: Story = {}

export const FullGrid: Story = {
  name: "Grid · 64 steps",
  args: { size: 64 },
}

function radar(name: string): Story["play"] {
  return async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const tab = await canvas.findByRole("tab", { name })
    await userEvent.click(tab)
    await expect(tab).toHaveAttribute("aria-selected", "true")
  }
}

export const PitchClasses: Story = { play: radar("Pitch classes") }
export const Intervals: Story = { play: radar("Intervals") }
export const VoiceLeading: Story = { play: radar("Voice leading") }

export const ChordProgression: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const name = "Insert chord progression"
    await userEvent.click(await canvas.findByRole("button", { name }))
    await expect(
      await canvas.findByRole("dialog", { name }, { timeout: 5000 }),
    ).toBeVisible()
  },
}
