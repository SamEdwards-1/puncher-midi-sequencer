import {
  MAX_ACCENT_AMOUNT,
  MIN_ACCENT_AMOUNT,
  sequenceCCs,
} from "@midiseq/core"
import { FC, useMemo } from "react"
import { useAccentAmount } from "../../hooks/useAccentAmount"
import { useImportSettings } from "../../hooks/useImportSettings"
import { useMobxGetter } from "../../hooks/useMobxSelector"
import { usePatch } from "../../hooks/usePatch"
import { useSettings } from "../../hooks/useSettings"
import { useStores } from "../../hooks/useStores"
import {
  LANGUAGE_NAMES,
  LANGUAGES,
  Language,
} from "../../localize/localization"
import {
  Localized,
  useCurrentLanguage,
  useLocalization,
} from "../../localize/useLocalization"
import { usePlatformUI } from "../../platform/PlatformUI"
import { IMPORT_SNAPS } from "../../stores/ImportSettingsStore"
import { THEME_MODES, ThemeKind, themesOfKind } from "../../theme/Theme"
import { ExportOptions } from "../FileMenu/ExportOptions"
import { Button } from "../ui/Button"
import { Checkbox } from "../ui/Checkbox"
import { cn } from "../ui/cn"
import { Dialog } from "../ui/Dialog"
import { Select } from "../ui/Select"
import { Stepper } from "../ui/Stepper"
import { MIDISettings } from "./MIDISettings"

// The licences of what the editor is built from, put together when it is
// built (scripts/generate-notices.mjs) and served beside it.
const NOTICES_URL = `${import.meta.env.BASE_URL}THIRD-PARTY-NOTICES.txt`

// a name beside its control, or over it on a phone, where the control
// needs the whole width (WCAG 1.4.10)
const ROW = "grid gap-1 sm:grid-cols-[6rem_1fr] sm:items-center sm:gap-3"

// Typed like the tempo: "25", "±25" and "+25" all mean the same thing.
const parseAmount = (text: string) => {
  const number = Number.parseFloat(text.replace(/[^0-9.]/g, ""))
  return Number.isFinite(number) ? Math.round(number) : null
}

const GeneralSettings: FC = () => {
  const { AuditionSettings } = usePlatformUI()
  const { accentAmount, setAccentAmount } = useAccentAmount()
  const { setLanguage, actionKeys, setActionKeys } = useSettings()
  // the browser's until one is chosen here
  const language = useCurrentLanguage()
  const localized = useLocalization()

  return (
    <div className="flex flex-col gap-3 text-body text-fg-secondary">
      {/* biome-ignore lint/a11y/noLabelWithoutControl: the select is the row */}
      <label className={ROW}>
        {localized["sequencer-language"]}
        <Select
          value={language}
          onChange={(event) => setLanguage(event.target.value as Language)}
        >
          {LANGUAGES.map((each) => (
            <option key={each} value={each} lang={each}>
              {LANGUAGE_NAMES[each]}
            </option>
          ))}
        </Select>
      </label>
      <div className={ROW}>
        <span>{localized["sequencer-accent-amount"]}</span>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <div className="w-32 flex-none">
            <Stepper
              label={localized["sequencer-accent-amount"]}
              value={accentAmount}
              min={MIN_ACCENT_AMOUNT}
              max={MAX_ACCENT_AMOUNT}
              format={(amount) => `±${amount}`}
              parse={parseAmount}
              onChange={setAccentAmount}
            />
          </div>
          <span className="text-small text-fg-tertiary">
            <Localized name="sequencer-accent-amount-hint" />
          </span>
        </div>
      </div>
      {/* WCAG 2.1.4: the action buttons' single-key shortcuts can be
          turned off. Its note on a line of its own, too long for the
          checkbox's own, which cuts it short */}
      <div className="flex flex-col gap-1">
        <Checkbox
          label={localized["sequencer-action-keys"]}
          checked={actionKeys}
          onChange={setActionKeys}
        />
        <p className="m-0 text-small text-fg-tertiary">
          <Localized name="sequencer-action-keys-note" />
        </p>
      </div>
      {AuditionSettings !== null && <AuditionSettings />}
    </div>
  )
}

