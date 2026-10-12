/**
 * Gives the focus somewhere sensible once a change has taken away the control
 * that had it — a removed row's ×, a field swapped back for its button — so
 * it doesn't fall to the page and send a keyboard user back to the start
 * (WCAG 2.4.3). Call it in the handler that makes the change.
 *
 * It waits a frame, for React and MobX to have put the change on the page,
 * then focuses what `find` returns. It does nothing if the focus has already
 * gone to a control still on the page: something put it there on purpose.
 */
export const focusAfter = (find: () => Element | null | undefined) =>
  requestAnimationFrame(() => {
    const now = document.activeElement
    if (now !== null && now !== document.body && now.isConnected) {
      return
    }
    const next = find()
    if (next instanceof HTMLElement) {
      next.focus({ preventScroll: true })
    }
  })
