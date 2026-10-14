"use client"

import { ArrowRight } from "lucide-react"
import { track } from "../lib/analytics"
import { appUrl } from "../lib/config"

export function LaunchButton({ children }: { children: React.ReactNode }) {
  return (
    <a
      href={appUrl}
      className="primary-button"
      onClick={() => track("launch_app", { link_location: "home" })}
    >
      {children} <ArrowRight size={18} className="flip-rtl" />
    </a>
  )
}
