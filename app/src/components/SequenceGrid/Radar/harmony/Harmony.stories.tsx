import { createDefaultPatch } from "@midiseq/core"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { contextFor } from "../shared/metrics"
import { HarmonyDetail } from "./HarmonyDetail"
import { brightness, chromaticism, gravity } from "./index"

const metrics = { brightness, gravity, chromaticism }
const meta = {
  title: "Sequencer/Harmony",
  args: {
    metric: "gravity" as keyof typeof metrics,
    tonic: 0,
    missingScale: false,
  },
  argTypes: {
    metric: { control: "select", options: Object.keys(metrics) },
    tonic: { control: { type: "range", min: 0, max: 11, step: 1 } },
  },
  render: ({ metric: id, tonic, missingScale }) => {
    const metric = metrics[id]
    const notes = (id === "gravity" ? [43, 50, 53, 59] : [41, 50, 56, 60]).map(
      (n) => n + tonic,
    )
    const patch = {
      ...createDefaultPatch(),
      scale: missingScale
        ? null
        : {
            tonic,
            name: "major",
            steps: [0, 2, 4, 5, 7, 9, 11],
            fit: "ignore" as const,
          },
    }
    const ctx = contextFor(
      [notes, [48, 52, 55].map((n) => n + tonic)],
      0,
      patch,
    )
    return (
      <div className="midiseq" style={{ maxWidth: "27rem", padding: "1rem" }}>
        <HarmonyDetail
          {...ctx}
          metric={metric}
          value={metric.score(ctx)}
          original={notes}
          locks={{ bass: false, pitches: false }}
          range={{ start: 0, end: 1 }}
          comparingJump={false}
          ring={1}
        />
      </div>
    )
  },
} satisfies Meta<{
  metric: keyof typeof metrics
  tonic: number
  missingScale: boolean
}>
export default meta
type Story = StoryObj<typeof meta>
export const Gravity: Story = {}
export const Brightness: Story = { args: { metric: "brightness" } }
export const Chromaticism: Story = { args: { metric: "chromaticism" } }
export const NoScale: Story = { args: { missingScale: true } }
