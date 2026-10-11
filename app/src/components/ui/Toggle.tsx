import { FC } from "react"
import { cn } from "./cn"

export const Toggle: FC<{
  checked: boolean
  label: string
  onChange: (checked: boolean) => void
  disabled?: boolean
}> = ({ checked, label, onChange, disabled = false }) => (
  <span
    className={cn(
      "ds-toggle relative inline-flex flex-none items-center",
      !disabled && "cursor-pointer",
    )}
    data-disabled={disabled}
  >
    {/* Covers the whole switch rather than hiding in a corner, so a click on
        the track reaches it without needing a label around the pair. */}
    <input
      type="checkbox"
      role="switch"
      aria-label={label}
      aria-checked={checked}
      checked={checked}
      disabled={disabled}
      onChange={(event) => onChange(event.target.checked)}
      className={cn(
        "peer absolute inset-0 z-[1] m-0 h-full w-full opacity-0",
        !disabled && "cursor-pointer",
      )}
    />
    <span className="ds-toggle-track relative inline-block h-[1.2rem] w-[2.2rem] rounded-[2px] transition after:absolute after:top-[0.15rem] after:left-[0.15rem] after:h-[0.9rem] after:w-[0.9rem] after:rounded-[2px] after:transition after:content-[''] peer-checked:after:translate-x-4 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2" />
  </span>
)
