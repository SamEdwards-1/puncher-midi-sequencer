// The voice lanes' motion: a FLIP of everything in them, on springs, as a
// voice opens, closes or gives way to another, and as the lanes are laid out
// against the piano roll and back (see LaneMotion). One file, as every part
// reads the one snapshot of how the lanes were drawn.
//
// Sections:
//   SPRINGS AND TIMINGS        the springs, waits and easings
//   SNAPSHOT                   what is measured: boxes, keys, the selectors
//   MOTION HELPERS             two springs at once, ground motion, hand-over
//   CAPTURE                    capture(): the one read of the lanes; rebase
//   LANE MOTION                the component: when to move, copies, cleanup
//   PLAY                       play(): the FLIP of every change
//   LAID OUT AGAINST THE ROLL  relay(): widths, carried controls, passes
//   THE CARD                   glide(): the card's stand-ins
import { Component, RefObject } from "react"
import { Spring, springAt, springTiming } from "./spring"
import { VIEW_LENGTH, VIEW_START } from "./timeline"

// === SPRINGS AND TIMINGS ===

// The springs the lanes move on. A voice opening unfolds its card, and the
// lanes under it make way on the same spring so nothing parts company, with
// the little give at the end a sheet of card has.
const UNFOLD: Spring = { duration: 0.5, bounce: 0.16 }
// Closing is an exit: quicker and firmer, and no bounce.
const FOLD: Spring = { duration: 0.36, bounce: 0 }
// The card's frame handed over from one voice to another, the thing the eye
// follows: a touch quicker than the lanes, so it leaves the card folding
// early and is there as the other unfolds, settling into place with a
// little give of its own.
const GLIDE: Spring = { duration: 0.46, bounce: 0.18 }
// A dot growing from a pip is light, so it pops, past its size by some 9%.
const POP: Spring = { duration: 0.42, bounce: 0.38 }
// Shrinking back to one, it settles without fuss.
const SETTLE: Spring = { duration: 0.32, bounce: 0.1 }
// The lanes laid out against the roll: they stretch out to the roll's width
// with the give of something pulled taut, each dot sliding to its time and
// the pattern's later passes fanning out of the dots they repeat.
const SPREAD: Spring = { duration: 0.56, bounce: 0.14 }
// Back to their columns: a gathering in, firmer, the passes folding back
// into the first, settling with barely a give.
const GATHER: Spring = { duration: 0.44, bounce: 0.04 }

// A later pass peeling off the dot it repeats and out to its own time, a
// little springy as it lands; and folding back in, quick and firm.
const PEEL: Spring = { duration: 0.5, bounce: 0.22 }
const TUCK: Spring = { duration: 0.34, bounce: 0 }

// The passes peel off one after another, the second a moment after the
// first pass sets off, each later one this many milliseconds after that, and
// within a pass each dot after the one before it; folding back, the last
// pass first.
const PEEL_WAIT = 50
const PASS = 80
const IN_PASS = 6
const TUCK_PASS = 45

// The ripple through a voice's dots, outwards from the one selected: the
// milliseconds each dot further along waits, opening and closing.
const RIPPLE = 11
const RIPPLE_BACK = 5
// The options strip's controls dropping in, one after another.
const CASCADE = 22

// What only fades, or changes colour: going, it gathers speed; coming, it
// slows into place; changing, it eases both ways.
const EXIT = "cubic-bezier(0.4, 0, 1, 1)"
const ENTER = "cubic-bezier(0.2, 0, 0, 1)"
const STANDARD = "cubic-bezier(0.4, 0, 0.2, 1)"

// === SNAPSHOT ===

/** A box against the lanes' own top left corner, as it is drawn. */
interface Box {
  x: number
  y: number
  w: number
  h: number
}

/** A piece of a voice's card: its ground, its frame, or on a phone both. */
interface FramePart {
  kind: string
  lane: string
  box: Box
  opacity: number
  backgroundColor: string
  borderColor: string
  borderWidth: string
  borderStyle: string
  borderRadius: string
}

/** A dot as it was drawn: where, and whether it was a dot or a pip. */
interface DotShot {
  opacity: number
  box: Box
  on: boolean
  big: boolean
  selected: boolean
}

/**
 * A lane's ground, or the lanes' header's, as it was drawn, for a stand-in
 * to stretch from as the lanes change width.
 */
interface Ground {
  box: Box
  backgroundColor: string
  borderBottom: string
}

/** How everything was drawn the moment before the open voice changed. */
interface Snapshot {
  open: readonly number[]
  /** the layout the lanes were in: their columns, or laid out against the roll */
  mode: string
  /** where the lanes' own top left corner was, against the page, and their width */
  origin: { x: number; y: number; width: number }
  /** each lane's voice's colour, for copies drawn outside it */
  colors: Map<string, string>
  /** the stretch of the step the roll was zoomed in on (see TimelineView) */
  view: { start: string; length: string }
  lanes: Map<string, Box>
  dots: Map<string, DotShot>
  /** each dot drawn, by the same keys, to copy one that goes */
  dotElements: Map<string, HTMLElement>
  /** each closed lane's ground and the header's, by lane (the header's "") */
  grounds: Map<string, Ground>
  /** what is carried along as the lanes change width, where it was */
  carried: Map<Element, Box>
  heads: Map<string, { element: Element; box: Box }>
  marks: Map<Element, Box>
  opacities: Map<Element, number>
  after: Map<Element, Box>
  frame: FramePart[]
  /** what only an open voice has, copied to fade out once it has gone */
  leaving: {
    element: Element
    clone: HTMLElement
    lane: string
    box: Box
    opacity: number
  }[]
  /**
   * what only one layout has — the reach band and the joins in the columns,
   * the roll's columns and the seams against it, a closed lane's name and
   * buttons — copied to fade out as the layout changes
   */
  unlaid: {
    element: Element
    clone: HTMLElement
    lane: string
    box: Box
    opacity: number
    /** its type as it inherited it, as declarations, which a copy outside its lane would lose */
    font: string
    color: string
  }[]
  selected: Map<string, number>
  /** whether the card was its stand-ins, caught mid-move */
  ghosted: boolean
}

const canAnimate = () =>
  typeof Element !== "undefined" &&
  typeof Element.prototype.animate === "function"

const reducedMotion = () =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches

const boxOf = (element: Element, origin: DOMRect): Box => {
  const rect = element.getBoundingClientRect()
  return {
    x: rect.left - origin.left,
    y: rect.top - origin.top,
    w: rect.width,
    h: rect.height,
  }
}

const laneOf = (element: Element) =>
  element.closest<HTMLElement>("[data-lane]")?.dataset.lane ?? ""

// What follows the lanes in their column, the roll, which they push about:
// after them, or, in the step editor, after the wrapper they are drawn on
// (its dotted ground), up to its timeline, which holds the lanes and the
// roll. Only looking at the lanes' own siblings, the roll was never moved.
const following = (section: Element) => {
  const timeline = section.closest("[data-timeline]")
  const elements: Element[] = []
  for (
    let at: Element | null = section;
    at !== null && at !== timeline && elements.length === 0;
    at = timeline === null ? null : at.parentElement
  ) {
    for (let next = at.nextElementSibling; next; ) {
      elements.push(next)
      next = next.nextElementSibling
    }
  }
  return elements
}

const partOf = (
  element: HTMLElement,
  kind: string,
  lane: string,
  box: Box,
  style: CSSStyleDeclaration = getComputedStyle(element),
): FramePart => {
  return {
    kind,
    lane,
    box,
    opacity: Number(style.opacity),
    backgroundColor: style.backgroundColor,
    borderColor: style.borderTopColor,
    borderWidth: style.borderTopWidth,
    borderStyle: style.borderTopStyle,
    borderRadius: style.borderTopLeftRadius,
  }
}

// How big a dot looks: an off one is a pip either way, its big self drawn
// only in its middle third — unless the ring of the dot selected is round
// it, which goes round the whole of it.
const seenSize = ({ box, on, big, selected }: DotShot) =>
  on || selected || !big ? box.w : box.w / 3

// What only an open voice has, and goes with it: its settings and the dot's
// options and its close button, and on a phone its summary and its whole top
// row.
const LEAVING =
  "[data-voice-options], [data-dot-options], [data-summary], [data-lane-close], [data-lane-head]"
