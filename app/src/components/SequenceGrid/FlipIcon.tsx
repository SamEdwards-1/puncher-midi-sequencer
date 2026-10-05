import type { MdiReactIconComponentType } from "mdi-react"
import { memo } from "react"

/**
 * Flip's icon: a line along a row reaching a step, and an arrow turning
 * from it down a column, as Flip swaps the grid's rows for its columns.
 * Drawn in strokes on mdi-react's 24 by 24 grid, and taking its props, so
 * it stands in for one of its icons.
 */
export const FlipIcon: MdiReactIconComponentType = memo(
  ({ color = "currentColor", size = 24, ...props }) => (
    // its button is labelled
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
      <circle cx="18" cy="6" r="3" />
      <path d="M15 6H3" />
      <path d="M18 9V21M15 18L18 21L21 18" />
    </svg>
  ),
)
