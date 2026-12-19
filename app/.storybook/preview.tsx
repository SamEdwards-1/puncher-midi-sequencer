import type { Preview } from "@storybook/react-vite"
import { presetById, themePresets } from "../src/design-system/presets"
import { ThemeScope } from "../src/design-system/ThemeScope"
import "../src/styles.css"
import "../src/design-system/stories.css"
import "./grid-preview.css"

const preview: Preview = {
  globalTypes: {
    theme: {
      description: "App palette",
      toolbar: {
        icon: "paintbrush",
        dynamicTitle: true,
        items: themePresets.map(({ id, name }) => ({ value: id, title: name })),
      },
    },
    density: {
      description: "Control density",
      toolbar: {
        icon: "grow",
        dynamicTitle: true,
        items: ["compact", "comfortable"],
      },
    },
  },
  initialGlobals: { theme: "dark", density: "compact" },
  decorators: [
    (Story, context) => {
      const preset = presetById(context.globals.theme)
      return (
        <ThemeScope
          tokens={preset.tokens}
          colorScheme={preset.type}
          density={context.globals.density}
          className={
            context.parameters.workstation
              ? "ds-story-root ds-fullscreen"
              : "ds-story-root"
          }
          style={
            context.viewMode === "docs" ? { minHeight: "auto" } : undefined
          }
        >
          <Story />
        </ThemeScope>
      )
    },
  ],
  parameters: {
    layout: "fullscreen",
    controls: { matchers: { color: /(color|background)$/i } },
    options: {
      storySort: {
        order: [
          "Sequencer",
          ["Workstation", "Step pad", "Pattern editor"],
          "Foundations",
          "Controls",
          "Patterns",
        ],
      },
    },
    docs: { toc: true },
    a11y: { test: "todo" },
  },
}
export default preview
