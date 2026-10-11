import type { MdiReactIconComponentType } from "mdi-react"
import { memo } from "react"

/**
 * Play step's icon: Play's triangle, as big, drawn as an outline in a stroke
 * as wide as Flip's, with no fill. Takes mdi-react's props, so it stands in
 * for one of its icons.
 */
export const PlayStepIcon: MdiReactIconComponentType = memo(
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
      <path d="M8 5.14V18.86L19 12Z" />
    </svg>
  ),
)
