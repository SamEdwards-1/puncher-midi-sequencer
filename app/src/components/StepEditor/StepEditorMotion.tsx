import { Component, type RefObject } from "react"

interface Props {
  open: boolean
  section: RefObject<HTMLElement | null>
  timeline: RefObject<HTMLDivElement | null>
}

interface Snapshot {
  top: number
  ghost: HTMLElement | null
  box: { top: number; left: number; width: number; height: number } | null
}

const allowed = () =>
  typeof Element.prototype.animate === "function" &&
  !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches

/** One read phase on either side of a fold, then compositor-only playback.
 * No animated heights, ResizeObserver loops, or per-frame React updates.
 * The outgoing body is an inert visual copy; live controls disappear at once.
 */
export class StepEditorMotion extends Component<Props> {
  private running = new Set<Animation>()
  private ghost: HTMLElement | null = null
  private revision = 0

  getSnapshotBeforeUpdate(previous: Props): Snapshot | null {
    const { section, timeline, open } = this.props
    if (
      previous.open === open ||
      !section.current ||
      !timeline.current ||
      !allowed()
    )
      return null
    const top = timeline.current.getBoundingClientRect().top
    const body = section.current.querySelector<HTMLElement>(
      "[data-step-editor-motion-body]",
    )
    if (open || !body) return { top, ghost: null, box: null }
    const rect = body.getBoundingClientRect()
    const origin = section.current.getBoundingClientRect()
    return {
      top,
      ghost: body.cloneNode(true) as HTMLElement,
      box: {
        top: rect.top - origin.top,
        left: rect.left - origin.left,
        width: rect.width,
        height: rect.height,
      },
    }
  }

  componentDidUpdate(
    previous: Props,
    _state: unknown,
    snapshot: Snapshot | null,
  ) {
    if (previous.open === this.props.open) return
    const revision = ++this.revision
    if (!snapshot) {
      this.stop()
      return
    }
    // Child layout effects settle first, as in LaneMotion. Only the most
    // recent fold can start, even when several updates share a frame.
    queueMicrotask(() => {
      if (revision !== this.revision) return
      const { section, timeline, open } = this.props
      if (!section.current || !timeline.current || !allowed()) {
        this.stop()
        return
      }
      const target = timeline.current
      const rect = target.getBoundingClientRect()
      const transform = getComputedStyle(target).transform
      const translated =
        transform &&
        transform !== "none" &&
        typeof DOMMatrixReadOnly !== "undefined"
          ? new DOMMatrixReadOnly(transform).m42
          : 0
      const delta = snapshot.top - (rect.top - translated)
      const body = section.current.querySelector<HTMLElement>(
        "[data-step-editor-motion-body]",
      )
      // All geometry above is read before any cancellation, insertion or animation.
      this.stop()
      const duration = open ? 260 : 180
      const easing = open
        ? "cubic-bezier(0.2,0,0,1)"
        : "cubic-bezier(0.3,0,1,1)"
      this.play(
        target,
        [
          { transform: `translateY(${delta}px)` },
          { transform: "translateY(0)" },
        ],
        duration,
        easing,
      )
      if (open && body) {
        this.play(
          body,
          [
            { opacity: 0, transform: "translateY(-8px) scale(0.985)" },
            { opacity: 1, transform: "none" },
          ],
          duration,
          easing,
        )
      } else if (snapshot.ghost && snapshot.box) {
        const ghost = snapshot.ghost
        ghost.dataset.stepEditorGhost = ""
        ghost.removeAttribute("data-step-editor-motion-body")
        ghost.setAttribute("aria-hidden", "true")
        ghost.setAttribute("inert", "")
        ghost.removeAttribute("id")
        for (const node of ghost.querySelectorAll("[id]"))
          node.removeAttribute("id")
        Object.assign(ghost.style, {
          position: "absolute",
          pointerEvents: "none",
          margin: "0",
          zIndex: "1",
          top: `${snapshot.box.top}px`,
          left: `${snapshot.box.left}px`,
          width: `${snapshot.box.width}px`,
          height: `${snapshot.box.height}px`,
        })
        section.current.append(ghost)
        this.ghost = ghost
        this.play(
          ghost,
          [
            { opacity: 1, transform: "none" },
            { opacity: 0, transform: "translateY(-8px) scale(0.985)" },
          ],
          duration,
          easing,
          () => {
            ghost.remove()
            if (this.ghost === ghost) this.ghost = null
          },
        )
      }
    })
  }

  private play(
    target: HTMLElement,
    frames: Keyframe[],
    duration: number,
    easing: string,
    done?: () => void,
  ) {
    const animation = target.animate(frames, { duration, easing })
    this.running.add(animation)
    animation.onfinish = () => {
      this.running.delete(animation)
      animation.cancel()
      done?.()
    }
  }

  private stop() {
    for (const animation of this.running) animation.cancel()
    this.running.clear()
    this.ghost?.remove()
    this.ghost = null
  }

  componentWillUnmount() {
    ++this.revision
    this.stop()
  }
  render() {
    return null
  }
}
