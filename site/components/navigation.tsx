"use client"

import { ArrowUpRight, AudioLines } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { track } from "../lib/analytics"
import { appUrlFor } from "../lib/config"
import { localized, type SiteLanguage, stringsFor } from "../lib/i18n"

export type NavItem = { slug: string; title: string; group: string }

export function Navigation({
  items,
  lang,
  onNavigate,
}: {
  items: NavItem[]
  lang: SiteLanguage
  onNavigate?: () => void
}) {
  const t = stringsFor(lang)
  const pathname = usePathname()
  const groups = [...new Set(items.map((item) => item.group))]
  return (
    <nav aria-label={t.header.documentation} className="doc-nav">
      <Link
        href={localized(lang, "/")}
        onClick={onNavigate}
        className="nav-overview"
      >
        <AudioLines size={16} /> {t.navigation.overview}
      </Link>
      {groups.map((group) => (
        <div className="nav-group" key={group}>
          <h2>{group}</h2>
          {items
            .filter((item) => item.group === group)
            .map((item) => (
              <Link
                key={item.slug}
                href={localized(lang, `/docs/${item.slug}`)}
                onClick={onNavigate}
                aria-current={
                  pathname === localized(lang, `/docs/${item.slug}`)
                    ? "page"
                    : undefined
                }
              >
                {item.title}
              </Link>
            ))}
        </div>
      ))}
      <a
        href={appUrlFor(lang)}
        className="nav-launch"
        onClick={() => track("launch_app", { link_location: "navigation" })}
      >
        {t.navigation.backToMusic} <ArrowUpRight size={15} />
      </a>
    </nav>
  )
}