// Light, dark or the system's way, and the theme to wear for each: the
// dark one's list is the dark themes, the light one's the light. Only the
// ones the mode can reach are shown.
const ThemeSettings: FC = () => {
  const { themeChoice, setThemeChoice } = useSettings()
  const localized = useLocalization()
  const { mode } = themeChoice

  const picker = (kind: ThemeKind) => (
    // biome-ignore lint/a11y/noLabelWithoutControl: the select is the row
    <label className={ROW}>
      {localized[`sequencer-theme-${kind}-theme`]}
      <Select
        value={themeChoice[kind]}
        onChange={(event) => setThemeChoice({ [kind]: event.target.value })}
      >
        {themesOfKind(kind).map((theme) => (
          <option key={theme.id} value={theme.id}>
            {"name" in theme
              ? theme.name
              : localized["sequencer-theme-default"]}
          </option>
        ))}
      </Select>
    </label>
  )

  return (
    <div className="flex flex-col gap-3 text-body text-fg-secondary">
      <div className={ROW}>
        <span>{localized["sequencer-theme-mode"]}</span>
        {/* a named group, its fieldset's own frame taken off (1.3.1) */}
        <fieldset
          aria-label={localized["sequencer-theme-mode"]}
          className="m-0 flex min-w-0 flex-wrap gap-1 border-0 p-0"
        >
          {THEME_MODES.map((option) => (
            <Button
              key={option}
              type="button"
              size="sm"
              active={mode === option}
              aria-pressed={mode === option}
              onClick={() => setThemeChoice({ mode: option })}
            >
              <Localized name={`sequencer-theme-mode-${option}`} />
            </Button>
          ))}
        </fieldset>
      </div>
      {mode === "system" && (
        <p className="m-0 -mt-1 text-small text-fg-tertiary sm:ps-[calc(6rem+0.75rem)]">
          <Localized name="sequencer-theme-system-hint" />
        </p>
      )}
      {mode !== "light" && picker("dark")}
      {mode !== "dark" && picker("light")}
    </div>
  )
}

// The export's settings, with the CCs of the sequence as it stands.
const ExportSettings: FC = () => {
  const patch = usePatch()
  const ccs = useMemo(() => sequenceCCs(patch), [patch])
  return (
    <div className="flex flex-col gap-4">
      <p className="m-0 text-small text-fg-tertiary">
        <Localized name="sequencer-export-settings-hint" />
      </p>
      <ExportOptions ccs={ccs} passes />
    </div>
  )
}

// Where a MIDI import starts.
const ImportSettings: FC = () => {
  const settings = useImportSettings()
  const localized = useLocalization()
  return (
    <div className="flex flex-col gap-2 text-body text-fg-secondary">
      <p className="m-0 mb-2 text-small text-fg-tertiary">
        <Localized name="sequencer-import-settings-hint" />
      </p>
      <Checkbox
        label={localized["sequencer-import-skip-drums"]}
        note={localized["sequencer-import-skip-drums-note"]}
        checked={settings.skipDrums}
        onChange={(on) => settings.set("skipDrums", on)}
      />
      <Checkbox
        label={localized["sequencer-import-ccs-default"]}
        checked={settings.ccs}
        onChange={(on) => settings.set("ccs", on)}
      />
      <Checkbox
        label={localized["sequencer-import-loop"]}
        checked={settings.loop}
        onChange={(on) => settings.set("loop", on)}
      />
      <Checkbox
        label={localized["sequencer-import-tempo"]}
        checked={settings.fileTempo}
        onChange={(on) => settings.set("fileTempo", on)}
      />
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-small">
          <Localized name="sequencer-import-min-velocity" />
        </span>
        <div className="w-32 flex-none">
          <Stepper
            label={localized["sequencer-import-min-velocity"]}
            value={settings.minVelocity}
            min={1}
            max={127}
            onChange={(value) => settings.set("minVelocity", value)}
          />
        </div>
        <span className="text-small text-fg-tertiary">
          <Localized name="sequencer-import-min-velocity-note" />
        </span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-small">
          <Localized name="sequencer-import-snap-setting" />
        </span>
        <fieldset
          aria-label={localized["sequencer-import-snap-setting"]}
          className="m-0 flex min-w-0 flex-wrap gap-1 border-0 p-0"
        >
          {IMPORT_SNAPS.map((snap) => (
            <Button
              key={snap}
              type="button"
              size="sm"
              active={settings.snap === snap}
              aria-pressed={settings.snap === snap}
              onClick={() => settings.set("snap", snap)}
            >
              <Localized name={`sequencer-import-snap-${snap}`} />
            </Button>
          ))}
        </fieldset>
      </div>
    </div>
  )
}

