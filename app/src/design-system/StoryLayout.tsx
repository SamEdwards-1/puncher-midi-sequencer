import type { ReactNode } from "react"

export function StoryLayout({
  title,
  description,
  children,
}: {
  title: string
  description: string
  children: ReactNode
}) {
  return (
    <main className="ds-page">
      <header className="ds-header">
        <div className="ds-eyebrow">◈ Puncher / Design system</div>
        <h1>{title}</h1>
        <p className="ds-muted">{description}</p>
      </header>
      {children}
    </main>
  )
}
