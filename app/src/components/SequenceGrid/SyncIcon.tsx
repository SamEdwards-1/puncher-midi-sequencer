import type { MdiReactIconComponentType } from "mdi-react"
import { memo } from "react"

/** Two matching pulse trains: the voice follows the sequencer's beat. */
export const SyncIcon: MdiReactIconComponentType = memo(
  ({ color = "currentColor", size = 24, ...props }) => (
    <svg
      aria-hidden="true"
      {...props}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3 9h3V4h4v5h4V4h4v5h3M3 20h3v-5h4v5h4v-5h4v5h3" />
    </svg>
  ),
)
