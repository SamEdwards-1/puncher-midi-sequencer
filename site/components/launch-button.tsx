"use client"

import { ArrowRight } from "lucide-react"
import { track } from "../lib/analytics"
import { appUrlFor } from "../lib/config"
import type { SiteLanguage } from "../lib/i18n"

export function LaunchButton({
  children,
  lang,
}: {
  children: React.ReactNode
  lang: SiteLanguage
}) {
  return (
    <a
      href={appUrlFor(lang)}
      className="primary-button"
      onClick={() => track("launch_app", { link_location: "home" })}
    >
      {children} <ArrowRight size={18} className="flip-rtl" />
    </a>
  )
}
