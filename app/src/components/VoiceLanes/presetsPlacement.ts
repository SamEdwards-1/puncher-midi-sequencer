// how far from the card's ring the Presets panel hangs, and how far it is
// kept from the window's top and bottom edges
export const PANEL_GAP = 4
export const PANEL_MARGIN = 8

/** Where the panel can go: the card's ring, the window, the panel's height. */
export interface PanelRoom {
  /** the card's ring's top and bottom, in the window */
  cardTop: number
  cardBottom: number
  /** the window's height */
  viewport: number
  /** how tall the panel would be with its list at full height */
  need: number
}

/** Below the card, hung from it, or above it, standing on it. */
export type PanelPlace =
  | { side: "below"; top: number; maxHeight: number }
  | { side: "above"; bottom: number; maxHeight: number }

/**
 * Where the Presets panel goes: below the card where it fits there, so the
 * dots stay in view above it; otherwise above the card where there is more
 * room above than below, standing on the card's top so it never covers the
 * dots; otherwise below. Either way it is no taller than the room on its
 * side, its list scrolling inside it.
 */
export const placePanel = ({
  cardTop,
  cardBottom,
  viewport,
  need,
}: PanelRoom): PanelPlace => {
  const below = Math.max(0, viewport - cardBottom - PANEL_GAP - PANEL_MARGIN)
  const above = Math.max(0, cardTop - PANEL_GAP - PANEL_MARGIN)
  if (need <= below || above <= below) {
    return { side: "below", top: cardBottom + PANEL_GAP, maxHeight: below }
  }
  return {
    side: "above",
    bottom: viewport - cardTop + PANEL_GAP,
    maxHeight: above,
  }
}
