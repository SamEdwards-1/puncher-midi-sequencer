import Link from "next/link"
import { localized, type SiteLanguage, stringsFor } from "../lib/i18n"

export function Footer({ lang }: { lang: SiteLanguage }) {
  const t = stringsFor(lang).footer
  return (
    <footer className="site-footer">
      <span>
        PUNCHER <span className="text-muted">/ {t.tagline}</span>
      </span>
      <div>
        <Link href={localized(lang, "/docs/shortcuts")}>{t.shortcuts}</Link>
      </div>
    </footer>
  )
}
