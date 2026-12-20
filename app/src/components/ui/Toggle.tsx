import { type ComponentProps, type FC, type ReactNode, useId } from "react"
import { cn } from "./cn"

export const Toggle: FC<{
  id?: string
  checked: boolean
  label: string
  onChange: (checked: boolean) => void
  disabled?: boolean
}> = ({ id, checked, label, onChange, disabled = false }) => (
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
      id={id}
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
    <span className="ds-toggle-track relative inline-block h-[1.2rem] w-[2.2rem] rounded-full transition after:absolute after:top-[0.15rem] after:left-[0.15rem] after:h-[0.9rem] after:w-[0.9rem] after:rounded-full after:transition after:content-[''] peer-checked:after:translate-x-4 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2" />
  </span>
)

export function LabeledToggle({
  children,
  className,
  ...props
}: Omit<ComponentProps<typeof Toggle>, "id"> & {
  children?: ReactNode
  className?: string
}) {
  const id = useId()
  return (
    <label
      htmlFor={id}
      className={cn(
        "inline-flex items-center gap-label",
        !props.disabled && "cursor-pointer",
        className,
      )}
    >
      <Toggle {...props} id={id} />
      {children ?? props.label}
    </label>
  )
}
