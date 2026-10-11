import type { MdiReactIconComponentType } from "mdi-react"
import { memo } from "react"

/**
 * Stop step's icon: Stop's square, as big, drawn as an outline in the same
 * stroke as Play step's triangle, with no fill. Takes mdi-react's props, so
 * it stands in for one of its icons.
 */
export const StopStepIcon: MdiReactIconComponentType = memo(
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
      <rect x="6" y="6" width="12" height="12" rx="1" />
    </svg>
  ),
)