// What only an open voice has, which comes into it after its dots: a phone's
// summary, and the voice's settings and the dot's options, which drop in a
// control at a time.
const ARRIVING = "[data-voice-options], [data-dot-options], [data-summary]"
// What a voice keeps, open or not, which moves with it: its name and
// buttons.
const MOVING = "[data-lane-head]"
const moverKey = (element: Element) => `${laneOf(element)}:head`
// What is carried along as the lanes change width, keeping its place in its
// lane or in the header: the header's name and buttons, the strips'
// controls and the card's corner buttons.
const CARRIED =
  "[data-lanes-header] > span, [data-lanes-header] > div > *, [data-voice-options] > *, [data-dot-options] > *, [data-lane-close], [data-lane-expand]"
// What only one of the layouts has (see Snapshot.unlaid).
const UNLAID =
  "[data-band], [data-join], [data-timeline-grid], [data-timeline-seam], [data-head-extra]"

// A dot's key: `voice:dot`. Laid out against the roll, a later pass over a
// dot is `voice:dot@slot`, so the first keeps the plain key and is the same
// dot as the one in the columns, which the later passes fan out of.
const dotKey = (dot: HTMLElement) =>
  dot.dataset.dotRepeat === undefined
    ? (dot.dataset.dotOf ?? "")
    : `${dot.dataset.dotOf}@${dot.dataset.dotSlot}`
const dotIndex = (key: string) => Number(key.split(":")[1].split("@")[0])
const firstPass = (key: string) => key.split("@")[0]

/**
 * Which pass over its dot each key is, the first 0, from keys in the order
 * the dots are drawn (time order, against the roll), and where in its pass
 * it falls.
 */
const passesOf = (keys: Iterable<string>) => {
  const seen = new Map<string, number>()
  const passes = new Map<string, { pass: number; at: number }>()
  const inPass = new Map<string, number>()
  for (const key of keys) {
    const dot = firstPass(key)
    const pass = seen.get(dot) ?? 0
    seen.set(dot, pass + 1)
    const lanePass = `${dot.split(":")[0]}:${pass}`
    const at = inPass.get(lanePass) ?? 0
    inPass.set(lanePass, at + 1)
    passes.set(key, { pass, at })
  }
  return passes
}

const centre = (box: Box) => ({ x: box.x + box.w / 2, y: box.y + box.h / 2 })

// === MOTION HELPERS ===

/**
 * A move made of two springs at once, as keyframes sixty times a second: a
 * thing carried along with another, whose centre goes from `carried[0]` to
 * `carried[1]` on `carry`, while it makes its own way relative to it, from
 * `off[0]` off its centre to `off[1]` on `go`, setting off `wait`
 * milliseconds in. The keyframes translate it from where it is drawn, `at`,
 * scaling it from `scale[0]` to `scale[1]` as it is carried. How a later
 * pass of a dot rides along with the dot as it slides to its time and peels
 * off it to its own, and how it tucks back into the dot as the dot slides
 * back to its column.
 */
const twoSprings = ({
  at,
  carried,
  carry,
  off,
  go,
  wait,
  scale,
}: {
  at: Box
  carried: [Box, Box]
  carry: Spring
  off: [{ x: number; y: number }, { x: number; y: number }]
  go: Spring
  wait: number
  scale: [number, number]
}): { keyframes: Keyframe[]; duration: number } => {
  const from = centre(at)
  const [c0, c1] = carried.map(centre)
  const [o0, o1] = off
  const delay = wait / 1000
  const duration = Math.max(
    springTiming(carry).duration / 1000,
    delay + springTiming(go).duration / 1000,
  )
  const count = Math.max(2, Math.round(duration * 60))
  const keyframes: Keyframe[] = []
  // Preserve the original frame grid during either active spring. Skip only
  // the wait where the carry's entire decaying tail is below a quarter of
  // a pixel/scale tolerance for this actual geometry, not a fixed distance.
  const travel = Math.hypot(c1.x - c0.x, c1.y - c0.y)
  const growth = Math.abs(scale[1] - scale[0])
  const tolerance = Math.min(
    travel === 0 ? Infinity : 0.125 / travel,
    growth === 0 ? Infinity : 0.00125 / growth,
  )
  const omega = (2 * Math.PI) / carry.duration
  const zeta = 1 - Math.min(Math.max(carry.bounce, 0), 0.95)
  const envelope = (t: number) =>
    zeta >= 1
      ? Math.exp(-omega * t) * (1 + omega * t)
      : Math.exp(-zeta * omega * t) / Math.sqrt(1 - zeta * zeta)
  let tail = 0
  while (tail < duration && envelope(tail) > tolerance) tail += 1 / 60
  const carryEnd = Math.min(count, Math.ceil((tail / duration) * count) + 1)
  const peelStart = Math.max(0, Math.floor((delay / duration) * count) - 1)
  const indices: number[] = []
  for (let i = 0; i <= carryEnd; i++) indices.push(i)
  for (let i = Math.max(carryEnd + 1, peelStart); i <= count; i++)
    indices.push(i)
  for (const index of indices) {
    const t = (duration * index) / count
    const a = index === count ? 1 : springAt(carry, t).value
    const b =
      index === count ? 1 : t < delay ? 0 : springAt(go, t - delay).value
    const x = c0.x + (c1.x - c0.x) * a + o0.x + (o1.x - o0.x) * b
    const y = c0.y + (c1.y - c0.y) * a + o0.y + (o1.y - o0.y) * b
    keyframes.push({
      translate: `${x - from.x}px ${y - from.y}px`,
      scale: String(scale[0] + (scale[1] - scale[0]) * a),
      offset: index / count,
    })
  }
  return { keyframes, duration: Math.round(duration * 1000) }
}

const towards = (from: Box, to: Box) => {
  const [a, b] = [centre(from), centre(to)]
  return { x: b.x - a.x, y: b.y - a.y }
}
const NONE = { x: 0, y: 0 }

const geometry = (box: Box): Keyframe => ({
  left: `${box.x}px`,
  top: `${box.y}px`,
  width: `${box.w}px`,
  height: `${box.h}px`,
})

// A ground's bottom stroke is drawn separately so its thickness never scales.
const groundBorders = new WeakMap<HTMLElement, string>()

const groundMotion = (from: Box, to: Box, border: number, spring: Spring) => {
  const timing = springTiming(spring)
  // Preserve the existing cached cubic fallback on older browsers.
  if (!timing.easing.startsWith("linear(")) return null
  const values = timing.easing.slice(7, -1).split(",").map(Number)
  const basis = { ...to, w: Math.max(1, to.w), h: Math.max(1, border, to.h) }
  const at = (value: number, offset?: number) => {
    const x = from.x + (to.x - from.x) * value
    const y = from.y + (to.y - from.y) * value
    const w = Math.max(0, from.w + (to.w - from.w) * value)
    const h = Math.max(border, from.h + (to.h - from.h) * value)
    return {
      surface: {
        translate: `${x - to.x}px ${y - to.y}px`,
        scale: `${w / basis.w} ${h / basis.h}`,
        ...(offset === undefined ? {} : { offset }),
      } as Keyframe,
      stroke: {
        translate: `${x - to.x}px ${y + h - (to.y + Math.max(border, to.h))}px`,
        scale: `${w / basis.w} 1`,
        ...(offset === undefined ? {} : { offset }),
      } as Keyframe,
    }
  }
  const clips = values.some(
    (value) =>
      from.w + (to.w - from.w) * value < 0 ||
      from.h + (to.h - from.h) * value < border,
  )
  let samples: ReturnType<typeof at>[]
  if (!clips) samples = [at(0), at(1)]
  else {
    // These are the actual rounded easing knots, plus exact used-size crossings.
    const offsets = new Set(
      values.map((_, index) => index / (values.length - 1)),
    )
    const limits = [
      to.w === from.w ? null : -from.w / (to.w - from.w),
      to.h === from.h ? null : (border - from.h) / (to.h - from.h),
    ]
    for (let index = 0; index < values.length - 1; index++) {
      const a = values[index],
        b = values[index + 1]
      for (const limit of limits)
        if (
          limit !== null &&
          a !== b &&
          limit > Math.min(a, b) &&
          limit < Math.max(a, b)
        )
          offsets.add((index + (limit - a) / (b - a)) / (values.length - 1))
    }
    samples = [...offsets]
      .sort((a, b) => a - b)
      .map((offset) => {
        const progress = offset * (values.length - 1)
        const index = Math.min(values.length - 2, Math.floor(progress))
        return at(
          values[index] +
            (values[index + 1] - values[index]) * (progress - index),
          offset,
        )
      })
  }
  return {
    basis,
    surface: samples.map((sample) => sample.surface),
    stroke: samples.map((sample) => sample.stroke),
    timing: clips ? { ...timing, easing: "linear" } : timing,
    finalScale: `${Math.max(0, to.w) / basis.w} ${Math.max(border, to.h) / basis.h}`,
  }
}

