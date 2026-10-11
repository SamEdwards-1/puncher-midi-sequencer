import type { StorybookConfig } from "@storybook/react-vite"
import { uiFont, uiFontHead, uiFontPath } from "../scripts/uiFont.ts"

const config: StorybookConfig = {
  stories: ["../src/design-system/**/*.stories.tsx"],
  addons: ["@storybook/addon-docs", "@storybook/addon-a11y"],
  framework: {
    name: "@storybook/react-vite",
    options: { builder: { viteConfigPath: ".storybook/vite.config.ts" } },
  },
  core: { disableTelemetry: true },
  // the app's UI font, served and preloaded in the preview as index.html has
  // it; the preview's page is at the root of the build and the server
  previewHead: (head) => `${head}${uiFontHead(uiFontPath())}`,
  viteFinal: (vite) => ({
    ...vite,
    plugins: [...(vite.plugins ?? []), uiFont(undefined, { html: false })],
  }),
}
export default config
