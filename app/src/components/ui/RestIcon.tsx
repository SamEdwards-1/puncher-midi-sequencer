import type { SVGProps } from "react"

/** Quarter rest, drawn on the same 24-unit grid as the sequencer's icons. */
export function RestIcon({
  size = 16,
  ...props
}: SVGProps<SVGSVGElement> & { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      {...props}
    >
      <path d="m9 2 6.5 6-4 4 4.5 5.5-1.3 1.1c-1.2-1.1-2.4-1.7-3.3-1.5-1 .3-1.1 1.3-.6 2.4l1 2.1-1.8.8-1.1-2.3c-1.1-2.3-.3-4.4 1.7-5.1l-3-3.5 3.8-4L7.6 3.5Z" />
    </svg>
  )
}
