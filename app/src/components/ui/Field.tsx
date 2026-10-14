import {
  FC,
  HTMLAttributes,
  MouseEvent as ReactMouseEvent,
  ReactNode,
} from "react"
import { cn } from "./cn"
import { SineWaveIcon } from "./mdi"
import { GUTTER_RIGHT } from "./Panel"

// A label and its control, the controls of a column of rows lined up past
// the longest label. The row is a named group, so what sits beside a label
// can show itself while the label is hovered.
const ROW =
  "group/field flex items-center py-[0.3rem] text-body text-fg-secondary"
const LABEL = "order-1 min-w-0 max-w-[5.5rem]"
const ASIDE = "order-2 mr-0.5 flex flex-none items-center"
// a grid of one, so the control is stretched across it as it always was
const CONTROL =
  "ds-field-control order-3 ml-auto grid w-[calc(100%-6rem)] flex-none"

export const Fields: FC<{ children: ReactNode }> = ({ children }) => (
  <div className={cn("flex flex-col pl-4", GUTTER_RIGHT, "pt-2 pb-3")}>
    {children}
  </div>
)

/**
 * While a field shows its step's envelope value, an envelope mark after its
 * label and words for it, so the value isn't told only by its colour (1.4.1).
 */
const LiveMark: FC<{ live: boolean; label?: string }> = ({ live, label }) =>
  live ? (
    <>
      <SineWaveIcon
        aria-hidden
        size={12}
        data-live-mark
        className="ml-1 inline align-[-0.1em] text-envelope"
      />
      {label !== undefined && <span className="sr-only"> {label}</span>}
    </>
  ) : null

interface FieldProps {
  label: string
  aside?: ReactNode
  // the control shows a value a step's envelope has the setting at
  live?: boolean
  // said after the label while `live`, as "from the step's envelope"
  liveLabel?: string
  // what the control's box takes, such as handlers for what is done to it
  control?: HTMLAttributes<HTMLDivElement>
  children: ReactNode
}

/**
 * A click on the label's text goes to a stepper's value. A label hands its
 * click to its first labelable control, and a Stepper's first is its down
 * button (its DOM runs in the order it is drawn), so without this a click on
 * "Tempo" would lower the tempo. Cancelling the click cancels that hand-on.
 */
const toSpinbutton = (event: ReactMouseEvent<HTMLLabelElement>) => {
  if (!(event.target as Element).closest("[data-field-label]")) {
    return
  }
  const spin = event.currentTarget.querySelector<HTMLElement>(
    '[role="spinbutton"]',
  )
  if (spin !== null) {
    event.preventDefault()
    spin.focus()
  }
}

/**
 * A row of a setting: its label, and the control the label names. `aside`
 * sits just after the label — outside it, so it takes no part in naming the
 * control, though it shows between the two.
 */
export const Field: FC<FieldProps> = ({
  label,
  aside,
  live = false,
  liveLabel,
  control,
  children,
}) => (
  <div className={ROW}>
    {/* biome-ignore lint/a11y/noLabelWithoutControl: the control is the children */}
    <label className="contents" onClick={toSpinbutton}>
      <span data-field-label className={LABEL}>
        {label}
        <LiveMark live={live} label={liveLabel} />
      </span>
      <div {...control} className={CONTROL} data-live={live}>
        {children}
      </div>
    </label>
    {aside !== undefined && <span className={ASIDE}>{aside}</span>}
  </div>
)

// The same row for controls that are buttons: a label would lend them its
// own text as their name.
export const ButtonField: FC<FieldProps> = ({
  label,
  aside,
  live = false,
  liveLabel,
  control,
  children,
}) => (
  <div className={ROW}>
    <span data-field-label className={LABEL}>
      {label}
      <LiveMark live={live} label={liveLabel} />
    </span>
    {aside !== undefined && <span className={ASIDE}>{aside}</span>}
    <div {...control} className={CONTROL} data-live={live}>
      {children}
    </div>
  </div>
)
