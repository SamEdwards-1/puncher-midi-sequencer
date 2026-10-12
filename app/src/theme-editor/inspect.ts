export type Part = "fill" | "text" | "border"

/** One painted color of the preview: which element shows it, and where. */
export interface Sample {
  part: Part
  element: Element
  property: string
}

export interface Pick {
  samples: Sample[]
  /** What the press most likely meant: the glyph, edge or fill under it. */
  guess: Part
  /** The box to outline for the guess. */
  box: DOMRect
}

// tokens that are sizes, fonts or opacities, never a painted color
const notColors = new Set([
  "radius",
  "control-height",
  "disabled-opacity",
  "font",
  "mono-font",
  "roll-note-opacity",
])
// a color no theme uses, so a property that changes to follow it shows the token
const PROBE = "rgb(1, 2, 3)"
// how near an edge a press counts as being on it, past the edge's own width
const EDGE = 4

const alpha = (color: string) => {
  if (color === "transparent" || color === "none" || color === "") return 0
  const slash = color.match(/\/\s*([\d.]+)(%?)\s*\)$/)
  if (slash) return Number(slash[1]) / (slash[2] ? 100 : 1)
  const rgba = color.match(/^rgba\((?:[^,]+,){3}\s*([\d.]+)\)$/)
  return rgba ? Number(rgba[1]) : 1
}

const inside = (box: DOMRect, x: number, y: number, by = 0) =>
  x >= box.left - by &&
  x <= box.right + by &&
  y >= box.top - by &&
  y <= box.bottom + by

const isShape = (element: Element) =>
  element instanceof SVGElement && !(element instanceof SVGSVGElement)

/** A glyph of text under the point, and the element whose color it takes. */
function glyphAt(scope: Element, x: number, y: number) {
  const caret = document.caretPositionFromPoint?.(x, y)
  const node = caret?.offsetNode
  if (!caret || !node || node.nodeType !== Node.TEXT_NODE) return null
  if (!scope.contains(node) || !node.textContent?.trim()) return null
  const range = document.createRange()
  for (const at of [caret.offset - 1, caret.offset]) {
    if (at < 0 || at >= (node.textContent?.length ?? 0)) continue
    range.setStart(node, at)
    range.setEnd(node, at + 1)
    for (const box of range.getClientRects())
      if (inside(box, x, y, 1)) return { element: node.parentElement, box }
  }
  return null
}

const visibleBorder = (element: Element, x: number, y: number) => {
  const style = getComputedStyle(element)
  if (isShape(element)) {
    return style.stroke !== "none" &&
      alpha(style.stroke) > 0 &&
      Number.parseFloat(style.strokeWidth) > 0
      ? { property: "stroke", width: Number.parseFloat(style.strokeWidth) }
      : null
  }
  const box = element.getBoundingClientRect()
  const sides = (["top", "right", "bottom", "left"] as const)
    .filter(
      (side) =>
        Number.parseFloat(style.getPropertyValue(`border-${side}-width`)) > 0 &&
        !["none", "hidden"].includes(
          style.getPropertyValue(`border-${side}-style`),
        ) &&
        alpha(style.getPropertyValue(`border-${side}-color`)) > 0,
    )
    .map((side) => ({
      property: `border-${side}-color`,
      width: Number.parseFloat(style.getPropertyValue(`border-${side}-width`)),
      distance: Math.abs(
        side === "top"
          ? y - box.top
          : side === "bottom"
            ? box.bottom - y
            : side === "left"
              ? x - box.left
              : box.right - x,
      ),
    }))
    .sort((a, b) => a.distance - b.distance)
  if (sides.length) return sides[0]
  return style.outlineStyle !== "none" &&
    Number.parseFloat(style.outlineWidth) > 0 &&
    alpha(style.outlineColor) > 0
    ? {
        property: "outline-color",
        width:
          Number.parseFloat(style.outlineWidth) +
          Math.max(0, Number.parseFloat(style.outlineOffset) || 0),
      }
    : null
}

const nearEdge = (element: Element, x: number, y: number, width: number) => {
  const box = element.getBoundingClientRect()
  if (!inside(box, x, y, width + EDGE)) return false
  return (
    Math.min(
      Math.abs(x - box.left),
      Math.abs(box.right - x),
      Math.abs(y - box.top),
      Math.abs(box.bottom - y),
    ) <=
    width + EDGE
  )
}

/**
 * What in the preview is under a point, and the glyph of text there, seen
 * through the layer that takes the mouse while colors are picked.
 *
 * The layer, not pointer-events: none on the preview's contents, keeps
 * the preview from lighting up as hovered: the layer steps aside for the
 * moment of the hit test, which restyles one element. Turning the
 * contents' pointer-events off and on again instead restyled all of the
 * preview's ~1,400 elements twice per mouse move (~30 ms a frame).
 */
function hitThrough(
  scope: HTMLElement,
  layer: HTMLElement,
  x: number,
  y: number,
) {
  layer.style.pointerEvents = "none"
  const hit = document.elementFromPoint(x, y)
  const target = hit && scope.contains(hit) ? hit : null
  const glyph = target ? glyphAt(scope, x, y) : null
  layer.style.pointerEvents = ""
  return { target, glyph }
}

/**
 * The preview's box under a point that would scroll with the wheel (by
 * dy down or dx across) were the layer not over it, or null to leave the
 * wheel to the page.
 */
