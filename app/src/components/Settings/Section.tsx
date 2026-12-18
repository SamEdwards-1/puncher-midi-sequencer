import { FC, ReactNode } from "react"

/** A titled group in a settings tab. */
export const Section: FC<{ name: string; children: ReactNode }> = ({
  name,
  children,
}) => (
  <section className="flex flex-col gap-1 pt-4 first:pt-0">
    <h3 className="m-0 text-small font-semibold text-fg">{name}</h3>
    {children}
  </section>
)
