import { FC, SelectHTMLAttributes } from "react"
import { cn } from "./cn"

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  // the height of a small button, to sit in a row of them
  compact?: boolean
}

export const Select: FC<SelectProps> = ({
  compact = false,
  className,
  ...props
}) => (
  <select
    data-compact={compact}
    className={cn(
      "ds-select border px-[0.4rem] font-normal",
      compact ? "text-small" : "text-body",
      className,
    )}
    {...props}
  />
)
