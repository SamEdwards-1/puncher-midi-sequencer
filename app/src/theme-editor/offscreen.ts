/**
 * Shelves the preview's out-of-sight parts for the length of a drag.
 *
 * A color move rewrites `--midiseq-*` on the preview's ThemeScope root, and
 * custom properties inherit, so every element under it restyles each frame,
 * including the parts scrolled out of sight: at 1440×900 the step and envelope
 * editors below the fold are ~57% of the preview. `shelveOffscreen` gives the
 * largest subtrees with nothing in view `content-visibility: hidden` at their
 * exact current size, so Blink skips their style, layout and paint while
 * nothing on screen moves (~10 → ~4 ms a move). The returned function puts
 * them back, and they catch up in one restyle; any scroll or resize puts them
 * back at once, since a shelved subtree scrolled into view would show blank.
 *
 * Invariants: only ever called on a settled layout (it measures every
 * element), and every shelf is undone before the gesture ends.
 */

type Rect = { left: number; top: number; right: number; bottom: number }

// below this a subtree isn't worth the restyle it costs on release
const MIN_ELEMENTS = 16

const meets = (box: DOMRect, clip: Rect) =>
  box.width + box.height > 0 &&
  box.right > clip.left &&
  box.left < clip.right &&
  box.bottom > clip.top &&
  box.top < clip.bottom

const within = (a: Rect, b: DOMRect): Rect => ({
  left: Math.max(a.left, b.left),
  top: Math.max(a.top, b.top),
  right: Math.min(a.right, b.right),
  bottom: Math.min(a.bottom, b.bottom),
})

export function shelveOffscreen(root: HTMLElement): () => void {
  const view: Rect = { left: 0, top: 0, right: innerWidth, bottom: innerHeight }
  const seen = new Map<Element, { lit: boolean; size: number }>()
  const styles = new Map<Element, CSSStyleDeclaration>()
  // post-order: is anything in this subtree on screen, and how big is it
  const survey = (element: Element, clip: Rect) => {
    const style = getComputedStyle(element)
    styles.set(element, style)
    // An absolute or fixed box can escape its scrolling ancestors' clip, so
    // it is judged against the window alone: a miss would blank it mid-drag.
    const own =
      style.position === "absolute" || style.position === "fixed" ? view : clip
    const box = element.getBoundingClientRect()
    let lit = meets(box, own)
    let size = 1
    const clipped =
      style.overflowX !== "visible" || style.overflowY !== "visible"
        ? within(own, box)
        : own
    for (const child of element.children) {
      const found = survey(child, clipped)
      lit ||= found.lit
      size += found.size
    }
    const result = { lit, size }
    seen.set(element, result)
    return result
  }
  survey(root, view)

  const shelved: { element: HTMLElement; was: [string, string] }[] = []
  const shelve = (element: Element) => {
    const found = seen.get(element)
    const style = styles.get(element)
    if (!found?.lit || !style) return
    for (const child of element.children) {
      const each = seen.get(child)
      const childStyle = styles.get(child)
      if (!each || !childStyle) continue
      // Hiding needs a box of its own that content-visibility applies to;
      // a scroller is left alone so its scroll position is never at stake.
      const fits =
        child instanceof HTMLElement &&
        !each.lit &&
        each.size >= MIN_ELEMENTS &&
        !/^(contents|inline|table-|none)/.test(childStyle.display) &&
        childStyle.overflowX === "visible" &&
        childStyle.overflowY === "visible"
      if (fits) {
        const px = (name: string) =>
          Number.parseFloat(childStyle.getPropertyValue(name)) || 0
        const box = child.getBoundingClientRect()
        // contain-intrinsic-size is the content box, so the shelved box keeps
        // the size it has now and nothing around it reflows
        const width =
          box.width -
          px("padding-left") -
          px("padding-right") -
          px("border-left-width") -
          px("border-right-width")
        const height =
          box.height -
          px("padding-top") -
          px("padding-bottom") -
          px("border-top-width") -
          px("border-bottom-width")
        shelved.push({
          element: child,
          was: [
            child.style.getPropertyValue("content-visibility"),
            child.style.getPropertyValue("contain-intrinsic-size"),
          ],
        })
        child.style.setProperty("content-visibility", "hidden")
        child.style.setProperty(
          "contain-intrinsic-size",
          `${Math.max(0, width)}px ${Math.max(0, height)}px`,
        )
      } else if (each.lit) shelve(child)
    }
  }
  // a preview with nothing in view at all stays as it is
  shelve(root)

  let done = false
  const restore = () => {
    if (done) return
    done = true
    removeEventListener("scroll", restore, true)
    removeEventListener("resize", restore)
    for (const { element, was } of shelved) {
      element.style.setProperty("content-visibility", was[0])
      element.style.setProperty("contain-intrinsic-size", was[1])
    }
  }
  if (shelved.length) {
    // scroll doesn't bubble; a capturing listener hears every scroller's
    addEventListener("scroll", restore, true)
    addEventListener("resize", restore)
  }
  return restore
}
