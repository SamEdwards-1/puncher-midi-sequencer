import type { SVGProps } from "react"
import { cn } from "../ui/cn"

// A 15-degree spinner around the step number, independent of the pad outline.
const ARC = 15

export function StepArcGraphic({
  className,
  ...props
}: SVGProps<SVGSVGElement>) {
  return (
    <svg
      {...props}
      aria-hidden="true"
      data-step-arc
      viewBox="0 0 40 40"
      className={cn("pointer-events-none absolute overflow-visible", className)}
    >
      <circle
        cx={20}
        cy={20}
        r={16}
        transform="rotate(-90 20 20)"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        pathLength={360}
        strokeDasharray={`${ARC} ${360 - ARC}`}
      />
    </svg>
  )
}
