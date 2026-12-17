import { FC } from "react"
import { useImportSettings } from "../../hooks/useImportSettings"
import { Localized, useLocalization } from "../../localize/useLocalization"
import {
  IMPORT_SNAPS,
  ImportSettingKey,
  ImportSettingValues,
} from "../../stores/ImportSettingsStore"
import { Button } from "../ui/Button"
import { Checkbox } from "../ui/Checkbox"
import { Stepper } from "../ui/Stepper"

/**
 * Where a MIDI import starts: the fields of Settings → MIDI Import, which the
 * import dialog shows too. They write the saved settings (ImportSettingsStore);
 * `onSet` hears each change after it is saved, so the import dialog can bring
 * the import it has open into line.
 */
export const ImportSettings: FC<{
  onSet?: <K extends ImportSettingKey>(
    key: K,
    value: ImportSettingValues[K],
  ) => void
}> = ({ onSet }) => {
  const saved = useImportSettings()
  const settings = {
    ...saved,
    set: <K extends ImportSettingKey>(
      key: K,
      value: ImportSettingValues[K],
    ) => {
      saved.set(key, value)
      onSet?.(key, value)
    },
  }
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