const mix = (a: Box, b: Box, share: number): Box => ({
  x: a.x + (b.x - a.x) * share,
  y: a.y + (b.y - a.y) * share,
  w: a.w + (b.w - a.w) * share,
  h: a.h + (b.h - a.h) * share,
})

/**
 * The card's frame going from one voice's card to another's as both move
 * with the lanes: at each moment, from where the card folding is to where
 * the card unfolding is, as far along as `spring` has come. It starts on the
 * one and ends on the other, and strays past them by no more than the
 * spring's give, however the lanes carry them. It comes out as keyframes
 * sixty times a second, for as long as either is moving.
 */
const handOver = (
  folding: (t: number) => Box,
  unfolding: (t: number) => Box,
  spring: Spring,
  moving: number,
): { keyframes: Keyframe[]; duration: number } => {
  const duration = Math.max(moving, springTiming(spring).duration / 1000)
  const count = Math.max(2, Math.round(duration * 60))
  const keyframes: Keyframe[] = []
  for (let index = 0; index <= count; index++) {
    const t = (duration * index) / count
    const share = index === count ? 1 : springAt(spring, t).value
    keyframes.push({
      ...geometry(mix(folding(t), unfolding(t), share)),
      offset: index / count,
    })
  }
  return { keyframes, duration: Math.round(duration * 1000) }
}

// === CAPTURE ===

/**
 * Takes down how the lanes are drawn, mid-flight or at rest: every lane,
 * dot, header and mark, what follows them, the card, and, before they go,
 * copies of what only an open voice has, to fade out once it has gone.
 */
const liveAll = <T extends Element = Element>(
  section: Element,
  selector: string,
): T[] =>
  [...section.querySelectorAll<T>(selector)].filter(
    // Not the outgoing copies (see ownCopy): they stand where what they copy
    // was, so they would be measured as it, and moved or copied again.
    (element) => !element.closest("[data-lane-outgoing]"),
  )

const capture = (
  section: HTMLElement,
  open: readonly number[],
  mode: string,
  ghosts: HTMLElement[],
  grounded: HTMLElement[],
  copyLeaving: boolean,
  copyUnlaid: boolean,
  copies: Iterable<HTMLElement> = [],
): Snapshot | null => {
  const origin = section.getBoundingClientRect()
  if (origin.height === 0) {
    return null
  }
  // One read phase, one cache: a lane can also be its ground and frame,
  // and a departing mark is both copied and measured. The next FLIP
  // snapshot must measure afresh, including an interrupted visual box.
  const boxes = new Map<Element, Box>()
  const styles = new Map<Element, CSSStyleDeclaration>()
  const measure = (element: Element): Box => {
    const known = boxes.get(element)
    // Snapshot roles own their values, even when they share a measurement.
    if (known !== undefined) return { ...known }
    const box = boxOf(element, origin)
    boxes.set(element, box)
    return box
  }
  const styleOf = (element: Element) => {
    let style = styles.get(element)
    if (style === undefined) {
      style = getComputedStyle(element)
      styles.set(element, style)
    }
    return style
  }
  const lanes = new Map<string, Box>()
  const colors = new Map<string, string>()
  for (const lane of liveAll<HTMLElement>(section, "[data-lane]")) {
    lanes.set(lane.dataset.lane ?? "", measure(lane))
    if (copyUnlaid) {
      colors.set(
        lane.dataset.lane ?? "",
        styleOf(lane).getPropertyValue("--midiseq-voice"),
      )
    }
  }
  const dots = new Map<string, DotShot>()
  const dotElements = new Map<string, HTMLElement>()
  const selected = new Map<string, number>()
  for (const dot of liveAll<HTMLElement>(section, "[data-dot-of]")) {
    const key = dotKey(dot)
    dots.set(key, {
      opacity: Number(styleOf(dot).opacity),
      box: measure(dot),
      on: dot.dataset.on === "true",
      big: dot.dataset.size === "big",
      selected: dot.dataset.selected === "true",
    })
    dotElements.set(key, dot)
    if (dot.dataset.selected === "true" && !selected.has(laneOf(dot))) {
      selected.set(laneOf(dot), dotIndex(key))
    }
  }
  // Capture a departing repeat before stop cancels it, only when no real
  // logical dot owns that key. Its visual position hands off on reversal.
  for (const copy of copies) {
    if (!copy.isConnected || !copy.hasAttribute("data-dot-of")) continue
    const key = dotKey(copy)
    if (dots.has(key)) continue
    dots.set(key, {
      box: measure(copy),
      opacity: Number(styleOf(copy).opacity),
      on: copy.dataset.on === "true",
      big: copy.dataset.size === "big",
      selected: copy.dataset.selected === "true",
    })
    dotElements.set(key, copy)
  }
  // The lanes' grounds and the header's, as they are seen: their stand-ins,
  // if the lanes are still changing width, otherwise their own. An open
  // card's ground is the card's stand-in's to draw: its own is only the
  // line under it.
  const grounds = new Map<string, Ground>()
  const groundOf = (element: HTMLElement, key: string) => {
    const stretching = grounded.find((ghost) => ghost.dataset.groundOf === key)
    const style = styleOf(stretching ?? element)
    grounds.set(key, {
      box: measure(stretching ?? element),
      backgroundColor:
        stretching === undefined && element.hasAttribute("data-frame")
          ? "transparent"
          : style.backgroundColor,
      borderBottom:
        (stretching === undefined
          ? undefined
          : groundBorders.get(stretching)) ??
        `${style.borderBottomWidth} ${style.borderBottomStyle} ${style.borderBottomColor}`,
    })
  }
  for (const lane of liveAll<HTMLElement>(section, "[data-lane]")) {
    groundOf(lane, lane.dataset.lane ?? "")
  }
  const header = section.querySelector<HTMLElement>("[data-lanes-header]")
  if (header !== null) {
    groundOf(header, "")
  }
  const carried = new Map<Element, Box>()
  for (const element of liveAll(section, CARRIED)) {
    carried.set(element, measure(element))
  }
  const unlaid: Snapshot["unlaid"] = []
  for (const element of copyUnlaid ? liveAll(section, UNLAID) : []) {
    if (element.parentElement?.closest(UNLAID)) {
      continue
    }
    const clone = element.cloneNode(true) as HTMLElement
    const style = styleOf(element)
    unlaid.push({
      element,
      clone,
      lane: laneOf(element),
      box: measure(element),
      opacity: Number(style.opacity),
      font: [
        "font-family",
        "font-size",
        "font-weight",
        "line-height",
        "letter-spacing",
      ]
        .map((name) => `${name}:${style.getPropertyValue(name)};`)
        .join(""),
      color: style.color,
    })
  }
  const heads = new Map<string, { element: Element; box: Box }>()
  for (const mover of liveAll(section, MOVING)) {
    heads.set(moverKey(mover), { element: mover, box: measure(mover) })
  }
  const marks = new Map<Element, Box>()
  const opacities = new Map<Element, number>()
  for (const mark of liveAll(
    section,
    "[data-band], [data-join], [data-timeline-seam]",
  )) {
    marks.set(mark, measure(mark))
    opacities.set(mark, Number(styleOf(mark).opacity))
  }
  const after = new Map<Element, Box>()
  for (const element of following(section)) {
    after.set(element, measure(element))
  }
  // the card as it is seen: its stand-ins, if they are still gliding,
  // otherwise its own pieces
  const frame =
    ghosts.length > 0
      ? ghosts
          .filter((ghost) => ghost.dataset.ghostOf !== undefined)
          .map((ghost) =>
            partOf(
              ghost,
              ghost.dataset.ghostOf ?? "",
              ghost.dataset.ghostLane ?? "",
              measure(ghost),
              styleOf(ghost),
            ),
          )
      : [...liveAll<HTMLElement>(section, "[data-frame]")].map((part) =>
          partOf(
            part,
            part.dataset.frame ?? "",
            laneOf(part),
            measure(part),
            styleOf(part),
          ),
        )
  const leaving: Snapshot["leaving"] = []
  for (const element of copyLeaving ? liveAll(section, LEAVING) : []) {
    // copied once, with whatever it is in
    if (element.parentElement?.closest(LEAVING)) {
      continue
    }
    const clone = element.cloneNode(true) as HTMLElement
    // what was typed shows in the copy too
    const fields = element.querySelectorAll("input")
    clone.querySelectorAll("input").forEach((input, index) => {
      input.value = fields[index]?.value ?? input.value
    })
    for (const copied of [clone, ...clone.querySelectorAll("[id]")]) {
      copied.removeAttribute("id")
    }
    leaving.push({
      element,
      clone,
      lane: laneOf(element),
      box: measure(element),
      // as faded in as it had got, if it was still coming
      opacity: Number(styleOf(element).opacity),
    })
  }
  return {
    open,
    mode,
    origin: { x: origin.left, y: origin.top, width: origin.width },
    colors,
    view: {
      start: section.style.getPropertyValue(VIEW_START),
      length: section.style.getPropertyValue(VIEW_LENGTH),
    },
    lanes,
    dots,
    dotElements,
    grounds,
    carried,
    heads,
    marks,
    opacities,
    after,
    frame,
    leaving,
    unlaid,
    selected,
    ghosted: ghosts.length > 0,
  }
}

