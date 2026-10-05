import type { Meta, StoryObj } from "@storybook/react-vite"
import { useState } from "react"
import { expect, userEvent, within } from "storybook/test"
import { usePatchEditor } from "../actions/patch"
import { ModulationButton } from "../components/Modulation/ModulationButton"
import { Button } from "../components/ui/Button"
import { Field, Fields } from "../components/ui/Field"
import {
  ContextMenu,
  MenuBarMenu,
  MenuDivider,
  MenuGroup,
  MenuItem,
  menuPoint,
  type Point,
} from "../components/ui/Menu"
import { Slider } from "../components/ui/Slider"
import { usePatchSelector } from "../hooks/usePatch"
import { SequencerStoryScope } from "./SequencerStoryScope"
import { StoryLayout } from "./StoryLayout"

const meta = { title: "Patterns/Popover menus" } satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

function LengthControl() {
  const length = usePatchSelector((patch) => patch.voices[0].length, [])
  const { editVoice } = usePatchEditor()
  return (
    <Fields>
      <Field
        label="Length"
        aside={
          <ModulationButton
            target={{ kind: "voice", voice: 0, setting: "length" }}
            className="opacity-100"
          />
        }
      >
        <Slider
          aria-label="Length"
          min={10}
          max={100}
          step={5}
          value={Math.round(length * 100)}
          onChange={(event) =>
            editVoice(
              0,
              { length: Number(event.target.value) / 100 },
              "story-length",
            )
          }
        />
      </Field>
    </Fields>
  )
}
export const ContextAndMenuBar: Story = {
  render: function Menus() {
    const [at, setAt] = useState<Point | null>(null)
    const [action, setAction] = useState("No action selected")
    const items = (close: () => void) => (
      <>
        <MenuGroup label="Step 4">
          <MenuItem
            close={close}
            onSelect={() => setAction("Copied step 4")}
            shortcut="Ctrl+C"
          >
            Copy step
          </MenuItem>
          <MenuItem
            close={close}
            onSelect={() => {}}
            disabled
            shortcut="Ctrl+V"
          >
            Paste step
          </MenuItem>
        </MenuGroup>
        <MenuDivider />
        <MenuItem
          close={close}
          onSelect={() => setAction("Inserted an empty step")}
        >
          Insert empty step
        </MenuItem>
        <MenuItem
          close={close}
          onSelect={() => setAction("Cleared example step")}
        >
          Clear step
        </MenuItem>
      </>
    )
    return (
      <StoryLayout
        title="Actions in context."
        description="Production menu surfaces, grouped actions, shortcuts and disabled items. Open with the button or right-click it. Arrow keys navigate the context menu; Escape, outside clicks and scrolling dismiss it and restore focus."
      >
        <div className="ds-card ds-row" style={{ minHeight: 130 }}>
          <Button
            aria-haspopup="menu"
            aria-expanded={at !== null}
            onClick={(e) => {
              const b = e.currentTarget.getBoundingClientRect()
              setAt({ x: b.left, y: b.bottom + 6 })
            }}
            onContextMenu={(e) => {
              e.preventDefault()
              setAt(menuPoint(e))
            }}
          >
            Step actions
          </Button>
          <MenuBarMenu label="Edit">{items}</MenuBarMenu>
          <output aria-live="polite">{action}</output>
        </div>
        {at && (
          <ContextMenu label="Step actions" at={at} onClose={() => setAt(null)}>
            {items}
          </ContextMenu>
        )}
      </StoryLayout>
    )
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement)
    await userEvent.click(c.getByRole("button", { name: "Step actions" }))
    await expect(c.getByRole("menu", { name: "Step actions" })).toBeVisible()
    await expect(c.getByRole("button", { name: "Paste step" })).toBeDisabled()
    await userEvent.click(c.getByRole("button", { name: "Copy step" }))
    await expect(c.getByText("Copied step 4")).toBeVisible()
    await expect(c.queryByRole("menu")).not.toBeInTheDocument()
  },
}
export const Modulation: Story = {
  render: () => (
    <StoryLayout
      title="Modulation beside its parameter."
      description="The production gear opens a parameter popover with its CC number and range. Use Modulate to bind it, then edit or remove the assignment. This example has its own temporary sequencer state."
    >
      <SequencerStoryScope>
        <div className="ds-card" style={{ maxWidth: 440, minHeight: 120 }}>
          <LengthControl />
        </div>
      </SequencerStoryScope>
    </StoryLayout>
  ),
}
