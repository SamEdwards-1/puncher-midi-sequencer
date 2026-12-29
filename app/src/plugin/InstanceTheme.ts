/**
 * The plug-in instance's own theme choice (#569), the plug-in's
 * AppPlatform.theme: kept in native's saved state (plugin/StateChunk.h
 * 'THEM'), so it comes back with the set, a device preset or a duplicated
 * track, and a choice here changes this instance only.
 *
 * Why not local storage alone: every Puncher in a host shares one WebView2
 * data folder, so `midiseq.theme` there is one value for all of them. It
 * stays as the default a new instance starts from: the theme last chosen in
 * any instance (issue #569). This store reads it only when native has none
 * saved, and writes it on every choice; it never follows it while open, so
 * a choice in another instance's editor leaves this one alone.
 *
 * A saved choice naming a theme this build lacks (a studio theme removed
 * later) is made whole by themeChoiceFrom: the default of its kind.
 */
import type { ThemeSource } from "../platform/Platform"
import { defaultStorage, read, write } from "../stores/storage"
import { type ThemeChoice, themeChoiceFrom } from "../theme/Theme"
import type { BridgeConnection } from "./nativeBridge"

/** The key the browser app keeps its theme under (hooks/useSettings.tsx). */
export const THEME_STORAGE_KEY = "midiseq.theme"

export class InstanceTheme implements ThemeSource {
  private choice: ThemeChoice
  private readonly listeners = new Set<() => void>()
  private readonly stopListening: () => void

  constructor(
    private readonly connection: BridgeConnection,
    private readonly shared: Storage | null = defaultStorage(),
  ) {
    const saved = connection.ready.theme
    this.choice = themeChoiceFrom(saved ?? this.readShared())
    // none saved (a new instance, or one saved before #569): this instance
    // takes the shared default now, so a later choice elsewhere can't
    // change it
    if (saved == null) this.send()
    this.stopListening = connection.subscribe((message) => {
      if (message.type !== "theme") return
      // a restore while the editor is open; one without a theme loads the
      // default a new instance would, and saves it as this instance's
      this.adopt(themeChoiceFrom(message.theme ?? this.readShared()))
      if (message.theme === null) this.send()
    })
  }

  readonly get = () => this.choice

  readonly set = (choice: ThemeChoice) => {
    this.adopt(themeChoiceFrom(choice))
    this.send()
    // full or blocked storage loses only a new instance's default
    write(this.shared, THEME_STORAGE_KEY, this.choice)
  }

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  dispose() {
    this.stopListening()
    this.listeners.clear()
  }

  private adopt(choice: ThemeChoice) {
    const { mode, dark, light } = this.choice
    if (choice.mode === mode && choice.dark === dark && choice.light === light)
      return
    this.choice = choice
    for (const listener of this.listeners) listener()
  }

  private send() {
    this.connection.send({ type: "theme", theme: this.choice })
  }

  private readShared(): unknown {
    return read(this.shared, THEME_STORAGE_KEY)
  }
}