const shifted = (box: Box, dx: number, dy: number): Box => ({
  ...box,
  x: box.x + dx,
  y: box.y + dy,
})

/**
 * The snapshot moved by how far the lanes' own corner has moved since it was
 * taken — as they widen to the roll's width or narrow back, the corner
 * every box is against goes with them — so it is against where they are
 * now, and a thing that stayed put on the page is seen to stay put.
 */
const rebase = (snapshot: Snapshot, x: number, y: number): Snapshot => {
  const dx = snapshot.origin.x - x
  const dy = snapshot.origin.y - y
  if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) {
    return snapshot
  }
  const each = <K, V>(map: Map<K, V>, move: (value: V) => V) =>
    new Map([...map].map(([key, value]) => [key, move(value)]))
  const box = (value: Box) => shifted(value, dx, dy)
  return {
    ...snapshot,
    origin: { ...snapshot.origin, x, y },
    lanes: each(snapshot.lanes, box),
    dots: each(snapshot.dots, (dot) => ({ ...dot, box: box(dot.box) })),
    grounds: each(snapshot.grounds, (ground) => ({
      ...ground,
      box: box(ground.box),
    })),
    carried: each(snapshot.carried, box),
    heads: each(snapshot.heads, (head) => ({ ...head, box: box(head.box) })),
    marks: each(snapshot.marks, box),
    after: each(snapshot.after, box),
    frame: snapshot.frame.map((part) => ({ ...part, box: box(part.box) })),
    leaving: snapshot.leaving.map((each) => ({ ...each, box: box(each.box) })),
    unlaid: snapshot.unlaid.map((each) => ({ ...each, box: box(each.box) })),
  }
}

// === LANE MOTION ===

interface LaneMotionProps {
  /** the lanes */
  target: RefObject<HTMLElement | null>
  /** the voices open, in order, whose changing sets the lanes moving */
  open: readonly number[]
  /** the layout the lanes are in, a phone's or not; a change of it is no move */
  layout: string
  /**
   * "timeline" while the lanes are laid out against the roll, otherwise
   * "columns": its changing sets them moving too, out to the roll's width or
   * back
   */
  mode?: string
}

/**
 * Moves the voice lanes when the voice open changes, from how they were
 * drawn to how they are now, on springs: a voice's card unfolds, its pips
 * swelling into dots in a ripple out from the one selected and its options
 * dropping in under them, and folds away again; going from one voice to
 * another, the card glides between them, taking the new voice's colour, as
 * one folds and the other unfolds. The lanes around make way, and the roll
 * after them.
 *
 * React draws the lanes as they end up, all at once. Just before it does,
 * this takes down where everything was, as it was being drawn — mid-move,
 * if a move was under way — and just after, before the browser paints,
 * moves each thing back to where it was and lets it go: a FLIP, in
 * `translate` and `scale` and run by the browser, so a busy page doesn't
 * hold it up. The card is drawn by stand-ins while it moves, as a box that
 * changes shape can't be scaled without distorting its corners. Without
 * the Web Animations API, as in tests, or asked for less motion, nothing
 * moves; with less motion, what is new only fades in.
 *
 * Laid out against the roll and back (`mode`), the lanes stretch out to the
 * roll's width or gather in to their own, each lane's ground and the
 * header's drawn by a stand-in as it does, and everything in them carried
 * along: each dot slides to its time, or back to its column, the pattern's
 * later passes fanning out of the first pass's dots and folding back into
 * them; the roll's columns and the seams fade in behind them, and what only
 * the columns have fades out. It goes with a voice opening or closing as
 * well, as when expanding closes the others or closing gathers the lanes in.
 */
export class LaneMotion extends Component<LaneMotionProps> {
  private running = new Set<Animation>()
  private ghosts: HTMLElement[] = []
  private copies = new Set<HTMLElement>()
  // the lanes' grounds and the header's while the lanes change width
  private grounds: HTMLElement[] = []
  // counts the changes, so only the latest is played
  private update = 0
  // how far each piece of the card sits inside its lane, to draw it round a
  // lane that has none
  private insets = new Map<string, Box>()
  private transition = 0

  getSnapshotBeforeUpdate(previous: LaneMotionProps): Snapshot | null {
    const section = this.props.target.current
    const relaid = (previous.mode ?? "") !== (this.props.mode ?? "")
    if (
      (previous.open.join() === this.props.open.join() && !relaid) ||
      previous.layout !== this.props.layout ||
      section === null ||
      !canAnimate()
    ) {
      return null
    }
    return capture(
      section,
      previous.open,
      previous.mode ?? "",
      this.ghosts,
      this.grounds,
      !reducedMotion(),
      relaid && !reducedMotion(),
      this.copies,
    )
  }

  componentDidUpdate(
    _previous: LaneMotionProps,
    _state: unknown,
    snapshot: Snapshot | null,
  ) {
    // Measured once whatever the change sets off has settled, before the
    // browser paints: the strips in the card fold to their new width in
    // their own layout effects, which re-render the lanes after this one
    // has run (see VoiceOptions' and DotOptions' `layout`). Measured before
    // that, a strip that only fits once folded wraps, and everything under
    // it would move from where it never was.
    if (snapshot !== null) {
      const update = ++this.update
      queueMicrotask(() => {
        if (this.update === update && this.props.target.current !== null) {
          this.play(snapshot)
        }
      })
    }
  }

  componentWillUnmount() {
    this.stop()
    this.props.target.current?.removeAttribute("data-lanes-moving")
    this.props.target.current?.removeAttribute("data-lanes-widening")
  }

  render() {
    return null
  }

  private stop() {
    for (const animation of this.running) {
      animation.cancel()
    }
    this.running.clear()
    for (const copy of this.copies) copy.remove()
    this.copies.clear()
    for (const ghost of this.ghosts) {
      ghost.remove()
    }
    this.ghosts = []
    for (const ground of this.grounds) {
      ground.remove()
    }
    this.grounds = []
  }

  // `data-lane-outgoing` marks a copy this component owns, made of what an
  // open voice had, to fade out once it has gone; liveAll leaves such copies
  // out of the next snapshot, and stop() removes them.
  private ownCopy(copy: HTMLElement) {
    copy.dataset.laneOutgoing = ""
    this.copies.add(copy)
  }

  private removeCopy(copy: HTMLElement) {
    this.copies.delete(copy)
    copy.remove()
  }

