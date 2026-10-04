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
