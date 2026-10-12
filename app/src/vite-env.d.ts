/// <reference types="vite/client" />

// the saved theme projects, built into themes (scripts/savedThemes.ts)
declare module "virtual:puncher-themes" {
  export const savedThemes: {
    id: string
    name: string
    type: "dark" | "light"
    source: "project"
  }[]
  export const savedThemesCSS: string
}