  private animate(
    element: Element,
    keyframes: Keyframe[],
    options: KeyframeAnimationOptions,
  ) {
    const animation = element.animate(keyframes, options)
    this.running.add(animation)
    const done = () => this.running.delete(animation)
    animation.finished.then(done, done)
    return animation
  }

  // from the first keyframe to the second on a spring, held at the first
  // until it starts
  private spring(
    element: Element,
    keyframes: Keyframe[],
    spring: Spring,
    delay = 0,
  ) {
    return this.animate(element, keyframes, {
      ...springTiming(spring),
      delay,
      fill: "backwards",
    })
  }

  private fade(
    element: Element,
    from: number,
    to: number,
    duration: number,
    easing: string,
    delay = 0,
  ) {
    return this.animate(element, [{ opacity: from }, { opacity: to }], {
      duration,
      easing,
      delay,
      fill: "backwards",
    })
  }

  // === PLAY ===

  private play(taken: Snapshot) {
    const section = this.props.target.current
    if (section === null) {
      return
    }
    // What was moving stops where it was, which the snapshot has, and
    // everything is measured where it is now before anything moves it.
    this.stop()
    section.removeAttribute("data-lanes-widening")
    const transition = ++this.transition
    const mode = this.props.mode ?? ""
    const now = capture(section, this.props.open, mode, [], [], false, false)
    if (now === null) {
      section.removeAttribute("data-lanes-moving")
      return
    }
    const snapshot = rebase(taken, now.origin.x, now.origin.y)
    // laid out against the roll, or back to the columns
    const relaid = snapshot.mode !== mode
    const spreading = relaid && mode === "timeline"
    // the voices opened and the voices closed: one of each is the card
    // going from one to the other
    const opening = new Set(
      this.props.open
        .filter((voice) => !snapshot.open.includes(voice))
        .map(String),
    )
    const closing = new Set(
      snapshot.open
        .filter((voice) => !this.props.open.includes(voice))
        .map(String),
    )
    const laneElements = [...liveAll<HTMLElement>(section, "[data-lane]")]
    const openedLanes = laneElements.filter((lane) =>
      opening.has(lane.dataset.lane ?? ""),
    )

    if (reducedMotion()) {
      // what is new in the voices opened fades in, and nothing moves; laid
      // out afresh, the lanes' dots fade in where they now are
      for (const lane of openedLanes) {
        for (const element of lane.querySelectorAll(ARRIVING)) {
          this.fade(element, 0, 1, 150, ENTER)
        }
      }
      if (relaid) {
        for (const row of liveAll(section, "[data-lane-dots]")) {
          this.fade(row, 0, 1, 150, ENTER)
        }
      }
      section.removeAttribute("data-lanes-moving")
      return
    }

    const lanes = now.lanes
    const after = following(section)
    // How tall each lane was seen: down to whatever came next, as one
    // unfolding is cut off where it has got to.
    const oldKeys = [...snapshot.lanes.keys()]
    const seen = new Map<string, Box>()
    oldKeys.forEach((key, index) => {
      const box = snapshot.lanes.get(key) as Box
      const next =
        index + 1 < oldKeys.length
          ? snapshot.lanes.get(oldKeys[index + 1])
          : snapshot.after.get(after[0])
      seen.set(key, {
        ...box,
        h: next === undefined ? box.h : Math.max(0, next.y - box.y),
      })
    })
    // Everything moving with the lanes keeps together on the one spring:
    // unfolding when a voice opens, folding when one only closes, spreading
    // out to the roll's width and gathering back in again, whatever opens
    // or closes with it.
    const lanesSpring = relaid
      ? spreading
        ? SPREAD
        : GATHER
      : opening.size === 0
        ? FOLD
        : UNFOLD

    // Each lane moves from where it was, and one growing is cut off where
    // it has unfolded to, which the lane under it keeps to.
    for (const lane of laneElements) {
      const key = lane.dataset.lane ?? ""
      const was = seen.get(key)
      const is = lanes.get(key)
      if (was === undefined || is === undefined) {
        continue
      }
      const dy = was.y - is.y
      const cut = is.h - was.h
      const keyframes: Keyframe[] = [{}, {}]
      if (Math.abs(dy) > 0.5) {
        keyframes[0].translate = `0px ${dy}px`
        keyframes[1].translate = "0px 0px"
      }
      if (cut > 0.5) {
        keyframes[0].clipPath = `inset(-48px -48px ${cut}px -48px)`
        keyframes[1].clipPath = "inset(-48px -48px 0px -48px)"
      }
      if (keyframes[0].translate !== undefined || cut > 0.5) {
        this.spring(lane, keyframes, lanesSpring)
      }
    }
    for (const element of after) {
      const was = snapshot.after.get(element)
      if (was === undefined) {
        continue
      }
      const is = now.after.get(element)
      const dy = is === undefined ? 0 : was.y - is.y
      if (Math.abs(dy) > 0.5) {
        this.spring(
          element,
          [{ translate: `0px ${dy}px` }, { translate: "0px 0px" }],
          lanesSpring,
        )
      }
    }

    // Inside its lane, as the lane moves up or down: where a thing was in
    // it, and where it is now. Across, against the lanes' own corner: a lane
    // only ever moves up or down itself, and as the lanes widen, what is in
    // one is carried across on its own.
    const local = (box: Box, lane: string, then: boolean) => {
      const of = (then ? seen : lanes).get(lane)
      return of === undefined ? box : { ...box, y: box.y - of.y }
    }
    // the dot each lane's ripple starts from: the one selected in it
    const rippleFrom = new Map(snapshot.selected)
    for (const dot of liveAll<HTMLElement>(
      section,
      "[data-dot-of][data-selected='true']",
    )) {
      rippleFrom.set(laneOf(dot), dotIndex(dot.dataset.dotOf ?? ""))
    }
    const ripple = (lane: string, index: number) =>
      Math.abs(index - (rippleFrom.get(lane) ?? 0)) *
      (opening.has(lane) ? RIPPLE : RIPPLE_BACK)

    // Every dot from where it was, at the size it looked: swelling from a
    // pip in a voice opening, shrinking back to one in a voice closing.
    // Laid out against the roll, each dot slides to the first time the step
    // comes to it, and its later passes, drawn over it to begin with, ride
    // along and peel off it to their own times, pass after pass; a dot the
    // step only now comes to, or one back in its column that it doesn't,
    // pops up where it is.
    const dotCentres: { lane: string; x: number; index: number }[] = []
    const passes = relaid
      ? passesOf(
          [...liveAll<HTMLElement>(section, "[data-dot-of]")].map(dotKey),
        )
      : new Map<string, { pass: number; at: number }>()
    for (const dot of liveAll<HTMLElement>(section, "[data-dot-of]")) {
      const key = dotKey(dot)
      const lane = key.split(":")[0]
      const is = now.dots.get(key)
      if (is === undefined) {
        continue
      }
      const { box } = is
      dotCentres.push({ lane, x: box.x + box.w / 2, index: dotIndex(key) })
      const peeling = relaid && key.includes("@") && !snapshot.dots.has(key)
      const was = snapshot.dots.get(peeling ? firstPass(key) : key)
      if (was === undefined) {
        if (relaid) {
          const wait = spreading ? 120 : 160 + dotIndex(key) * IN_PASS * 2
          // to how faded it is drawn: a dot past the pattern's length is
          const opacity = is.opacity
          this.fade(dot, 0, opacity, 160, ENTER, wait)
          this.spring(dot, [{ scale: "0.3" }, { scale: "1" }], POP, wait)
        }
        continue
      }
      if (relaid) {
        const from = local(was.box, lane, true)
        const to = local(box, lane, false)
        const first = peeling ? now.dots.get(firstPass(key)) : undefined
        if (first !== undefined) {
          const landed = local(first.box, lane, false)
          const { pass, at } = passes.get(key) ?? { pass: 1, at: 0 }
          const ride = twoSprings({
            at: to,
            carried: [from, landed],
            carry: lanesSpring,
            off: [NONE, towards(landed, to)],
            go: PEEL,
            wait: PEEL_WAIT + (pass - 1) * PASS + at * IN_PASS,
            scale: [seenSize(was) / seenSize(is), 1],
          })
          this.animate(dot, ride.keyframes, {
            duration: ride.duration,
            fill: "backwards",
          })
          continue
        }
        this.spring(
          dot,
          [
            {
              translate: `${from.x + from.w / 2 - (to.x + to.w / 2)}px ${from.y + from.h / 2 - (to.y + to.h / 2)}px`,
              scale: String(seenSize(was) / seenSize(is)),
            },
            { translate: "0px 0px", scale: "1" },
          ],
          lanesSpring,
        )
        continue
      }
      const from = local(was.box, lane, true)
      const to = local(box, lane, false)
      const dx = from.x + from.w / 2 - (to.x + to.w / 2)
      const dy = from.y + from.h / 2 - (to.y + to.h / 2)
      const scale = seenSize(was) / seenSize(is)
      if (
        Math.abs(dx) < 0.5 &&
        Math.abs(dy) < 0.5 &&
        Math.abs(scale - 1) < 0.01
      ) {
        continue
      }
      this.spring(
        dot,
        [
          { translate: `${dx}px ${dy}px`, scale: String(scale) },
          { translate: "0px 0px", scale: "1" },
        ],
        opening.has(lane) ? POP : SETTLE,
        ripple(lane, dotIndex(key)),
      )
    }
    // the ripple's wait for whatever is under the dot nearest it
    const nearestWait = (lane: string, x: number) => {
      let best: (typeof dotCentres)[number] | undefined
      for (const centre of dotCentres) {
        if (
          centre.lane === lane &&
          (best === undefined || Math.abs(centre.x - x) < Math.abs(best.x - x))
        ) {
          best = centre
        }
      }
      return best === undefined ? 0 : ripple(lane, best.index)
    }
    // Laid out afresh, what comes in comes in left to right, as time runs,
    // reaching the far side a fifth of a second after the near one.
    const sweep = (x: number) =>
      80 + (Math.max(0, x) / Math.max(1, now.origin.width)) * 200

    // The reach band and the joins between the dots stretch with them, or,
    // drawn afresh, bloom out of the row's middle.
    for (const mark of liveAll<HTMLElement>(
      section,
      "[data-band], [data-join]",
    )) {
      const lane = laneOf(mark)
      const box = now.marks.get(mark)
      const was = snapshot.marks.get(mark)
      if (box === undefined) {
        continue
      }
      const spring = opening.has(lane) ? POP : SETTLE
      // laid out afresh, the marks come in across the lanes in time order
      const wait = relaid
        ? sweep(box.x + box.w / 2)
        : nearestWait(lane, box.x + box.w / 2)
      if (was !== undefined) {
        const from = local(was, lane, true)
        const to = local(box, lane, false)
        const dx = from.x + from.w / 2 - (to.x + to.w / 2)
        const dy = from.y + from.h / 2 - (to.y + to.h / 2)
        const sx = to.w > 0 ? from.w / to.w : 1
        const sy = to.h > 0 ? from.h / to.h : 1
        if (
          Math.abs(dx) > 0.5 ||
          Math.abs(dy) > 0.5 ||
          Math.abs(sx - 1) > 0.01 ||
          Math.abs(sy - 1) > 0.01
        ) {
          this.spring(
            mark,
            [
              { translate: `${dx}px ${dy}px`, scale: `${sx} ${sy}` },
              { translate: "0px 0px", scale: "1 1" },
            ],
            spring,
            wait,
          )
        }
      } else if (relaid || opening.has(lane) || closing.has(lane)) {
        const opacity = now.opacities.get(mark) ?? 1
        this.fade(mark, 0, opacity, 220, ENTER, wait + 60)
        this.spring(
          mark,
          [{ scale: "1 0.4" }, { scale: "1 1" }],
          spring,
          wait + 60,
        )
      }
    }

    if (relaid) {
      this.relay(section, snapshot, now, local, lanesSpring, transition, sweep)
    }

    // A voice's name and buttons move up to the card's top as it opens, and
    // back to the middle of the row as it closes. Where the head is drawn afresh, as a phone's
    // is, the new one fades in as the old one goes.
    for (const head of liveAll(section, MOVING)) {
      const lane = laneOf(head)
      const was = snapshot.heads.get(moverKey(head))
      const is = now.heads.get(moverKey(head))
      if (was === undefined || is === undefined) {
        continue
      }
      if (was.element !== head) {
        this.fade(head, 0, 1, 220, ENTER, 60)
        continue
      }
      const from = local(was.box, lane, true)
      const to = local(is.box, lane, false)
      const dx = from.x - to.x
      const dy = from.y - to.y
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
        this.spring(
          head,
          [{ translate: `${dx}px ${dy}px` }, { translate: "0px 0px" }],
          lanesSpring,
        )
      }
    }

