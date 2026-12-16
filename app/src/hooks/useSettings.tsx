import { atom, useAtom, useAtomValue, useSetAtom } from "jotai"
import { atomWithStorage } from "jotai/utils"
import { focusAtom } from "jotai-optics"
import { Language } from "../localize/useLocalization"
import {
  DEFAULT_THEME_CHOICE,
  ThemeChoice,
  themeChoiceFrom,
} from "../theme/Theme"

// Both read every time, not in getters: the dev server's Fast Refresh
// rewrites a getter that calls a hook into a plain property holding the
// function, so there the settings came out as functions and were ignored.
export function useSettings() {
  return {
    language: useAtomValue(languageAtom),
    themeChoice: useAtomValue(themeChoiceAtom),
    setLanguage: useSetAtom(languageAtom),
    setThemeChoice: useSetAtom(themeChoiceAtom),
    actionKeys: useAtomValue(actionKeysAtom),
    setActionKeys: useSetAtom(actionKeysAtom),
  }
}

// atoms with storage
const settingStorageAtom = atomWithStorage<{
  language: Language | null
}>("midiseq.settings", {
  language: null,
})
// as saved, which may be from an older version, or name a theme since gone
const themeStorageAtom = atomWithStorage<unknown>(
  "midiseq.theme",
  DEFAULT_THEME_CHOICE,
)

// Whether H, Y, F and T alone hold the actions (ActionButtons). On unless
// turned off: WCAG 2.1.4 asks that a single-key shortcut can be, as it fires
// on a screen reader's or speech input's stray keys. A key of its own, so a
// settings object saved before it existed needs no migration.
const actionKeysAtom = atomWithStorage<boolean>("midiseq.actionKeys", true)
// A development preview can demonstrate the grid without changing saved settings.
const avatarsAtom =
  import.meta.env.DEV &&
  new URLSearchParams(window.location.search).has("previewAvatars")
    ? atom(true)
    : atomWithStorage("midiseq.stepAvatars", false)
export const useStepAvatars = () => useAtom(avatarsAtom)

// focused atoms
const languageAtom = focusAtom(settingStorageAtom, (optic) =>
  optic.prop("language"),
)
// the theme choice made whole; a change to part of it saves all of it
const themeChoiceAtom = atom(
  (get) => themeChoiceFrom(get(themeStorageAtom)),
  (get, set, change: Partial<ThemeChoice>) =>
    set(themeStorageAtom, {
      ...themeChoiceFrom(get(themeStorageAtom)),
      ...change,
    }),
)
