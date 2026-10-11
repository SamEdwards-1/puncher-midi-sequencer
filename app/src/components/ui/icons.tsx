import type { Direction } from "@midiseq/core"
import { FC, SVGProps } from "react"

type IconProps = Omit<SVGProps<SVGSVGElement>, "ref"> & { size?: number }

// A line icon on mdi-react's 24-unit square, sized by `size` like theirs
// and drawn in the current colour.
const LineIcon: FC<IconProps & { d: string }> = ({ d, size = 24, ...rest }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    aria-hidden="true"
    {...rest}
  >
    <path d={d} />
  </svg>
)

/** Four arrows from the middle out to the corners. */
export const MaximizeIcon: FC<IconProps> = (props) => (
  <LineIcon
    d="M4 9V4h5M4 4l6 6 M15 4h5v5M20 4l-6 6 M4 15v5h5M4 20l6-6 M20 15v5h-5M20 20l-6-6"
    {...props}
  />
)

/** Four arrows from the corners in to the middle. */
export const MinimizeIcon: FC<IconProps> = (props) => (
  <LineIcon
    d="M10 5v5H5M10 10L4 4 M14 5v5h5M14 10l6-6 M10 19v-5H5M10 14l-6 6 M14 19v-5h5M14 14l6 6"
    {...props}
  />
)

// Each way the sequencer moves through its steps, as a glyph on a 16-unit
// square: an arrow each way, there and back each way round, and the two
// randoms' crossed paths, Random+'s with a plus.
const DIRECTION_PATHS: Record<Direction, string> = {
  fwd: "M2 8h11M9 4l4 4-4 4",
  bwd: "M14 8H3M7 4L3 8l4 4",
  fwdbwd: "M2 5.5h10M9.5 3L12 5.5 9.5 8M14 10.5H4M6.5 8L4 10.5 6.5 13",
  bwdfwd: "M14 5.5H4M6.5 3L4 5.5 6.5 8M2 10.5h10M9.5 8l2.5 2.5L9.5 13",
  random:
    "M2 4.5h2c2.2 0 3.2 1.6 4 3.5s1.8 3.5 4 3.5h1.5M2 11.5h2c1 0 1.8-.4 2.4-1M9.4 5.6c.6-.7 1.4-1.1 2.6-1.1h1.5M11.5 2.5l2 2-2 2M11.5 9.5l2 2-2 2",
  "random+":
    "M1.5 5.5h1.8c2 0 2.9 1.4 3.6 3s1.6 3 3.6 3H12M1.5 11.5h1.8c.9 0 1.6-.3 2.1-.9M8 6.6c.5-.6 1.2-1.1 2.3-1.1M10.5 9.5l1.8 2-1.8 2M12.5 1.5v4M10.5 3.5h4",
}

/** The way the sequencer moves through its steps, as a glyph. */
export const DirectionIcon: FC<IconProps & { direction: Direction }> = ({
  direction,
  size = 16,
  ...rest
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.5}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    {...rest}
  >
    <path d={DIRECTION_PATHS[direction]} />
  </svg>
)
