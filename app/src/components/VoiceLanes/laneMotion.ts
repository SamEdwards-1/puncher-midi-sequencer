import { Component, RefObject } from "react"
import { Spring, springAt, springTiming } from "./spring"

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
  box: Box
  on: boolean
  big: boolean
  selected: boolean
}

/** How everything was drawn the moment before the open voice changed. */
interface Snapshot {
  open: readonly number[]
  lanes: Map<string, Box>
  dots: Map<string, DotShot>
  heads: Map<string, { element: Element; box: Box }>
  marks: Map<Element, Box>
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

// what follows the lanes in their column, the roll, which they push about
const following = (section: Element) => {
  const elements: Element[] = []
  for (let next = section.nextElementSibling; next; ) {
    elements.push(next)
    next = next.nextElementSibling
  }
  return elements
}

const partOf = (
  element: HTMLElement,
  kind: string,
  lane: string,
  box: Box,
): FramePart => {
  const style = getComputedStyle(element)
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
// options, the cycles before its dots and its close button, and on a phone
// its summary and its whole top row.
const LEAVING =
  "[data-voice-options], [data-dot-options], [data-summary], [data-lane-close], [data-lane-head], [data-lane-cycles]"
// What only an open voice has, which comes into it after its dots: a phone's
// summary and the cycles, and the voice's settings and the dot's options,
// which drop in a control at a time.
const ARRIVING =
  "[data-voice-options], [data-dot-options], [data-summary], [data-lane-cycles]"
// What a voice keeps, open or not, which moves with it: its name and
// buttons.
const MOVING = "[data-lane-head]"
const moverKey = (element: Element) => `${laneOf(element)}:head`

const dotIndex = (key: string) => Number(key.split(":")[1])

const geometry = (box: Box): Keyframe => ({
  left: `${box.x}px`,
  top: `${box.y}px`,
  width: `${box.w}px`,
  height: `${box.h}px`,
})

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

/**
 * Takes down how the lanes are drawn, mid-flight or at rest: every lane,
 * dot, header and mark, what follows them, the card, and, before they go,
 * copies of what only an open voice has, to fade out once it has gone.
 */
const capture = (
  section: HTMLElement,
  open: readonly number[],
  ghosts: HTMLElement[],
  copyLeaving: boolean,
): Snapshot | null => {
  const origin = section.getBoundingClientRect()
  if (origin.height === 0) {
    return null
  }
  const lanes = new Map<string, Box>()
  for (const lane of section.querySelectorAll<HTMLElement>("[data-lane]")) {
    lanes.set(lane.dataset.lane ?? "", boxOf(lane, origin))
  }
  const dots = new Map<string, DotShot>()
  const selected = new Map<string, number>()
  for (const dot of section.querySelectorAll<HTMLElement>("[data-dot-of]")) {
    const key = dot.dataset.dotOf ?? ""
    dots.set(key, {
      box: boxOf(dot, origin),
      on: dot.dataset.on === "true",
      big: dot.dataset.size === "big",
      selected: dot.dataset.selected === "true",
    })
    if (dot.dataset.selected === "true") {
      selected.set(laneOf(dot), dotIndex(key))
    }
  }
  const heads = new Map<string, { element: Element; box: Box }>()
  for (const mover of section.querySelectorAll(MOVING)) {
    heads.set(moverKey(mover), { element: mover, box: boxOf(mover, origin) })
  }
  const marks = new Map<Element, Box>()
  for (const mark of section.querySelectorAll("[data-band], [data-join]")) {
    marks.set(mark, boxOf(mark, origin))
  }
  const after = new Map<Element, Box>()
  for (const element of following(section)) {
    after.set(element, boxOf(element, origin))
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
              boxOf(ghost, origin),
            ),
          )
      : [...section.querySelectorAll<HTMLElement>("[data-frame]")].map((part) =>
          partOf(
            part,
            part.dataset.frame ?? "",
            laneOf(part),
            boxOf(part, origin),
          ),
        )
  const leaving: Snapshot["leaving"] = []
  for (const element of copyLeaving ? section.querySelectorAll(LEAVING) : []) {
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
      box: boxOf(element, origin),
      // as faded in as it had got, if it was still coming
      opacity: Number(getComputedStyle(element).opacity),
    })
  }
  return {
    open,
    lanes,
    dots,
    heads,
    marks,
    after,
    frame,
    leaving,
    selected,
    ghosted: ghosts.length > 0,
  }
}

interface LaneMotionProps {
  /** the lanes */
  target: RefObject<HTMLElement | null>
  /** the voices open, in order, whose changing sets the lanes moving */
  open: readonly number[]
  /** the layout the lanes are in, a phone's or not; a change of it is no move */
  layout: string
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
 */
export class LaneMotion extends Component<LaneMotionProps> {
  private running = new Set<Animation>()
  private ghosts: HTMLElement[] = []
  // how far each piece of the card sits inside its lane, to draw it round a
  // lane that has none
  private insets = new Map<string, Box>()
  private transition = 0

