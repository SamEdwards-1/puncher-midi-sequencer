import { FC, ReactNode, useId, useLayoutEffect, useRef } from "react"
import { cn } from "./cn"
import { CheckIcon, MinusIcon } from "./mdi"

/**
 * A ticked box with its label beside it, the whole row clickable. A note
 * after the label says why one is off, or what it holds. Mixed is the third
 * state of a box standing for several — some of them ticked — and shows a
 * dash; the input only takes it from script, so it is set there.
 */
export const Checkbox: FC<{
  label: ReactNode
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
  mixed?: boolean
  note?: ReactNode
}> = ({ label, checked, onChange, disabled = false, mixed = false, note }) => {
  const input = useRef<HTMLInputElement>(null)
  const noteId = useId()
  useLayoutEffect(() => {
    if (input.current !== null) {
      input.current.indeterminate = mixed
    }
  }, [mixed])

  return (
    <label
      data-disabled={disabled}
      className={cn(
        "ds-checkbox-label flex items-center gap-3 py-[0.3rem] text-body text-fg",
        disabled ? "cursor-default" : "cursor-pointer",
      )}
    >
      <span className="ds-checkbox relative inline-flex h-4 w-4 flex-none items-center justify-center border">
        <input
          ref={input}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          // Named by the label's text around it, never an aria-label, which
          // would hide the note; the note is its description, so why a box
          // is off ("voice off", "no tempo") is read too (1.3.1).
          aria-describedby={note === undefined ? undefined : noteId}
          onChange={(event) => onChange(event.target.checked)}
          className={cn(
            "absolute inset-0 z-[1] m-0 h-full w-full opacity-0",
            disabled ? "cursor-default" : "cursor-pointer",
          )}
        />
        {mixed ? <MinusIcon size={12} /> : checked && <CheckIcon size={12} />}
      </span>
      {label}
      {note !== undefined && (
        // Wraps rather than being cut off, so all of it can be seen. Hidden
        // from the label's text, so it isn't read twice, as part of the
        // name and again as the description, which still reads it.
        <span
          id={noteId}
          aria-hidden
          className="min-w-0 text-small text-fg-tertiary"
        >
          {note}
        </span>
      )}
    </label>
  )
}
