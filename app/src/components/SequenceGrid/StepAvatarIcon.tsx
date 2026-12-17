import type { FC } from "react"

/**
 * The mascot that stands for step avatars: on their toggle beside the grid
 * and on the tile swatches' heading. A fixed coral, distinct from the jump
 * palette the avatars themselves are drawn in.
 */
export const StepAvatarIcon: FC = () => (
  <svg
    aria-hidden="true"
    width="16"
    height="16"
    viewBox="0 0 16 16"
    shapeRendering="crispEdges"
  >
    <path
      fill="#ff604b"
      stroke="#42152b"
      strokeWidth="1"
      d="M2.5 1.5h2v2h7v-2h2v4h2v6h-2v-2h-1v5h-3v-2h-3v2h-3v-5h-1v2h-2v-6h2Z"
    />
    <path fill="#42152b" d="M5 6h2v3H5zm4 0h2v3H9z" />
  </svg>
)
