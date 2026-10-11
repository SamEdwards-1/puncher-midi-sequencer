import type { Meta, StoryObj } from "@storybook/react-vite"
import type { CSSProperties } from "react"
import { useGlobals } from "storybook/preview-api"
import { Button } from "../components/ui/Button"
import { presetById, themePresets } from "./presets"
import { VoiceBadge } from "./SequencerPrimitives"
import { StoryLayout } from "./StoryLayout"
import { ThemeScope } from "./ThemeScope"
import { tokenGroups } from "./tokens"

// the spacing scale's steps, deepest last, as styles.css has them
const SPACING = [
  { step: "grid", px: 42 },
  { step: "section", px: 26 },
  { step: "panel", px: 16 },
  { step: "strip", px: 10 },
  { step: "group", px: 6 },
  { step: "label", px: 4 },
  { step: "bar", px: 2 },
]

const meta = { title: "Foundations/Design language" } satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

export const Overview: Story = {
  render: function Overview() {
    const [globals] = useGlobals()
    return (
      <StoryLayout
        title="A system for making music."
        description="Compact, precise controls. Quiet surfaces. Color with a purpose. Built from Puncher’s default dark theme and shared with the sequencer itself."
      >
        <div className="ds-grid">
          {[
            [
              "01 / Palette",
              "The existing app colors are the foundation. Every surface, voice, jump and collision has an independent CSS variable.",
            ],
            [
              "02 / Meaning",
              "Selection, recording, modulation and voice identity stay distinct. Color is paired with text, shape and pressed states.",
            ],
            [
              "03 / Control",
              "Override the whole palette, a subtree or an individual component. No rebuild, global mutation or second component library.",
            ],
          ].map(([title, text]) => (
            <section className="ds-card" key={title}>
              <h2>{title}</h2>
              <p className="ds-muted">{text}</p>
            </section>
          ))}
        </div>
        <section className="ds-section">
          <h2>The default palette</h2>
          <div className="ds-swatch-grid">
            {[
              "background",
              "background-secondary",
              "theme",
              "fg",
              "record",
              "logo",
            ].map((key) => (
              <div className="ds-swatch" key={key}>
                <div
                  className="ds-swatch-color"
                  style={{ background: `var(--midiseq-${key})` }}
                />
                <div className="ds-swatch-label">
                  {key}
                  <code>
                    {
                      presetById(globals.theme).tokens[
                        key as keyof ReturnType<typeof presetById>["tokens"]
                      ]
                    }
                  </code>
                </div>
              </div>
            ))}
          </div>
        </section>
        <section className="ds-section">
          <h2>How to use the catalog</h2>
          <p className="ds-muted">
            Choose a theme or density from the toolbar. Use the Theme lab to
            edit every color and export CSS. Controls are the app’s actual React
            components; Sequencer contains reusable musical primitives and
            compositions.
          </p>
        </section>
        <section className="ds-section">
          <h2>Typography & rhythm</h2>
          <div className="ds-grid">
            <div className="ds-card">
              <div style={{ fontSize: 24 }}>booksss · Interface</div>
              <div className="font-mono" style={{ fontSize: 24 }}>
                120.00 / C♯4
              </div>
              <p className="ds-muted">
                Proportional labels, monospaced musical values. Both font stacks
                are themeable.
              </p>
            </div>
            <div className="ds-card">
              <h3>booksss weights</h3>
              {[100, 200, 300, 400, 500, 600, 700, 800, 900].map((weight) => (
                <div key={weight} style={{ fontSize: 18, fontWeight: weight }}>
                  {weight} · Voice 1 (C#4) 120.00 BPM
                </div>
              ))}
              <p className="ds-muted">
                One variable font across its wght axis, with kern, case, lnum,
                tnum, zero and ss01 on. dnom and ordn are opt-in:{" "}
                <span className="font-dnom">0123456789</span> · 1
                <span className="font-ordn">st</span>.
              </p>
            </div>
            <div className="ds-card">
              <h3>φ spacing scale</h3>
              <div className="ds-scale">
                {SPACING.map(({ step, px }) => (
                  <div key={step}>
                    <div
                      className="ds-scale-item"
                      style={
                        {
                          "--space": `var(--midiseq-space-${step})`,
                        } as CSSProperties
                      }
                    />
                    <code>{px}</code>
                    <div className="ds-mini-label">{step}</div>
                  </div>
                ))}
              </div>
              <p className="ds-muted">
                16 px, and each step φ apart. The deeper a thing sits, the step
                below it it takes: the grid's breathing, a section's header, a
                panel's insets, a strip's groups, a pair in a group, a name over
                its control, a bar's buttons. As utilities: p-panel, gap-strip
                and the rest.
              </p>
            </div>
          </div>
        </section>
      </StoryLayout>
    )
  },
}

export const ColorTokens: Story = {
  render: function Colors() {
    const [globals] = useGlobals()
    const preset = presetById(globals.theme)
    return (
      <StoryLayout
        title="Color, with a job to do."
        description="The complete live palette. Token names stay stable across themes; values come directly from the app’s stylesheets."
      >
        {Object.entries(tokenGroups).map(([group, tokens]) => (
          <section className="ds-section" key={group}>
            <h2>{group}</h2>
            <div className="ds-swatch-grid">
              {tokens.map((token) => (
                <div key={token} className="ds-swatch">
                  <div
                    className="ds-swatch-color"
                    style={{ background: `var(--midiseq-${token})` }}
                  />
                  <div className="ds-swatch-label">
                    {token}
                    <code className="ds-code">{preset.tokens[token]}</code>
                    <code className="ds-code">--midiseq-{token}</code>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ))}
      </StoryLayout>
    )
  },
}

export const ThemeGallery: Story = {
  render: () => (
    <StoryLayout
      title="One system. Many atmospheres."
      description="Default dark and default light, isolated side by side. Each scope owns its colors, including control states and voice identity."
    >
      <div className="ds-grid">
        {themePresets.map((preset) => (
          <ThemeScope
            key={preset.id}
            tokens={preset.tokens}
            colorScheme={preset.type}
            className="ds-theme-tile"
          >
            <h3>{preset.name}</h3>
            <div className="ds-row">
              <Button primary>Play</Button>
              <Button>Stop</Button>
            </div>
            <div className="ds-row" style={{ marginTop: 16 }}>
              <VoiceBadge voice={0} />
              <VoiceBadge voice={1} />
            </div>
          </ThemeScope>
        ))}
      </div>
    </StoryLayout>
  ),
}