  getSnapshotBeforeUpdate(previous: LaneMotionProps): Snapshot | null {
    const section = this.props.target.current
    if (
      previous.open.join() === this.props.open.join() ||
      previous.layout !== this.props.layout ||
      section === null ||
      !canAnimate()
    ) {
      return null
    }
    return capture(section, previous.open, this.ghosts, !reducedMotion())
  }

  componentDidUpdate(
    _previous: LaneMotionProps,
    _state: unknown,
    snapshot: Snapshot | null,
  ) {
    if (snapshot !== null) {
      this.play(snapshot)
    }
  }

  componentWillUnmount() {
    this.stop()
    this.props.target.current?.removeAttribute("data-lanes-moving")
  }

  render() {
    return null
  }

  private stop() {
    for (const animation of this.running) {
      animation.cancel()
    }
    this.running.clear()
    for (const ghost of this.ghosts) {
      ghost.remove()
    }
    this.ghosts = []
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

  private play(snapshot: Snapshot) {
    const section = this.props.target.current
    if (section === null) {
      return
    }
    // What was moving stops where it was, which the snapshot has, and
    // everything is measured where it is now before anything moves it.
    this.stop()
    const transition = ++this.transition
    const now = capture(section, this.props.open, [], false)
    if (now === null) {
      section.removeAttribute("data-lanes-moving")
      return
    }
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
    const laneElements = [
      ...section.querySelectorAll<HTMLElement>("[data-lane]"),
    ]
    const openedLanes = laneElements.filter((lane) =>
      opening.has(lane.dataset.lane ?? ""),
    )

    if (reducedMotion()) {
      // what is new in the voices opened fades in, and nothing moves
      for (const lane of openedLanes) {
        for (const element of lane.querySelectorAll(ARRIVING)) {
          this.fade(element, 0, 1, 150, ENTER)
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
    // unfolding when a voice opens, folding when one only closes.
    const lanesSpring = opening.size === 0 ? FOLD : UNFOLD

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

    // Inside its lane, as the lane moves: where a thing was in it, and
    // where it is now.
    const local = (box: Box, lane: string, then: boolean) => {
      const of = (then ? seen : lanes).get(lane)
      return of === undefined
        ? box
        : { ...box, x: box.x - of.x, y: box.y - of.y }
    }
    // the dot each lane's ripple starts from: the one selected in it
    const rippleFrom = new Map(snapshot.selected)
    for (const dot of section.querySelectorAll<HTMLElement>(
      "[data-dot-of][data-selected='true']",
    )) {
      rippleFrom.set(laneOf(dot), dotIndex(dot.dataset.dotOf ?? ""))
    }
    const ripple = (lane: string, index: number) =>
      Math.abs(index - (rippleFrom.get(lane) ?? 0)) *
      (opening.has(lane) ? RIPPLE : RIPPLE_BACK)

    // Every dot from where it was, at the size it looked: swelling from a
    // pip in a voice opening, shrinking back to one in a voice closing.
    const dotCentres: { lane: string; x: number; index: number }[] = []
    for (const dot of section.querySelectorAll<HTMLElement>("[data-dot-of]")) {
      const key = dot.dataset.dotOf ?? ""
      const lane = key.split(":")[0]
      const is = now.dots.get(key)
      if (is === undefined) {
        continue
      }
      const { box } = is
      dotCentres.push({ lane, x: box.x + box.w / 2, index: dotIndex(key) })
      const was = snapshot.dots.get(key)
      if (was === undefined) {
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

    // The reach band and the joins between the dots stretch with them, or,
    // drawn afresh, bloom out of the row's middle.
    for (const mark of section.querySelectorAll<HTMLElement>(
      "[data-band], [data-join]",
    )) {
      const lane = laneOf(mark)
      const box = now.marks.get(mark)
      const was = snapshot.marks.get(mark)
      if (box === undefined) {
        continue
      }
      const spring = opening.has(lane) ? POP : SETTLE
      const wait = nearestWait(lane, box.x + box.w / 2)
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
      } else if (opening.has(lane) || closing.has(lane)) {
        const opacity = Number(getComputedStyle(mark).opacity)
        this.fade(mark, 0, opacity, 220, ENTER, wait + 60)
        this.spring(
          mark,
          [{ scale: "1 0.4" }, { scale: "1 1" }],
          spring,
          wait + 60,
        )
      }
    }

    // A voice's name and buttons move up to the card's top as it opens, and
    // back to the middle of the row as it closes, and the cycles in its
    // margin to its dots' row. Where the head is drawn afresh, as a phone's
    // is, the new one fades in as the old one goes.
    for (const head of section.querySelectorAll(MOVING)) {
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
      for (const cycles of opened.querySelectorAll("[data-lane-cycles]")) {
        this.fade(cycles, 0, 1, 220, ENTER, 90)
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
      section.append(clone)
      const spins = element.matches("[data-lane-close]")
      const gone = [
        clone.animate(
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
          clone.animate(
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
      const remove = () => clone.remove()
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
