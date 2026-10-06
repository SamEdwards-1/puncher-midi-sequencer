import type { Meta, StoryObj } from "@storybook/react-vite"
import { useArgs } from "storybook/preview-api"
import { Field, Fields } from "../components/ui/Field"
import { Slider } from "../components/ui/Slider"
import { StoryLayout } from "./StoryLayout"

const meta = {
  title: "Controls/Slider",
  component: Slider,
  tags: ["autodocs"],
  args: {
    "aria-label": "Velocity",
    min: 0,
    max: 127,
    value: 96,
    disabled: false,
  },
  argTypes: {
    value: { control: { type: "range", min: 0, max: 127 } },
    disabled: { control: "boolean" },
  },
  render: function Control(args) {
    const [, updateArgs] = useArgs()
    return (
      <div style={{ maxWidth: 320 }}>
        <Slider
          {...args}
          onChange={(event) =>
            updateArgs({ value: Number(event.target.value) })
          }
        />
      </div>
    )
  },
} satisfies Meta<typeof Slider>
export default meta
type Story = StoryObj<typeof meta>

export const Playground: Story = {}
export const Disabled: Story = { args: { disabled: true } }
export const SharedAppearance: Story = {
  render: () => (
    <StoryLayout
      title="One range control."
      description="Velocity and modulation share the same track, thumb shape, focus and disabled styling. During active playback modulation, both the track and thumb use the envelope accent color, as shown below."
    >
      <div className="ds-card" style={{ maxWidth: 360 }}>
        <Fields>
          <Field label="Velocity">
            <Slider min={0} max={127} defaultValue={80} />
          </Field>
          <Field label="Modulation">
            <Slider min={0} max={127} defaultValue={80} />
          </Field>
          <Field label="Active modulation" live>
            <Slider min={0} max={127} defaultValue={80} />
          </Field>
          <Field label="Disabled">
            <Slider min={0} max={127} defaultValue={80} disabled />
          </Field>
        </Fields>
      </div>
    </StoryLayout>
  ),
}
