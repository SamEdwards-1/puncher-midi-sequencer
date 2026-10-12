import AutoFixIcon from "mdi-react/AutoFixIcon"
import { FC } from "react"
import { IconButton } from "../ui/Button"
import { cn } from "../ui/cn"

/**
 * The wand that leads the open voice's strip, with no name drawn over it
 * (Presets is its tooltip and what it is read out as), and opens the
 * Presets panel; lit while it is open. A press on it while the panel is
 * open is the panel's to close, not a press elsewhere that closes
 * it only for the click to reopen it.
 */
export const PresetsWand: FC<{
  label: string
  /** the panel's id, while it is open */
  controls?: string
  open: boolean
  onToggle: () => void
}> = ({ label, open, controls, onToggle }) => (
  <IconButton
    data-presets-wand
    aria-label={label}
    title={label}
    aria-haspopup="dialog"
    aria-expanded={open}
    aria-controls={open ? controls : undefined}
    active={open}
    className={cn(
      "h-7 w-7",
      open ? "bg-voice text-on-surface" : "bg-background-secondary",
    )}
    onPointerDown={(event) => {
      if (open) event.stopPropagation()
    }}
    onClick={onToggle}
  >
    <AutoFixIcon size={16} aria-hidden="true" />
  </IconButton>
)
