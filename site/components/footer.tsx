import Link from "next/link"

export function Footer() {
  return (
    <footer className="site-footer">
      <span>
        PUNCHER <span className="text-muted">/ A browser MIDI sequencer.</span>
      </span>
      <div>
        <Link href="/docs/shortcuts">Shortcuts</Link>
      </div>
    </footer>
  )
}
