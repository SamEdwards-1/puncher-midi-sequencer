import type { SVGProps } from "react"
import { cn } from "../ui/cn"

// The production playhead and catalog share the same 15-degree ring segment.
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
      className={cn(
        "pointer-events-none absolute top-[-2px] left-[-2px] h-[calc(100%+4px)] w-[calc(100%+4px)] overflow-visible",
        className,
      )}
    >
      {/* Center the segment at twelve o'clock when progress is zero. */}
      <circle
        cx="50%"
        cy="50%"
        style={{ r: "calc(50% - 1px)" }}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        pathLength={360}
        strokeDasharray={`${ARC} ${360 - ARC}`}
        strokeDashoffset={90 + ARC / 2}
      />
    </svg>
  )
}
