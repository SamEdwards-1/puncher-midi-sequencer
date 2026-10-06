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
 * The fill, text and border colors at a point of the preview, and which of
 * them a press there most likely meant. While inspected, the preview's
 * contents ignore the mouse, so nothing in it lights up as hovered; they
 * take it back only for the moment it takes to find what is at the point.
 * Pieces that always let the mouse through are found under what was hit.
 */
export function pickAt(scope: HTMLElement, x: number, y: number): Pick | null {
  delete scope.dataset.inspect
  const hit = document.elementFromPoint(x, y)
  const target = hit && scope.contains(hit) ? hit : null
  const glyph = target ? glyphAt(scope, x, y) : null
  scope.dataset.inspect = ""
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
  // a transition would hold the old color for the moment it is read
  scope.dataset.probing = ""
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
  delete scope.dataset.probing
  return found.map((list) =>
    list.sort((a, b) => b.change - a.change).map(({ key }) => key),
  )
}
