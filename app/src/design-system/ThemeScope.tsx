import type { HTMLAttributes } from "react"
import { cn } from "../components/ui/cn"
import { type TokenOverrides, tokenStyle } from "./tokens"

export interface ThemeScopeProps extends HTMLAttributes<HTMLDivElement> {
  tokens?: TokenOverrides
  density?: "compact" | "comfortable"
  colorScheme?: "dark" | "light"
}

/** Inherits the app palette; overrides stay inside this subtree, including nested scopes. */
export function ThemeScope({
  tokens = {},
  density,
  colorScheme,
  className,
  style,
  ...props
}: ThemeScopeProps) {
  return (
    <div
      {...props}
      data-density={density}
      className={cn("midiseq midiseq-theme", className)}
      style={{ colorScheme, ...tokenStyle(tokens), ...style }}
    />
  )
}
