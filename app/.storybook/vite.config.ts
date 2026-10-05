import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

// Keep app-only analytics, bundle budgets and port probing out of Storybook.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { dedupe: ["react", "react-dom"] },
  // The real envelope editor uses the same module workers as the app.
  worker: { format: "es" },
})
