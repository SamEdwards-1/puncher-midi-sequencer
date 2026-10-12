import { DotSize } from "../../design-system/PatternDot"

// The marks behind a lane's dots at each size: a pip row, and an open voice's
// 36 px dots. The band reaches 5 px above and below the dots it wraps; a
// hold's bridge sits low and solid between two dots, and a tie's slur arches
// over them.
export const MARKS: Record<
  DotSize,
  { lane: string; band: string; bridge: string; slur: string }
> = {
  pip: {
    lane: "h-7",
    band: "-mt-[11px] h-[22px]",
    bridge: "-mt-px h-[3px]",
    slur: "-mt-[10px] h-2 border-[1.5px]",
  },
  big: {
    lane: "h-[76px]",
    band: "-mt-[26px] h-[52px]",
    bridge: "-mt-[3px] h-[7px]",
    slur: "-mt-[20px] h-[14px] border-2",
  },
}

// a join cut by the pattern's end is square, or half the arch, where it
// breaks off and where it carries on
export const BRIDGE = {
  whole: "rounded-full",
  end: "rounded-l-full",
  start: "rounded-r-full",
} as const
export const SLUR = {
  whole: "rounded-[50%_50%_0_0/100%_100%_0_0]",
  end: "rounded-tl-[100%] border-r-0",
  start: "rounded-tr-[100%] border-l-0",
} as const
