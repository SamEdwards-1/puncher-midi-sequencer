import { ButtonHTMLAttributes, FC, FieldsetHTMLAttributes } from "react"
import { cn } from "./cn"

export type ButtonSize = "md" | "sm" | "field" | "pill" | "icon"

const SIZES: Record<ButtonSize, string> = {
  md: "px-3 text-body",
  sm: "px-[0.6rem] text-small",
  // the height of a select, so it lines up inside a field row
  field: "px-[0.6rem] text-small",
  // a small rounded tag, many to a row
  pill: "px-2 text-small",
  // a glyph alone, as wide as an icon button or a stepper's button
  icon: "w-[1.6rem] flex-none justify-center px-0 text-small",
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  size?: ButtonSize
  active?: boolean
  // the action a dialog is for, filled in the theme colour
  primary?: boolean
}

export const Button: FC<ButtonProps> = ({
  size = "md",
  active = false,
  primary = false,
  className,
  ...props
}) => (
  <button
    type="button"
    data-active={active}
    data-primary={primary}
    data-size={size}
    className={cn(
      "ds-button flex items-center gap-[0.4rem]",
      SIZES[size],
      className,
    )}
    {...props}
  />
)

// A group is read out by its name before its buttons, so it must have one:
// an unnamed fieldset of "-12 | -1 | +1 | +12" tells a screen reader nothing
// of what they do (WCAG 1.3.1). The type holds every bar to it.
type GroupName =
  | { "aria-label": string; "aria-labelledby"?: never }
  | { "aria-labelledby": string; "aria-label"?: never }

export type ButtonGroupProps = Omit<
  FieldsetHTMLAttributes<HTMLFieldSetElement>,
  "aria-label" | "aria-labelledby"
> &
  GroupName & {
    size?: Exclude<ButtonSize, "field" | "pill" | "icon">
  }

const GROUP_HEIGHTS: Record<NonNullable<ButtonGroupProps["size"]>, string> = {
  md: "h-8",
  sm: "h-[1.7rem]",
}

/**
 * Buttons that belong together, joined into one bar with a seam between
 * each. The bar keeps the height of a lone button, its border inside it. A
 * disabled button dims its label, not its fill, so the bar stays whole.
 */
export const ButtonGroup: FC<ButtonGroupProps> = ({
  size = "sm",
  className,
  ...props
}) => (
  <fieldset
    className={cn(
      "m-0 box-border flex min-w-0 flex-none divide-x divide-fg/15 overflow-hidden rounded-control border border-fg/15 bg-background-secondary p-0",
      "*:h-full *:rounded-none *:disabled:text-fg/40 *:disabled:opacity-100",
      // the focus ring inside a button, where the bar's edge can't clip it,
      // and on a lit one a gap in the ground's colour inside it, as the ring
      // has outside a lone button, so a fill in the ring's colour can't hide it
      "*:focus-visible:-outline-offset-2 *:data-[active=true]:focus-visible:shadow-[inset_0_0_0_4px_var(--midiseq-background)]",
      GROUP_HEIGHTS[size],
      className,
    )}
    {...props}
  />
)

export interface IconButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean
  // never a fill: hovering brightens the glyph, and its focus ring is round
  bare?: boolean
}

/**
 * Just a glyph: no fill until it is hovered, and a tint while it is on. The
 * size of a stepper's buttons.
 */
export const IconButton: FC<IconButtonProps> = ({
  active = false,
  bare = false,
  className,
  ...props
}) => (
  <button
    type="button"
    data-active={active}
    data-bare={bare}
    className={cn(
      "ds-icon-button flex h-[1.6rem] w-[1.6rem] flex-none items-center justify-center",
      className,
    )}
    {...props}
  />
)

/** Standalone toggle glyph with a transparent surface in every state. */
export const IconToggleButton: FC<IconButtonProps> = ({
  active = false,
  className,
  ...props
}) => (
  <button
    type="button"
    aria-pressed={active}
    data-active={active}
    className={cn(
      "ds-icon-toggle flex h-[1.6rem] w-[1.6rem] flex-none items-center justify-center",
      className,
    )}
    {...props}
  />
)

export interface ToolbarButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean
  // record turns red rather than blue when it is on
  accent?: "theme" | "record"
  // a glyph alone, in a circle rather than a pill
  round?: boolean
  // its label says its state, so it isn't announced as pressed
  stateInLabel?: boolean
}

/**
 * App-bar pill. It keeps its own height so it never reaches the top or
 * bottom edge of the bar. Given `active`, it is a toggle and says so with
 * `aria-pressed` (4.1.2); without, a plain button. With `stateInLabel`
 * the label changes with the state instead (Play/Pause), and a pressed
 * "Pause" would say it twice, so `active` only lights it.
 */
export const ToolbarButton: FC<ToolbarButtonProps> = ({
  active,
  accent = "theme",
  round = false,
  stateInLabel = false,
  className,
  ...props
}) => (
  <button
    aria-pressed={stateInLabel ? undefined : active}
    data-active={active ?? false}
    data-accent={accent}
    className={cn(
      "ds-toolbar-button flex h-8 flex-none items-center gap-[0.4rem] self-center whitespace-nowrap rounded-full text-small",
      round ? "w-8 justify-center" : "px-4",
      className,
    )}
    {...props}
  />
)
