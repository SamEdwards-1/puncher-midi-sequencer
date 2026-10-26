import { NO_AUDIO_UI, PlatformUI } from "../platform/PlatformUI"

/**
 * The plugin editor's UI slots: no instrument picker, SoundFont settings or
 * audio render, and no MIDI settings tab — the host routes the plugin's MIDI
 * and drives its clock, and there is no Web MIDI to set up. The transport
 * is the host's: shown, never pressed (#451).
 */
export const PLUGIN_UI: PlatformUI = {
  ...NO_AUDIO_UI,
  settingsTabs: NO_AUDIO_UI.settingsTabs.filter((tab) => tab !== "midi"),
  hostTransport: true,
}
