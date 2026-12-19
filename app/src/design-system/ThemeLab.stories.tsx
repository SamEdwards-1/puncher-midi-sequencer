import type { Meta, StoryObj } from "@storybook/react-vite"
import { useId, useState } from "react"
import { useGlobals } from "storybook/preview-api"
import { Button } from "../components/ui/Button"
import { ComboBox } from "../components/ui/ComboBox"
import { presetById, themePresets } from "./presets"
import { SequencerDemo } from "./SequencerDemo"
import { StoryLayout } from "./StoryLayout"
import { ThemeScope } from "./ThemeScope"
import {
  componentTokens,
  type DesignToken,
  exportThemeCSS,
  type TokenOverrides,
  tokenGroups,
} from "./tokens"

function TokenInput({
  token,
  value,
  onChange,
}: {
  token: DesignToken
  value: string
  onChange: (value: string) => void
}) {
  const id = useId()
  const [draft, setDraft] = useState(value)
  const property =
    token === "radius"
      ? "border-radius"
      : token === "control-height"
        ? "height"
        : token.endsWith("-opacity")
          ? "opacity"
          : token.includes("font")
            ? "font-family"
            : "color"
  const valid = draft === "" || CSS.supports(property, draft)
  return (
    <div className="ds-token-row">
      <label htmlFor={id}>{token}</label>
      <input
        id={id}
        className="ds-token-input"
        value={draft}
        placeholder="inherit"
        aria-invalid={!valid}
        title={`--midiseq-${token}`}
        onChange={(event) => {
          const next = event.target.value
          setDraft(next)
          if (next === "" || CSS.supports(property, next)) onChange(next)
        }}
      />
      {!valid && (
        <output style={{ gridColumn: "1 / -1", color: "var(--midiseq-red)" }}>
          Enter a valid CSS {property}. Preview keeps the last valid value.
        </output>
      )}
    </div>
  )
}

function ThemeLab({ initialTheme }: { initialTheme: string }) {
  const [presetId, setPresetId] = useState(initialTheme)
  const [overrides, setOverrides] = useState<TokenOverrides>({})
  const [revision, setRevision] = useState(0)
  const [radius, setRadius] = useState("4px")
  const preset = presetById(presetId)
  const tokens = { ...preset.tokens, radius, ...overrides }
  const css = exportThemeCSS(tokens)
  const reset = (id: string) => {
    setPresetId(id)
    setOverrides({})
    setRadius("4px")
    setRevision((value) => value + 1)
  }
  const download = () => {
    const url = URL.createObjectURL(new Blob([css], { type: "text/css" }))
    const link = document.createElement("a")
    link.href = url
    link.download = `puncher-${presetId}-theme.css`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <StoryLayout
      as="div"
      title="Make it your own."
      description="Start with Default Dark or Default Light. Tune every color independently, see it in a musical context, and take the result with you as CSS."
    >
      <div className="ds-row" style={{ marginBottom: 24 }}>
        <ComboBox
          aria-label="Base theme"
          value={presetId}
          onChange={reset}
          options={themePresets.map(({ id, name }) => ({
            value: id,
            label: name,
          }))}
        />
        <ComboBox
          aria-label="Corner radius"
          value={radius}
          onChange={setRadius}
          options={["0px", "2px", "4px", "8px", "12px"].map((value) => ({
            value,
            label: `Corners · ${value}`,
          }))}
        />
        <Button onClick={() => reset(presetId)}>Reset changes</Button>
        <Button primary onClick={download}>
          Download theme CSS
        </Button>
      </div>
      <div className="ds-workbench">
        <div>
          <ThemeScope
            tokens={tokens}
            colorScheme={preset.type}
            className="ds-card"
          >
            <SequencerDemo />
          </ThemeScope>
          <section className="ds-section">
            <h2>Portable by design</h2>
            <p className="ds-muted">
              Apply this CSS to a .midiseq-theme wrapper, or pass the same token
              names to ThemeScope. Colors accept hex, RGB, HSL, OKLCH and CSS
              variables. Empty component overrides inherit the palette.
            </p>
            <textarea
              aria-label="Exported theme CSS"
              className="ds-export"
              readOnly
              value={css}
              spellCheck={false}
            />
          </section>
        </div>
        <aside className="ds-card ds-inspector" aria-label="Theme token editor">
          <h2>Theme tokens</h2>
          <p className="ds-muted">Changes stay inside the preview.</p>
          {[
            ...Object.entries(tokenGroups),
            [
              "Component overrides",
              componentTokens.filter((token) => token !== "radius"),
            ],
          ].map(([group, keys]) => (
            <details key={group as string} open={group === "Actions"}>
              <summary>{group as string}</summary>
              {(keys as readonly DesignToken[]).map((token) => (
                <TokenInput
                  key={`${revision}-${token}`}
                  token={token}
                  value={tokens[token] ?? ""}
                  onChange={(value) =>
                    setOverrides((previous) => {
                      const next = { ...previous }
                      if (value === "") delete next[token]
                      else next[token] = value
                      return next
                    })
                  }
                />
              ))}
            </details>
          ))}
        </aside>
      </div>
    </StoryLayout>
  )
}

const meta = { title: "Foundations/Theme lab" } satisfies Meta
export default meta
export const Playground: StoryObj<typeof meta> = {
  render: function Lab() {
    const [globals] = useGlobals()
    return <ThemeLab key={globals.theme} initialTheme={globals.theme} />
  },
}