    // What only an open voice has arrives once its dots are on their way:
    // the summary rises into place, the close
    // button spins in, and the voice's settings over the dots and the dot's
    // options under them drop in one control after another.
    for (const opened of openedLanes) {
      for (const summary of opened.querySelectorAll("[data-summary]")) {
        this.fade(summary, 0, 1, 240, ENTER, 90)
        this.spring(
          summary,
          [{ translate: "0px 5px" }, { translate: "0px 0px" }],
          POP,
          90,
        )
      }
      for (const button of opened.querySelectorAll("[data-lane-close]")) {
        this.fade(button, 0, 1, 140, ENTER, 70)
        this.spring(
          button,
          [
            { scale: "0.4", rotate: "-90deg" },
            { scale: "1", rotate: "0deg" },
          ],
          POP,
          70,
        )
      }
      // the settings first, top to bottom, then the dot's options
      const controls = [
        ...opened.querySelectorAll("[data-voice-options]"),
        ...opened.querySelectorAll("[data-dot-options]"),
      ].flatMap((strip) => [...strip.children])
      controls.forEach((control, index) => {
        const wait = 100 + index * CASCADE
        this.fade(control, 0, 1, 200, ENTER, wait)
        this.spring(
          control,
          [{ translate: "0px -8px" }, { translate: "0px 0px" }],
          POP,
          wait,
        )
      })
    }

    // What went with the voice closed, copies of it going where it was:
    // the options and summary fading as the lane folds up over them, cut
    // off at its bottom edge as it rises, and the close button spinning out
    // the way it came in.
    for (const { element, clone, lane, box, opacity } of snapshot.leaving) {
      if (section.contains(element)) {
        continue
      }
      clone.setAttribute("aria-hidden", "true")
      clone.inert = true
      Object.assign(clone.style, {
        position: "absolute",
        left: `${box.x}px`,
        top: `${box.y}px`,
        // as big as it was, padding and all, rather than as tall as the
        // lanes its height is now a share of
        boxSizing: "border-box",
        width: `${box.w}px`,
        height: `${box.h}px`,
        margin: "0",
        pointerEvents: "none",
        zIndex: element.matches("[data-lane-close]") ? "7" : "5",
      })
      this.ownCopy(clone)
      section.append(clone)
      const spins = element.matches("[data-lane-close]")
      const gone = [
        this.animate(
          clone,
          spins
            ? [
                { opacity, scale: "1", rotate: "0deg" },
                { opacity: 0, scale: "0.5", rotate: "90deg" },
              ]
            : [
                { opacity, scale: "1" },
                { opacity: 0, scale: "0.98" },
              ],
          { duration: spins ? 140 : 180, easing: EXIT, fill: "forwards" },
        ),
      ]
      // its lane's bottom edge, against the copy's own, from where it was
      // seen to where it folds to
      const was = seen.get(lane)
      const is = lanes.get(lane)
      if (was !== undefined && is !== undefined) {
        const bottom = box.y + box.h
        gone.push(
          this.animate(
            clone,
            [
              {
                clipPath: `inset(-8px -8px ${bottom - (was.y + was.h)}px -8px)`,
              },
              { clipPath: `inset(-8px -8px ${bottom - (is.y + is.h)}px -8px)` },
            ],
            { ...springTiming(lanesSpring), fill: "forwards" },
          ),
        )
      }
      const remove = () => this.removeCopy(clone)
      Promise.all(gone.map((animation) => animation.finished)).then(
        remove,
        remove,
      )
    }

