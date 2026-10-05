import type { Meta, StoryObj } from "@storybook/react-vite"
import { useEffect } from "react"
import { expect, userEvent, within } from "storybook/test"
import { EnvelopeEditor } from "../components/StepEditor/EnvelopeEditor"
import { Panel } from "../components/ui/Panel"
import { type EnvelopeLane, useSelectedLane } from "../hooks/useSequencerView"
import { SequencerStoryScope } from "./SequencerStoryScope"
import { StoryLayout } from "./StoryLayout"

function Editor({ lane }: { lane: "velocity" | "ramps" | "steps" }) {
  const [, setLane] = useSelectedLane()
  useEffect(() => {
    const selected: EnvelopeLane =
      lane === "velocity"
        ? { kind: "velocity", voice: 0 }
        : { kind: "cc", cc: lane === "ramps" ? 74 : 1, channel: 1 }
    setLane(selected)
  }, [lane, setLane])
  return (
    <Panel>
      <EnvelopeEditor step={0} />
    </Panel>
  )
}

const meta = {
  title: "Sequencer/Piano roll envelope editor",
  args: { lane: "velocity" as "velocity" | "ramps" | "steps" },
  argTypes: {
    lane: { control: "select", options: ["velocity", "ramps", "steps"] },
  },
  render: ({ lane }) => (
    <StoryLayout
      title="Velocity and controller envelopes."
      description="The sequencer’s working editor: velocity lollipops, CC points, stepped and ramped curves, note highlights, zoom-aware column bands and lane colors. Edits stay in this story."
    >
      <SequencerStoryScope>
        <Editor lane={lane} />
      </SequencerStoryScope>
      <section className="ds-section">
        <h2>Editing and context</h2>
        <p>
          Switch the Velocity and CC tabs to change lanes. Drag velocity handles
          or CC points; use Draw to sketch values and Erase to remove CC points.
          Steps holds a value; Ramps interpolates between points. Grid controls
          snapping.
        </p>
        <p>
          Drag the ruler upward to zoom in, downward to zoom out, or sideways to
          scroll. Hover notes and points for their contextual value labels.
          Right-click a point for its options; the CC values menu copies, pastes
          or clears a lane.
        </p>
        <p>
          Velocity lanes dim background notes to 25% and other voices’ velocity
          handles to 35%. The active voice uses its own color; ordinary CC
          curves use the envelope accent.
        </p>
      </section>
    </StoryLayout>
  ),
} satisfies Meta<{ lane: "velocity" | "ramps" | "steps" }>
export default meta
type Story = StoryObj<typeof meta>
export const Velocity: Story = {}
export const CCRamps: Story = {
  args: { lane: "ramps" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(
      await canvas.findByRole("tab", { name: "CC 74" }),
    ).toHaveAttribute("aria-selected", "true")
    await userEvent.click(canvas.getByRole("button", { name: "CC values" }))
    await expect(canvas.getByRole("menu", { name: "CC values" })).toBeVisible()
    await userEvent.keyboard("{Escape}")
    await expect(
      canvas.queryByRole("menu", { name: "CC values" }),
    ).not.toBeInTheDocument()
  },
}
export const CCSteps: Story = { args: { lane: "steps" } }