export function scrollerAt(
  scope: HTMLElement,
  layer: HTMLElement,
  x: number,
  y: number,
  dx: number,
  dy: number,
): Element | null {
  const { target } = hitThrough(scope, layer, x, y)
  for (let at = target; at && at !== scope; at = at.parentElement) {
    const style = getComputedStyle(at)
    const room = (overflow: string, by: number, start: number, end: number) =>
      /auto|scroll/.test(overflow) && (by < 0 ? start > 0 : start < end - 1)
    if (
      (dy &&
        room(
          style.overflowY,
          dy,
          at.scrollTop,
          at.scrollHeight - at.clientHeight,
        )) ||
      (dx &&
        room(
          style.overflowX,
          dx,
          at.scrollLeft,
          at.scrollWidth - at.clientWidth,
        ))
    )
      return at
  }
  return null
}

/**
 * The fill, text and border colors at a point of the preview, and which of
 * them a press there most likely meant.
 */
export function pickAt(
  scope: HTMLElement,
  layer: HTMLElement,
  x: number,
  y: number,
): Pick | null {
  const { target, glyph } = hitThrough(scope, layer, x, y)
  if (!target) return null
  const under = [...target.querySelectorAll("*")]
    .filter((element) => inside(element.getBoundingClientRect(), x, y))
    .reverse()
  const chain = [...under, target]
  for (let up = target.parentElement; up; up = up.parentElement) {
    chain.push(up)
    if (up === scope) break
  }
  const samples: Sample[] = []
  let guess: Part = "fill"
  let box = target.getBoundingClientRect()

  // An icon drawn in currentColor reads as text, not as a fill.
  const icon = chain.find((element) => {
    if (!isShape(element)) return false
    const style = getComputedStyle(element)
    return style.fill !== "none" && style.fill === style.color
  })
  if (glyph?.element) {
    samples.push({ part: "text", element: glyph.element, property: "color" })
    guess = "text"
    box = glyph.element.getBoundingClientRect()
  } else if (icon) {
    samples.push({ part: "text", element: icon, property: "fill" })
    guess = "text"
    box = (icon.closest("svg") ?? icon).getBoundingClientRect()
  } else {
    samples.push({ part: "text", element: target, property: "color" })
  }

  const fill = chain.findIndex((element) => {
    const style = getComputedStyle(element)
    if (isShape(element))
      return element !== icon && style.fill !== "none" && alpha(style.fill) > 0
    return alpha(style.backgroundColor) > 0
  })
  const filled = chain[fill] ?? scope
  samples.push({
    part: "fill",
    element: filled,
    property: isShape(filled) ? "fill" : "background-color",
  })
  if (guess === "fill") box = filled.getBoundingClientRect()

  // a border close in: on what was pressed, or around it up to its fill
  for (const element of chain.slice(0, fill < 0 ? chain.length : fill + 1)) {
    const border = visibleBorder(element, x, y)
    if (!border) continue
    samples.push({ part: "border", element, property: border.property })
    if (guess === "fill" && nearEdge(element, x, y, border.width)) {
      guess = "border"
      box = element.getBoundingClientRect()
    }
    break
  }
  return { samples, guess, box }
}

const channels = (() => {
  let context: CanvasRenderingContext2D | null | undefined
  return (color: string) => {
    context ??= document
      .createElement("canvas")
      .getContext("2d", { willReadFrequently: true })
    if (!context) return null
    context.clearRect(0, 0, 1, 1)
    context.fillStyle = color
    context.fillRect(0, 0, 1, 1)
    return [...context.getImageData(0, 0, 1, 1).data]
  }
})()

const distance = (one: string, other: string) => {
  const a = channels(one)
  const b = channels(other)
  return a && b
    ? a.reduce((sum, value, i) => sum + Math.abs(value - b[i]), 0)
    : 1
}

/**
 * The theme tokens each sample's color comes from, the one with the most
 * say first. Each token is swapped, in turn, for a color nothing uses; the
 * samples that change with it take it.
 */
export function tokensOf(
  scope: HTMLElement,
  samples: Sample[],
  keys: Iterable<string>,
): string[][] {
  const read = () =>
    samples.map(({ element, property }) =>
      getComputedStyle(element).getPropertyValue(property),
    )
  // Hidden, the preview is restyled per read only along each sample's
  // ancestors (a display: none element's style is computed on demand), not
  // all ~1,400 elements per token: ~30 ms in all instead of ~5 s. It also
  // runs no transitions, which would hold the old color as it is read.
  // Nothing paints in between, so it never shows, but hiding drops scroll
  // positions, so they are put back.
  const scrolled = [scope, ...scope.querySelectorAll("*")]
    .filter((element) => element.scrollTop || element.scrollLeft)
    .map((element) => [element, element.scrollTop, element.scrollLeft] as const)
  const display = scope.style.getPropertyValue("display")
  const displayPriority = scope.style.getPropertyPriority("display")
  scope.style.setProperty("display", "none", "important")
  const before = read()
  const found = samples.map(() => [] as { key: string; change: number }[])
  const inherited = getComputedStyle(scope)
  for (const key of keys) {
    const name = `--midiseq-${key}`
    if (notColors.has(key) || !inherited.getPropertyValue(name).trim()) continue
    const value = scope.style.getPropertyValue(name)
    const priority = scope.style.getPropertyPriority(name)
    scope.style.setProperty(name, PROBE)
    const after = read()
    if (value) scope.style.setProperty(name, value, priority)
    else scope.style.removeProperty(name)
    after.forEach((color, i) => {
      if (color !== before[i])
        found[i].push({ key, change: distance(color, before[i]) })
    })
  }
  if (display) scope.style.setProperty("display", display, displayPriority)
  else scope.style.removeProperty("display")
  for (const [element, top, left] of scrolled) {
    element.scrollTop = top
    element.scrollLeft = left
  }
  return found.map((list) =>
    list.sort((a, b) => b.change - a.change).map(({ key }) => key),
  )
}