    this.glide(
      section,
      snapshot,
      now,
      seen,
      lanesSpring,
      transition,
      opening.size === 1 && closing.size === 1
        ? [[...closing][0], [...opening][0]]
        : null,
    )
  }

  // === LAID OUT AGAINST THE ROLL ===

  /**
   * The lanes laid out against the roll, or back in their columns, besides
   * what play moves of every change: each closed lane's ground and the
   * header's stretched by a stand-in from the width it was to the width it
   * is, under everything carried along with them; a pattern's later passes
   * gone back to the columns folding back into the dots they repeat; and
   * what only the old layout had fading out as what only the new one has
   * comes in.
   */
  private relay(
    section: HTMLElement,
    snapshot: Snapshot,
    now: Snapshot,
    local: (box: Box, lane: string, then: boolean) => Box,
    spring: Spring,
    transition: number,
    sweep: (x: number) => number,
  ) {
    const spreading = this.props.mode === "timeline"

    // The grounds, under the lanes, and the lines under them: a lane
    // closing as the lanes gather in comes up as its card folds away over
    // it.
    section.setAttribute("data-lanes-widening", "")
    const stretches: Animation[] = []
    for (const [key, is] of now.grounds) {
      const was = snapshot.grounds.get(key)
      const from = was?.box ?? snapshot.lanes.get(key) ?? is.box
      const border = Number.parseFloat(is.borderBottom) || 0
      // Scaling a patterned border would stretch its dash pattern. Preserve that compatibility path.
      const motion = /^\S+\s+(solid|none|hidden)\s/.test(is.borderBottom)
        ? groundMotion(from, is.box, border, spring)
        : null
      const ground = document.createElement("div")
      ground.setAttribute("aria-hidden", "true")
      ground.dataset.groundOf = key
      Object.assign(ground.style, geometry(motion?.basis ?? is.box), {
        position: "absolute",
        boxSizing: "border-box",
        pointerEvents: "none",
        zIndex: "-1",
        backgroundColor: is.backgroundColor,
        borderBottom: motion === null ? is.borderBottom : "none",
        transformOrigin: "0 0",
        ...(motion === null
          ? {}
          : { translate: "0px 0px", scale: motion.finalScale }),
      })
      groundBorders.set(ground, is.borderBottom)
      section.append(ground)
      this.grounds.push(ground)
      if (motion === null) {
        stretches.push(
          this.spring(ground, [geometry(from), geometry(is.box)], spring),
        )
      } else {
        stretches.push(
          this.animate(ground, motion.surface, {
            ...motion.timing,
            fill: "backwards",
          }),
        )
        if (border > 0) {
          const stroke = document.createElement("div")
          stroke.setAttribute("aria-hidden", "true")
          stroke.dataset.groundBorderOf = key
          Object.assign(stroke.style, {
            position: "absolute",
            boxSizing: "border-box",
            pointerEvents: "none",
            zIndex: "-1",
            left: `${is.box.x}px`,
            top: `${is.box.y + Math.max(border, is.box.h) - border}px`,
            width: `${motion.basis.w}px`,
            height: `${border}px`,
            borderBottom: is.borderBottom,
            transformOrigin: "0 0",
            translate: "0px 0px",
            scale: `${Math.max(0, is.box.w) / motion.basis.w} 1`,
          })
          section.append(stroke)
          this.grounds.push(stroke)
          stretches.push(
            this.animate(stroke, motion.stroke, {
              ...motion.timing,
              fill: "backwards",
            }),
          )
          if (was === undefined) this.fade(stroke, 0, 1, 200, ENTER, 120)
        }
      }
      if (was === undefined) this.fade(ground, 0, 1, 200, ENTER, 120)
    }

    Promise.all(stretches.map((stretch) => stretch.finished)).then(
      () => {
        if (this.transition !== transition) {
          return
        }
        for (const ground of this.grounds) {
          ground.remove()
        }
        this.grounds = []
        section.removeAttribute("data-lanes-widening")
      },
      () => undefined,
    )

    // What stays, carried across with the lanes.
    for (const [element, was] of snapshot.carried) {
      const is = now.carried.get(element)
      if (is === undefined || !section.contains(element)) {
        continue
      }
      const lane = laneOf(element)
      const from = local(was, lane, true)
      const to = local(is, lane, false)
      const dx = from.x - to.x
      const dy = from.y - to.y
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
        this.spring(
          element,
          [{ translate: `${dx}px ${dy}px` }, { translate: "0px 0px" }],
          spring,
        )
      }
    }

    // A copy, where something gone was: in its voice's colour and through
    // the roll's zoom, as it was drawn, over the lanes and in nothing's way.
    const copy = (element: Element, lane: string, box: Box, z: string) => {
      const clone = element.cloneNode(true) as HTMLElement
      for (const copied of [clone, ...clone.querySelectorAll("[id]")]) {
        copied.removeAttribute("id")
      }
      clone.setAttribute("aria-hidden", "true")
      clone.inert = true
      Object.assign(clone.style, geometry(box), {
        position: "absolute",
        boxSizing: "border-box",
        margin: "0",
        pointerEvents: "none",
        zIndex: z,
      })
      clone.style.setProperty(
        "--midiseq-voice",
        snapshot.colors.get(lane) ?? "",
      )
      clone.style.setProperty(VIEW_START, snapshot.view.start)
      clone.style.setProperty(VIEW_LENGTH, snapshot.view.length)
      this.ownCopy(clone)
      section.append(clone)
      return clone
    }
    const goes = (clone: HTMLElement, animations: Animation[]) => {
      const remove = () => this.removeCopy(clone)
      Promise.all(animations.map((animation) => animation.finished)).then(
        remove,
        remove,
      )
    }

    // The dots gone: a later pass tucks back into the dot it repeats, the
    // last pass first, and rides along with it as it slides back to its
    // column, gone as it gets there; a dot the step doesn't come to sinks
    // away where it was.
    const passes = passesOf(snapshot.dots.keys())
    const lastPass = Math.max(
      0,
      ...[...passes.values()].map(({ pass }) => pass),
    )
    const tucked = springTiming(TUCK).duration
    for (const [key, element] of snapshot.dotElements) {
      const was = snapshot.dots.get(key)
      if (now.dots.has(key) || was === undefined) {
        continue
      }
      const lane = key.split(":")[0]
      const clone = copy(element, lane, was.box, "2")
      // as faded as it was drawn, a dot past the pattern's length
      const opacity = was.opacity
      const first = snapshot.dots.get(firstPass(key))
      const into = key.includes("@") ? now.dots.get(firstPass(key)) : undefined
      if (into === undefined || first === undefined) {
        goes(clone, [
          this.animate(
            clone,
            [
              { opacity, scale: "1" },
              { opacity: 0, scale: "0.4" },
            ],
            { duration: 180, easing: EXIT, fill: "forwards" },
          ),
        ])
        continue
      }
      const { pass } = passes.get(key) ?? { pass: lastPass }
      const wait = (lastPass - pass) * TUCK_PASS
      const fold = twoSprings({
        at: was.box,
        carried: [first.box, into.box],
        carry: spring,
        off: [towards(first.box, was.box), NONE],
        go: TUCK,
        wait,
        scale: [1, seenSize(into) / seenSize(was)],
      })
      goes(clone, [
        this.animate(clone, fold.keyframes, {
          duration: fold.duration,
          fill: "both",
        }),
        // gone as it reaches the dot, which takes over from it
        this.animate(clone, [{ opacity }, { opacity: 0 }], {
          duration: 120,
          easing: EXIT,
          delay: wait + tucked * 0.55,
          fill: "both",
        }),
      ])
    }

    // What only the old layout had, fading where it was, its type as it
    // was drawn.
    for (const {
      element,
      clone: made,
      lane,
      box,
      opacity,
      font,
      color,
    } of snapshot.unlaid) {
      if (section.contains(element)) {
        continue
      }
      const clone = copy(made, lane, box, "1")
      clone.style.cssText += font
      clone.style.color = color
      goes(clone, [
        this.animate(clone, [{ opacity }, { opacity: 0 }], {
          duration: 180,
          easing: EXIT,
          fill: "forwards",
        }),
      ])
    }

    // What only the new one has: the roll's columns coming up behind the
    // dots, and the seams drawn down across them in time order; or a closed
    // lane's name and buttons back in its header.
    if (spreading) {
      for (const grid of liveAll(section, "[data-timeline-grid]")) {
        this.fade(grid, 0, 1, 360, ENTER, 60)
      }
      // a closed lane's mute and solo, which wait in the roll's column
      for (const tools of liveAll(section, "[data-lane-tools]")) {
        this.fade(tools, 0, 1, 200, ENTER, 120)
      }
      for (const seam of liveAll<HTMLElement>(
        section,
        "[data-timeline-seam]",
      )) {
        const box = now.marks.get(seam)
        if (box === undefined) continue
        const wait = sweep(box.x) + 60
        const timing = springTiming(POP)
        if (timing.duration <= 200) {
          this.fade(seam, 0, 1, 200, ENTER, wait)
          this.spring(seam, [{ scale: "1 0" }, { scale: "1 1" }], POP, wait)
          continue
        }
        // Separate property frames keep the fade's 200 ms easing while the
        // spring continues. The seam's underlying opacity is already one.
        this.animate(
          seam,
          [
            { offset: 0, opacity: 0, easing: ENTER },
            { offset: 0, scale: "1 0", easing: timing.easing },
            { offset: 200 / timing.duration, opacity: 1, easing: "linear" },
            { offset: 1, opacity: 1 },
            { offset: 1, scale: "1 1" },
          ],
          {
            duration: timing.duration,
            easing: "linear",
            delay: wait,
            fill: "backwards",
          },
        )
      }
    } else {
      for (const extra of liveAll(section, "[data-head-extra]")) {
        if (!snapshot.unlaid.some(({ element }) => element === extra)) {
          this.fade(extra, 0, 1, 200, ENTER, 120)
        }
      }
    }
    // the button's arrows turn about, pointing out or in
    for (const arrows of liveAll(section, "[data-lane-expand] svg")) {
      this.spring(
        arrows,
        [
          { rotate: spreading ? "-90deg" : "90deg", scale: "0.5" },
          { rotate: "0deg", scale: "1" },
        ],
        POP,
      )
    }
  }

  // === THE CARD ===

  /**
   * The card, drawn by a stand-in for each of its pieces while it moves:
   * from the voice it was round to the voice it is round now, taking on the
   * new voice's colour; unfolding out of a lane, fading in as it goes; or
   * folding back into one, fading out. Once they're all there, the card's
   * own pieces take over from them.
   */
  private glide(
    section: HTMLElement,
    snapshot: Snapshot,
    now: Snapshot,
    seen: Map<string, Box>,
    lanesSpring: Spring,
    transition: number,
    swap: [string, string] | null,
  ) {
    const { lanes, frame: parts } = now
    // how far inside its lane each piece sits, from any drawn at rest
    const learn = (part: FramePart, lane: Box | undefined) => {
      if (lane !== undefined) {
        this.insets.set(part.kind, {
          x: part.box.x - lane.x,
          y: part.box.y - lane.y,
          w: lane.w - part.box.w,
          h: lane.h - part.box.h,
        })
      }
    }
    for (const part of parts) {
      learn(part, lanes.get(part.lane))
    }
    if (!snapshot.ghosted) {
      for (const part of snapshot.frame) {
        learn(part, snapshot.lanes.get(part.lane))
      }
    }
    // a piece drawn round a lane that has none of its own
    const round = (kind: string, lane: Box): Box => {
      const inset = this.insets.get(kind) ?? { x: 0, y: 0, w: 0, h: 0 }
      return {
        x: lane.x + inset.x,
        y: lane.y + inset.y,
        w: Math.max(0, lane.w - inset.w),
        h: Math.max(0, lane.h - inset.h),
      }
    }

    // Each piece is its voice's, a voice that stays open keeping its own;
    // where one voice closes as another opens, the closing one's go to it.
    const keyOf = (part: FramePart, then: boolean) =>
      `${part.kind}:${then && swap !== null && part.lane === swap[0] ? swap[1] : part.lane}`
    const keys = new Set([
      ...snapshot.frame.map((part) => keyOf(part, true)),
      ...parts.map((part) => keyOf(part, false)),
    ])
    const moves: Animation[] = []
    for (const key of keys) {
      const was = snapshot.frame.find((part) => keyOf(part, true) === key)
      const is = parts.find((part) => keyOf(part, false) === key)
      const kind = (is ?? was)?.kind ?? ""
      let from: FramePart
      let to: FramePart
      if (was !== undefined && is !== undefined) {
        from = was
        to = is
      } else if (is !== undefined) {
        const lane = seen.get(is.lane)
        if (lane === undefined) {
          continue
        }
        from = { ...is, box: round(kind, lane), opacity: 0 }
        to = is
      } else if (was !== undefined) {
        const lane = lanes.get(was.lane)
        if (lane === undefined) {
          continue
        }
        from = was
        to = { ...was, box: round(kind, lane), opacity: 0 }
      } else {
        continue
      }
      // the frame over the lanes, as it is drawn; the ground under them
      const ghost = document.createElement("div")
      ghost.setAttribute("aria-hidden", "true")
      ghost.dataset.ghostOf = kind
      ghost.dataset.ghostLane = to.lane
      Object.assign(ghost.style, {
        position: "absolute",
        boxSizing: "border-box",
        pointerEvents: "none",
        zIndex: kind === "ring" ? "6" : "-1",
        left: `${to.box.x}px`,
        top: `${to.box.y}px`,
        width: `${to.box.w}px`,
        height: `${to.box.h}px`,
        opacity: String(to.opacity),
        backgroundColor: to.backgroundColor,
        borderColor: to.borderColor,
        borderWidth: to.borderWidth,
        borderStyle: to.borderStyle,
        borderRadius: to.borderRadius,
      })
      section.append(ghost)
      this.ghosts.push(ghost)

      // Into or out of a voice it keeps to the lane's edges, on the lanes'
      // spring. Between voices it is handed over from the card folding to
      // the card unfolding on a spring of its own, each card where the
      // lanes have it: folding into its lane, and unfolding out of its own
      // as they make way for it.
      let duration: number
      const foldsInto = lanes.get(from.lane)
      const unfoldsFrom = seen.get(to.lane)
      if (was !== undefined && is !== undefined && foldsInto && unfoldsFrom) {
        const along = (t: number) => springAt(lanesSpring, t).value
        const folded = round(kind, foldsInto)
        const unfolded = round(kind, unfoldsFrom)
        const glide = handOver(
          (t) => mix(from.box, folded, along(t)),
          (t) => mix(unfolded, to.box, along(t)),
          GLIDE,
          springTiming(lanesSpring).duration / 1000,
        )
        duration = glide.duration
        moves.push(
          this.animate(ghost, glide.keyframes, { duration, fill: "backwards" }),
        )
      } else {
        duration = springTiming(lanesSpring).duration
        moves.push(
          this.spring(
            ghost,
            [geometry(from.box), geometry(to.box)],
            lanesSpring,
          ),
        )
      }
      if (
        from.backgroundColor !== to.backgroundColor ||
        from.borderColor !== to.borderColor
      ) {
        this.animate(
          ghost,
          [
            {
              backgroundColor: from.backgroundColor,
              borderColor: from.borderColor,
            },
            {
              backgroundColor: to.backgroundColor,
              borderColor: to.borderColor,
            },
          ],
          { duration: duration * 0.5, easing: STANDARD, fill: "backwards" },
        )
      }
      if (from.opacity !== to.opacity) {
        if (to.opacity > from.opacity) {
          this.fade(ghost, from.opacity, to.opacity, 160, ENTER)
        } else {
          // seen to fold some of the way before it goes
          this.fade(
            ghost,
            from.opacity,
            to.opacity,
            duration * 0.55,
            EXIT,
            duration * 0.3,
          )
        }
      }
    }

    if (moves.length === 0) {
      section.removeAttribute("data-lanes-moving")
      return
    }
    section.setAttribute("data-lanes-moving", "")
    const done = () => {
      if (this.transition !== transition) {
        return
      }
      for (const ghost of this.ghosts) {
        ghost.remove()
      }
      this.ghosts = []
      section.removeAttribute("data-lanes-moving")
    }
    // a move cut short leaves the stand-ins to the next
    Promise.all(moves.map((move) => move.finished)).then(done, () => undefined)
  }
}
