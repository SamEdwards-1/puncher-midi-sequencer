import { useEffect, useRef } from "react"
import { track } from "../services/analytics"
import type { SettingsTab } from "../stores/SettingsTabStore"

// Stable identifiers only. Dialog titles can include user filenames.
export type Feature =
  | `settings_${SettingsTab}`
  | "chord_progression"
  | "midi_import"
  | "midi_export"
  | "step_midi_export"
  | "audio_export"
  | "rhythm_presets"
  | "preset_list"
  | "modulation"
  | "envelope_point"
  | "sequence_settings"
  | "voice_settings"
  | "voice_more"
  | "dot_options"
  | "jump_rule"
  | "time_signature"
  | "step_editor"

// A mounted panel can change tabs, close and reopen. Ignore ordinary
// rerenders and Strict Mode's replay of the mount effect.
export function useFeatureOpen(target: Feature, open = true) {
  const previous = useRef<Feature | null>(null)
  useEffect(() => {
    if (open && previous.current !== target) track("feature_open", { target })
    previous.current = open ? target : null
  }, [open, target])
}