// What isn't the sequencer's: the licences it is built from.
const AboutSettings: FC = () => (
  <div className="flex flex-col gap-2 text-body text-fg-secondary">
    <p className="m-0 text-small text-fg-tertiary">
      <Localized name="sequencer-about-notices-hint" />
    </p>
    <p className="m-0">
      {/* styled as the app's other inline links, as the SoundFont credit's */}
      <a
        href={NOTICES_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="text-fg-secondary underline hover:text-fg"
      >
        <Localized name="sequencer-third-party-notices" />
      </a>
    </p>
  </div>
)

export const SettingsDialog: FC<{ onClose: () => void }> = ({ onClose }) => {
  // General the first time, then the group that was open last
  const { settingsTab } = useStores()
  const saved = useMobxGetter(settingsTab, "tab")
  // the platform's tabs: the plugin has no SoundFont tab, so a tab saved by
  // the browser that it lacks opens on the first; its MIDI tab is the host's
  // (#470), a slot rather than a platform check
  const {
    settingsTabs,
    SoundFontSettings,
    MIDISettings: PlatformMIDISettings,
  } = usePlatformUI()
  const tab = settingsTabs.includes(saved) ? saved : settingsTabs[0]
  const setTab = settingsTab.set
  const localized = useLocalization()

  return (
    <Dialog
      title={localized["sequencer-settings"]}
      closeLabel={localized["sequencer-settings-close"]}
      onClose={onClose}
      fixedHeight
      stacked
    >
      {/* scrolled on its own in a window too short for it, its room the
          focus rings'; on a phone a row over the page, scrolled sideways,
          which leaves the page the dialog's whole width (1.4.10) */}
      <nav className="-m-1.5 flex flex-none gap-1 overflow-x-auto p-1.5 sm:w-28 sm:flex-col sm:overflow-x-visible sm:overflow-y-auto">
        {settingsTabs.map((name) => (
          <button
            key={name}
            type="button"
            aria-pressed={tab === name}
            onClick={() => setTab(name)}
            className={cn(
              "flex-none whitespace-nowrap rounded-control px-3 py-2 text-start text-body sm:whitespace-normal",
              tab === name
                ? "bg-background-secondary text-fg"
                : "text-fg-secondary hover:bg-highlight",
            )}
          >
            <Localized name={`sequencer-settings-${name}`} />
          </button>
        ))}
      </nav>
      <div className="min-h-0 flex-1 overflow-y-auto pe-1 pb-2">
        {tab === "general" ? (
          <GeneralSettings />
        ) : tab === "theme" ? (
          <ThemeSettings />
        ) : tab === "midi" ? (
          PlatformMIDISettings !== null ? (
            <PlatformMIDISettings />
          ) : (
            <MIDISettings />
          )
        ) : tab === "soundfont" && SoundFontSettings !== null ? (
          <SoundFontSettings />
        ) : tab === "export" ? (
          <ExportSettings />
        ) : tab === "import" ? (
          <ImportSettings />
        ) : (
          <AboutSettings />
        )}
      </div>
    </Dialog>
  )
}
