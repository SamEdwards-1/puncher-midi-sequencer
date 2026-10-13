/**
 * What a modal (Dialog, Sheet) needs to keep the keyboard inside it, shared
 * so both behave alike (WCAG 2.4.3 focus order, 2.1.2 no trap: Escape and the
 * close buttons always leave).
 *
 * The background is not made `inert`: every modal renders inside #root, so
 * inerting #root would inert the modal too. Instead Tab is wrapped at the
 * modal's edges, the backdrop takes every press, and `aria-modal` hides the
 * rest from screen readers.
 */

// What a modal's own popups are — a list, a menu, a gear's popover — which
// Escape closes before the modal. A list a sheet holds as its content
// (data-sheet-list) is not one.
const POPUP =
  "[role='listbox']:not([data-sheet-list]), [role='menu'], [role='dialog']"

/** Whether one of `modal`'s own popups is open in it. */
export const popupIn = (modal: Element | null) =>
  modal?.querySelector(POPUP) != null

/**
 * Whether another modal is open over `modal`: one after it in the page, as
 * one opened from it is. Non-modal panels with a dialog role (a presets
 * panel, say) don't count: they may well sit after a dialog the top bar
 * opened.
 */
export const modalOver = (modal: Element | null) =>
  modal !== null &&
  [...document.querySelectorAll("[aria-modal='true']")].some(
    (other) =>
      other !== modal &&
      (modal.compareDocumentPosition(other) &
        Node.DOCUMENT_POSITION_FOLLOWING) !==
        0,
  )

const STOPS =
  "button, input:not([type='hidden']), select, textarea, a[href], [tabindex]:not([tabindex='-1'])"

/**
 * Keeps Tab and Shift+Tab going round `container` rather than out to what
 * it covers. Call from a keydown listener; it acts only on Tab.
 */
export const wrapTab = (event: KeyboardEvent, container: HTMLElement) => {
  if (event.key !== "Tab") {
    return
  }
  const stops = [...container.querySelectorAll<HTMLElement>(STOPS)].filter(
    (each) => !each.matches(":disabled") && each.tabIndex >= 0,
  )
  const first = stops[0]
  const last = stops[stops.length - 1]
  const inside = container.contains(document.activeElement)
  if (first === undefined) {
    event.preventDefault()
  } else if (
    event.shiftKey &&
    (!inside ||
      document.activeElement === first ||
      document.activeElement === container)
  ) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && (!inside || document.activeElement === last)) {
    event.preventDefault()
    first.focus()
  }
}
