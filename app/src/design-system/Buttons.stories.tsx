import type { Meta, StoryObj } from "@storybook/react-vite"
import CloseIcon from "mdi-react/CloseIcon"
import HeadphonesIcon from "mdi-react/HeadphonesIcon"
import PlayIcon from "mdi-react/PlayIcon"
import PlusIcon from "mdi-react/PlusIcon"
import RecordIcon from "mdi-react/RecordIcon"
import VolumeOffIcon from "mdi-react/VolumeOffIcon"
import { useState } from "react"
import { useArgs } from "storybook/preview-api"
import { expect, fn, userEvent, within } from "storybook/test"
import {
  Button,
  ButtonGroup,
  IconButton,
  IconToggleButton,
  ToolbarButton,
} from "../components/ui/Button"
import { StoryLayout } from "./StoryLayout"
import { ThemeScope } from "./ThemeScope"

const meta = {
  title: "Controls/Button",
  component: Button,
  tags: ["autodocs"],
  args: {
    children: "Add step",
    size: "md",
    primary: false,
    active: false,
    disabled: false,
    onClick: fn(),
  },
  argTypes: {
    primary: { control: "boolean" },
    active: { control: "boolean" },
    disabled: { control: "boolean" },
    children: { control: "text" },
    size: { control: "select", options: ["md", "sm", "field", "pill"] },
  },
  parameters: {
    docs: {
      description: {
        component:
          "The production Button. Palette defaults resolve at the component; --midiseq-button-* overrides can target a subtree or a single control. Native button props and refs are forwarded.",
      },
    },
  },
} satisfies Meta<typeof Button>
export default meta
type Story = StoryObj<typeof meta>

export const Playground: Story = {
  render: (args) => (
    <div className="ds-page">
      <Button {...args} />
    </div>
  ),
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole("button"))
    await expect(args.onClick).toHaveBeenCalled()
  },
}
export const Primary: Story = {
  args: { primary: true, children: "Export MIDI" },
}
export const Disabled: Story = {
  args: { disabled: true, children: "Export MIDI" },
}
export const ToggleButton: Story = {
  args: { children: "Solo" },
  render: function Render(args) {
    const [, updateArgs] = useArgs()
    return (
      <Button
        {...args}
        aria-pressed={args.active}
        onClick={() => updateArgs({ active: !args.active })}
      />
    )
  },
}
export const IconToggles: Story = {
  parameters: { controls: { disable: true } },
  render: function Render() {
    const [muted, setMuted] = useState(false)
    const [soloed, setSoloed] = useState(true)
    return (
      <StoryLayout
        title="Standalone icon toggles."
        description="Voice mute and solo use 16px icons in the same targets as other icon buttons. The background stays transparent, including on hover and when active. Color indicates the pressed state; keyboard focus keeps a visible outline."
      >
        <div className="ds-row">
          <IconToggleButton
            aria-label="Mute Voice 1"
            title="Mute"
            active={muted}
            onClick={() => setMuted(!muted)}
          >
            <VolumeOffIcon size={16} aria-hidden="true" />
          </IconToggleButton>
          <IconToggleButton
            aria-label="Solo Voice 1"
            title="Solo"
            active={soloed}
            onClick={() => setSoloed(!soloed)}
          >
            <HeadphonesIcon size={16} aria-hidden="true" />
          </IconToggleButton>
          <IconToggleButton aria-label="Mute Voice 2" disabled>
            <VolumeOffIcon size={16} aria-hidden="true" />
          </IconToggleButton>
          <IconToggleButton aria-label="Solo Voice 2" active disabled>
            <HeadphonesIcon size={16} aria-hidden="true" />
          </IconToggleButton>
        </div>
        <p>
          Mute: {muted ? "on" : "off"}. Solo: {soloed ? "on" : "off"}. The final
          pair shows disabled states.
        </p>
      </StoryLayout>
    )
  },
}

export const StateMatrix: Story = {
  render: () => (
    <StoryLayout
      title="Actions, at every scale."
      description="The same controls used in the sequencer. Hover and tab through the specimens to inspect interaction states."
    >
      <div className="ds-grid">
        {(["md", "sm", "field", "pill"] as const).map((size) => (
          <section className="ds-card" key={size}>
            <h2>{size}</h2>
            <div className="ds-row">
              <Button size={size}>Default</Button>
              <Button size={size} primary>
                Primary
              </Button>
              <Button size={size} active aria-pressed>
                Active
              </Button>
              <Button size={size} disabled>
                Disabled
              </Button>
            </div>
          </section>
        ))}
      </div>
      <section className="ds-section">
        <h2>Transport & grouped actions</h2>
        <div className="ds-row">
          <ToolbarButton active aria-pressed>
            <PlayIcon size={16} aria-hidden="true" />
            Play
          </ToolbarButton>
          <ToolbarButton accent="record" active aria-pressed>
            <RecordIcon size={16} aria-hidden="true" />
            Record
          </ToolbarButton>
          <ToolbarButton disabled>Undo</ToolbarButton>
          <IconButton aria-label="Add voice">
            <PlusIcon size={16} aria-hidden="true" />
          </IconButton>
          <IconButton bare aria-label="Close voice">
            <CloseIcon size={16} aria-hidden="true" />
          </IconButton>
          <ButtonGroup aria-label="Playback mode">
            <Button size="sm" active aria-pressed>
              Forward
            </Button>
            <Button size="sm">Reverse</Button>
            <Button size="sm" disabled>
              Random
            </Button>
          </ButtonGroup>
        </div>
      </section>
      <section className="ds-section">
        <h2>Local overrides</h2>
        <ThemeScope
          tokens={{
            "button-active-bg": "var(--midiseq-voice-0)",
            "button-active-fg": "var(--midiseq-on-surface)",
            radius: "12px",
          }}
          className="ds-card"
        >
          <div className="ds-row">
            <Button primary>Voice action</Button>
            <Button>Inherited neutral</Button>
            <ThemeScope
              tokens={{
                "button-active-bg": "var(--midiseq-green)",
                "button-active-fg": "var(--midiseq-background-dark)",
              }}
            >
              <Button primary>Nested override</Button>
            </ThemeScope>
          </div>
        </ThemeScope>
      </section>
    </StoryLayout>
  ),
}
