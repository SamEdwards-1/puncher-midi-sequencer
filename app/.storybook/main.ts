import type { StorybookConfig } from "@storybook/react-vite"
import { uiFontStyle } from "../scripts/uiFont.ts"

const config: StorybookConfig = {
  stories: ["../src/design-system/**/*.stories.tsx"],
  addons: ["@storybook/addon-docs", "@storybook/addon-a11y"],
  framework: {
    name: "@storybook/react-vite",
    options: { builder: { viteConfigPath: ".storybook/vite.config.ts" } },
  },
  core: { disableTelemetry: true },
  // the app's UI font, inlined in the preview's head as index.html has it
  previewHead: (head) => `${head}${uiFontStyle()}`,
}
export default config
