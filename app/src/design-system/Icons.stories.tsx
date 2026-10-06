import type { Meta, StoryObj } from "@storybook/react-vite"
import AlertIcon from "mdi-react/AlertIcon"
import ArrowCollapseDownIcon from "mdi-react/ArrowCollapseDownIcon"
import ArrowExpandUpIcon from "mdi-react/ArrowExpandUpIcon"
import AutoFixIcon from "mdi-react/AutoFixIcon"
import CheckIcon from "mdi-react/CheckIcon"
import ChevronDownIcon from "mdi-react/ChevronDownIcon"
import ChevronRightIcon from "mdi-react/ChevronRightIcon"
import ChevronUpIcon from "mdi-react/ChevronUpIcon"
import CloseIcon from "mdi-react/CloseIcon"
import CogIcon from "mdi-react/CogIcon"
import CogOutlineIcon from "mdi-react/CogOutlineIcon"
import CrosshairsGpsIcon from "mdi-react/CrosshairsGpsIcon"
import CursorDefaultOutlineIcon from "mdi-react/CursorDefaultOutlineIcon"
import DeleteOutlineIcon from "mdi-react/DeleteOutlineIcon"
import DotsVerticalIcon from "mdi-react/DotsVerticalIcon"
import EraserIcon from "mdi-react/EraserIcon"
import HandBackRightIcon from "mdi-react/HandBackRightIcon"
import HeadphonesIcon from "mdi-react/HeadphonesIcon"
import InformationOutlineIcon from "mdi-react/InformationOutlineIcon"
import MinusIcon from "mdi-react/MinusIcon"
import MusicNoteIcon from "mdi-react/MusicNoteIcon"
import PauseIcon from "mdi-react/PauseIcon"
import PencilIcon from "mdi-react/PencilIcon"
import PlayIcon from "mdi-react/PlayIcon"
import PlusIcon from "mdi-react/PlusIcon"
import RecordIcon from "mdi-react/RecordIcon"
import SlopeUphillIcon from "mdi-react/SlopeUphillIcon"
import SquareWaveIcon from "mdi-react/SquareWaveIcon"
import StopIcon from "mdi-react/StopIcon"
import SwapVerticalIcon from "mdi-react/SwapVerticalIcon"
import VolumeHighIcon from "mdi-react/VolumeHighIcon"
import VolumeOffIcon from "mdi-react/VolumeOffIcon"
import { FlipIcon } from "../components/SequenceGrid/FlipIcon"
import { SyncIcon } from "../components/SequenceGrid/SyncIcon"
import { IconButton, ToolbarButton } from "../components/ui/Button"
import { MaximizeIcon, MinimizeIcon } from "../components/ui/icons"
import { RestIcon } from "../components/ui/RestIcon"
import { StoryLayout } from "./StoryLayout"

const icons = [
  { name: "Alert", Component: AlertIcon },
  { name: "ArrowCollapseDown", Component: ArrowCollapseDownIcon },
  { name: "ArrowExpandUp", Component: ArrowExpandUpIcon },
  { name: "AutoFix", Component: AutoFixIcon },
  { name: "Check", Component: CheckIcon },
  { name: "ChevronDown", Component: ChevronDownIcon },
  { name: "ChevronRight", Component: ChevronRightIcon },
  { name: "ChevronUp", Component: ChevronUpIcon },
  { name: "Close", Component: CloseIcon },
  { name: "Cog", Component: CogIcon },
  { name: "CogOutline", Component: CogOutlineIcon },
  { name: "CrosshairsGps", Component: CrosshairsGpsIcon },
  { name: "CursorDefaultOutline", Component: CursorDefaultOutlineIcon },
  { name: "DeleteOutline", Component: DeleteOutlineIcon },
  { name: "DotsVertical", Component: DotsVerticalIcon },
  { name: "Eraser", Component: EraserIcon },
  { name: "HandBackRight", Component: HandBackRightIcon },
  { name: "Headphones", Component: HeadphonesIcon },
  { name: "InformationOutline", Component: InformationOutlineIcon },
  { name: "Minus", Component: MinusIcon },
  { name: "MusicNote", Component: MusicNoteIcon },
  { name: "Pause", Component: PauseIcon },
  { name: "Pencil", Component: PencilIcon },
  { name: "Play", Component: PlayIcon },
  { name: "Plus", Component: PlusIcon },
  { name: "Record", Component: RecordIcon },
  { name: "SlopeUphill", Component: SlopeUphillIcon },
  { name: "SquareWave", Component: SquareWaveIcon },
  { name: "Stop", Component: StopIcon },
  { name: "SwapVertical", Component: SwapVerticalIcon },
  { name: "Sync", Component: SyncIcon },
  { name: "VolumeHigh", Component: VolumeHighIcon },
  { name: "VolumeOff", Component: VolumeOffIcon },
  { name: "Flip", Component: FlipIcon },
  { name: "Maximize", Component: MaximizeIcon },
  { name: "Minimize", Component: MinimizeIcon },
  { name: "QuarterRest", Component: RestIcon },
]

function IconCatalog({ size, color }: { size: number; color: string }) {
  return (
    <StoryLayout
      title="Icons with a shared language."
      description="The sequencer’s actual MDI icons and custom Sync, Flip, Maximize, Minimize and QuarterRest glyphs. Sync shows two aligned pulse trains: the selected voice follows the sequencer’s beat. Each uses a 24-unit viewBox, scales to the control, and inherits its foreground color. Labeled buttons hide decorative icons from assistive technology; icon-only actions name the button."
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
            <PlusIcon size={16} aria-hidden="true" />
          </IconButton>
          <IconButton
            aria-label="Solo voice"
            title="Solo voice"
            active
            aria-pressed
          >
            <HeadphonesIcon size={16} aria-hidden="true" />
          </IconButton>
          <IconButton aria-label="Remove voice" title="Remove voice" disabled>
            <CloseIcon size={16} aria-hidden="true" />
          </IconButton>
          <ToolbarButton active>
            <PlayIcon size={16} aria-hidden="true" />
            Play
          </ToolbarButton>
          <ToolbarButton active accent="record">
            <RecordIcon size={16} aria-hidden="true" />
            Record
          </ToolbarButton>
        </div>
      </section>
      <section className="ds-section">
        <h2>Size scale</h2>
        <div className="ds-row">
          {[12, 16, 20, 24].map((px) => (
            <div key={px} className="ds-card ds-icon-card">
              <PlayIcon size={px} aria-hidden="true" />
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
