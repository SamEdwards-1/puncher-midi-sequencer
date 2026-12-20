import type { Meta, StoryObj } from "@storybook/react-vite"
import { FlipIcon } from "../components/SequenceGrid/FlipIcon"
import { StepAvatarIcon } from "../components/SequenceGrid/StepAvatarIcon"
import { SyncIcon } from "../components/SequenceGrid/SyncIcon"
import { PlayStepIcon } from "../components/TransportPanel/PlayStepIcon"
import { StopStepIcon } from "../components/TransportPanel/StopStepIcon"
import { IconButton, ToolbarButton } from "../components/ui/Button"
import { MaximizeIcon, MinimizeIcon } from "../components/ui/icons"
import * as mdi from "../components/ui/mdi"
import { RestIcon } from "../components/ui/RestIcon"
import { StoryLayout } from "./StoryLayout"

const icons = Object.entries({
  ...mdi,
  FlipIcon,
  SyncIcon,
  MaximizeIcon,
  MinimizeIcon,
  QuarterRestIcon: RestIcon,
  PlayStepIcon,
  StopStepIcon,
  StepAvatarIcon,
}).map(([key, Component]) => ({ name: key.replace(/Icon$/, ""), Component }))

function IconCatalog({ size, color }: { size: number; color: string }) {
  return (
    <StoryLayout
      title="Icons with a shared language."
      description="The app’s shared icons and custom transport, grid and window controls. The pixel avatar uses its own size and colors. Icon-only buttons provide their own accessible names."
    >
      <div className="ds-icon-grid">
        {icons.map(({ name, Component }) => (
          <div className="ds-card ds-icon-card" key={name}>
            <span
              aria-hidden="true"
              style={{ color: `var(--midiseq-${color})` }}
            >
              <Component size={size} />
            </span>
            <span>{name}</span>
          </div>
        ))}
      </div>
      <section className="ds-section">
        <h2>Control states</h2>
        <div className="ds-row">
          <IconButton aria-label="Add voice" title="Add voice">
            <mdi.PlusIcon size={16} aria-hidden="true" />
          </IconButton>
          <IconButton
            aria-label="Solo voice"
            title="Solo voice"
            active
            aria-pressed
          >
            <mdi.HeadphonesIcon size={16} aria-hidden="true" />
          </IconButton>
          <IconButton aria-label="Remove voice" title="Remove voice" disabled>
            <mdi.CloseIcon size={16} aria-hidden="true" />
          </IconButton>
          <ToolbarButton active>
            <mdi.PlayIcon size={16} aria-hidden="true" />
            Play
          </ToolbarButton>
          <ToolbarButton active accent="record">
            <mdi.RecordIcon size={16} aria-hidden="true" />
            Record
          </ToolbarButton>
        </div>
      </section>
      <section className="ds-section">
        <h2>Size scale</h2>
        <div className="ds-row">
          {[12, 16, 20, 24].map((px) => (
            <div key={px} className="ds-card ds-icon-card">
              <mdi.PlayIcon size={px} aria-hidden="true" />
              <span>{px} px</span>
            </div>
          ))}
        </div>
      </section>
    </StoryLayout>
  )
}

const meta = {
  title: "Foundations/Icons",
  component: IconCatalog,
  args: { size: 20, color: "fg" },
  argTypes: {
    size: { control: "select", options: [12, 16, 20, 24] },
    color: {
      control: "select",
      options: [
        "fg",
        "fg-secondary",
        "theme",
        "record",
        "envelope",
        "voice-0",
        "voice-1",
        "voice-2",
        "voice-3",
      ],
    },
  },
} satisfies Meta<typeof IconCatalog>
export default meta
export const Inventory: StoryObj<typeof meta> = {}
