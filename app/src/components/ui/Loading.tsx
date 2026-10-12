import { FC } from "react"
import { Button } from "./Button"

/**
 * A spinner over the app, saying what it is waiting for, while `label` is
 * set. It spins by transform, which the browser keeps turning even while
 * the page is busy.
 *
 * Keep it rendered with a null `label` while there is nothing to wait for:
 * its `<output>` then stays in the page, empty and out of sight, so a
 * screen reader is listening to it before the label arrives (#303) — a live
 * region that appears along with its text is often not read. The overlay's
 * boxes are the same elements either way, `display: contents` while idle,
 * so the output is never remounted.
 */
export const Loading: FC<{
  label: string | null
  onCancel?: () => void
  cancelLabel?: string
}> = ({ label, onCancel, cancelLabel }) => {
  const open = label !== null
  return (
    <div
      className={
        open
          ? "fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4"
          : "contents"
      }
    >
      <div
        className={
          open
            ? "flex items-center gap-3 rounded-lg border border-popup-border bg-background px-5 py-4 text-body text-fg shadow-[0_1rem_3rem_var(--midiseq-shadow)]"
            : "contents"
        }
      >
        {/* an output is a status region already, read out as it changes */}
        <output className={open ? "flex items-center gap-3" : "sr-only"}>
          {open && (
            <span
              aria-hidden
              className="h-5 w-5 flex-none rounded-full border-2 border-fg-tertiary border-t-theme motion-safe:animate-spin"
            />
          )}
          {label}
        </output>
        {open && onCancel && <Button onClick={onCancel}>{cancelLabel}</Button>}
      </div>
    </div>
  )
}
