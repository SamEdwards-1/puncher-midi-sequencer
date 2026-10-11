import { describe, expect, it } from "vitest"
import { PANEL_GAP, PANEL_MARGIN, placePanel } from "./presetsPlacement"

// a card 200 tall, its ring from `top`, in a window `viewport` tall
const room = (top: number, viewport: number, need: number) => ({
  cardTop: top,
  cardBottom: top + 200,
  viewport,
  need,
})

describe("placePanel", () => {
  it("hangs below the card where the panel fits there", () => {
    expect(placePanel(room(100, 1000, 500))).toEqual({
      side: "below",
      top: 300 + PANEL_GAP,
      maxHeight: 1000 - 300 - PANEL_GAP - PANEL_MARGIN,
    })
  })

  it("stays below while it fits, however much more room there is above", () => {
    // 188 below, 688 above, and 180 needed
    expect(placePanel(room(700, 1100, 180)).side).toBe("below")
  })

  it("stands on the card's top where it doesn't fit below and there is more room above", () => {
    // 88 below, 588 above
    expect(placePanel(room(600, 900, 500))).toEqual({
      side: "above",
      bottom: 900 - 600 + PANEL_GAP,
      maxHeight: 600 - PANEL_GAP - PANEL_MARGIN,
    })
  })

  it("takes the roomier side where it fits on neither, to scroll its list there", () => {
    // 288 below, 188 above: below, squeezed
    expect(placePanel(room(200, 700, 600))).toEqual({
      side: "below",
      top: 400 + PANEL_GAP,
      maxHeight: 288,
    })
    // 88 below, 388 above: above, squeezed
    expect(placePanel(room(400, 700, 600))).toEqual({
      side: "above",
      bottom: 300 + PANEL_GAP,
      maxHeight: 388,
    })
  })

  it("keeps below where both sides have the same room", () => {
    expect(placePanel(room(250, 700, 600)).side).toBe("below")
  })

  it("never asks for a negative height, the card off the window's edge", () => {
    const place = placePanel(room(-300, 700, 400))
    expect(place.side).toBe("below")
    expect(place.maxHeight).toBeGreaterThanOrEqual(0)
    expect(placePanel(room(800, 700, 400))).toMatchObject({
      side: "above",
      maxHeight: 800 - PANEL_GAP - PANEL_MARGIN,
    })
  })
})
