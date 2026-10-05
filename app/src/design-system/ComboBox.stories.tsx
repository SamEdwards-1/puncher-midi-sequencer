import type { Meta, StoryObj } from "@storybook/react-vite"
import { useArgs } from "storybook/preview-api"
import { expect, fn, userEvent, within } from "storybook/test"
import { ComboBox, type ComboBoxProps } from "../components/ui/ComboBox"
import { StoryLayout } from "./StoryLayout"

// Bind the production generic to string values so Storybook can describe its props.
function ParameterSelect(props: ComboBoxProps<string>) {
  return <ComboBox {...props} />
}

const meta = {
  title: "Controls/Parameter select",
  component: ParameterSelect,
  tags: ["autodocs"],
  args: {
    "aria-label": "Pace",
    value: "16th",
    disabled: false,
    onChange: fn(),
    options: [
      { value: "1bar", label: "1 Bar" },
      { value: "2nd", label: "Half" },
      { value: "4th", label: "Quarter" },
      { value: "8th", label: "8th" },
      { value: "16th", label: "16th" },
      { value: "32nd", label: "32nd" },
    ],
  },
  argTypes: { disabled: { control: "boolean" } },
  render: function Parameter(args) {
    const [, updateArgs] = useArgs()
    return (
      <StoryLayout
        title="Drag. Type. Choose."
        description="The sequencer’s split parameter control: drag the unfocused value vertically to step through options, click to type and filter, or use the separate arrow to open the list. Arrow keys navigate, Enter selects, and Escape cancels."
      >
        <div style={{ width: 240, maxWidth: "100%" }}>
          <ParameterSelect
            {...args}
            onChange={(value) => {
              updateArgs({ value })
              args.onChange(value)
            }}
          />
        </div>
      </StoryLayout>
    )
  },
} satisfies Meta<typeof ParameterSelect>
export default meta
type Story = StoryObj<typeof meta>

export const SplitControl: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const input = canvas.getByRole("combobox", { name: "Pace" })
    const arrow = canvasElement.querySelector<HTMLElement>(
      "[data-combobox-arrow]",
    )
    if (!arrow) throw new Error("The select needs its separate dropdown arrow")
    await userEvent.click(arrow)
    await userEvent.click(canvas.getByRole("option", { name: "8th" }))
    await expect(input).toHaveValue("8th")
    await userEvent.clear(input)
    await userEvent.type(input, "Quarter{Enter}")
    await expect(input).toHaveValue("Quarter")
  },
}
export const Disabled: Story = { args: { disabled: true } }
