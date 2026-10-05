import { action, computed, makeObservable, observable } from "mobx"
import { LocalizedError } from "../localize/messages"
import {
  defaultSoundFontStorage,
  SoundFontStorage,
} from "../services/SoundFontStorage"
import { defaultStorage, read, write } from "./storage"

const STORAGE_KEY = "midiseq.soundFont"

export interface SoundFontFile {
  id: number
  name: string
  // one of the app's own, which can't be removed
  builtIn: boolean
  // who made it, and under what licence, for the ones the app offers
  credit?: { author: string; licence: string; licenceUrl: string }
}

// The GM set the built-in sound plays. It is too big for git, so it is
// fetched into the app's public folder by scripts/fetch-soundfont.mjs, and
// served from the app's own origin: its upstream host sends no CORS headers.
export const FACTORY_SOUNDFONT_URL = `${import.meta.env.BASE_URL}soundfonts/MuseScore_General-0.2.0.sf3`

// Below zero, so it can never be an id IndexedDB hands out.
export const FACTORY_SOUNDFONT: SoundFontFile = {
  id: -1,
  name: "MuseScore_General.sf3",
  builtIn: true,
  // as the licence file that comes with it says
  credit: {
    author: "S. Christian Collins and Frank Wen",
    licence: "MIT",
    licenceUrl:
      "https://ftp.osuosl.org/pub/musescore/soundfont/MuseScore_General/MuseScore_General_License.md",
  },
}

// What a file picker offers: SoundFont 2 and 3, Ogg-packed SoundFonts, DLS.
export const SOUNDFONT_EXTENSIONS = [".sf2", ".sf3", ".sfogg", ".dls"]

/**
 * Whether the bytes are a sound bank at all, by the RIFF header every kind
 * starts with. Anything else is turned away before it is saved.
 */
export const isSoundBank = (data: ArrayBuffer) => {
  if (data.byteLength < 12) {
    return false
  }
  const text = (from: number) =>
    String.fromCharCode(...new Uint8Array(data, from, 4))
  return text(0) === "RIFF" && ["sfbk", "DLS "].includes(text(8))
}

/**
 * Blanks a sound bank's creation date, in place. Nothing here shows it, and
 * spessasynth warns in the console over one it can't read, as a set's
 * "17-7-05"; a blank one it quietly takes as today.
 */
export const withoutCreationDate = (data: ArrayBuffer): ArrayBuffer => {
  if (!isSoundBank(data)) {
    return data
  }
  const view = new DataView(data)
  const text = (from: number) =>
    String.fromCharCode(...new Uint8Array(data, from, 4))
  // RIFF chunks: an id, a little-endian size, then data padded to even
  const chunks = function* (from: number, to: number) {
    for (let at = from; at + 8 <= to; ) {
      const size = Math.min(view.getUint32(at + 4, true), to - at - 8)
      yield { at, size }
      at += 8 + size + (size % 2)
    }
  }
  for (const { at, size } of chunks(12, data.byteLength)) {
    if (size >= 4 && text(at) === "LIST" && text(at + 8) === "INFO") {
      for (const info of chunks(at + 12, at + 8 + size)) {
        if (text(info.at) === "ICRD") {
          new Uint8Array(data, info.at + 8, info.size).fill(0)
        }
      }
    }
  }
  return data
}

const defaultFetch = async (url: string) => {
  const response = await fetch(url)
  if (!response.ok) {
    throw new LocalizedError("sequencer-error-soundfont-fetch", {
      status: response.status,
    })
  }
  return response.arrayBuffer()
}

/**
 * The SoundFonts the built-in sound can play: the factory set, and any added
 * from disk, which are kept in the browser. The one chosen is remembered, and
 * its bytes come from the browser before the web, so the sound starts
 * quickly once it has been heard once.
 */
export class SoundFontStore {
  files: SoundFontFile[] = [FACTORY_SOUNDFONT]
  selectedId: number

  constructor(
    private readonly fonts: SoundFontStorage = defaultSoundFontStorage(),
    private readonly storage: Storage | null = defaultStorage(),
    private readonly fetchFont: (
      url: string,
    ) => Promise<ArrayBuffer> = defaultFetch,
  ) {
    const saved = read(storage, STORAGE_KEY)
    this.selectedId = typeof saved === "number" ? saved : FACTORY_SOUNDFONT.id
    makeObservable(this, {
      files: observable.ref,
      selectedId: observable,
      selected: computed,
      select: action,
    })
  }

  get selected(): SoundFontFile {
    return (
      this.files.find((file) => file.id === this.selectedId) ??
      FACTORY_SOUNDFONT
    )
  }

  /** Reads what was saved, and lets go of a choice that has since gone. */
  init = async () => {
    await this.refresh()
    if (!this.files.some((file) => file.id === this.selectedId)) {
      this.select(FACTORY_SOUNDFONT.id)
    }
  }

  select = (id: number) => {
    this.selectedId = id
    write(this.storage, STORAGE_KEY, id)
  }

  /**
   * Keeps a file from disk, and chooses it, which also puts it to the test:
   * a bank the synth can't read says so as it loads.
   */
  add = async (name: string, data: ArrayBuffer) => {
    if (!isSoundBank(data)) {
      throw new LocalizedError("sequencer-error-not-soundfont", { name })
    }
    const id = await this.fonts.add(name, data)
    await this.refresh()
    this.select(id)
    return id
  }

  remove = async (id: number) => {
    if (id === FACTORY_SOUNDFONT.id) {
      return
    }
    await this.fonts.remove(id)
    await this.refresh()
    if (this.selectedId === id) {
      this.select(FACTORY_SOUNDFONT.id)
    }
  }

  /**
   * A font's bytes: from the browser where it has them, else the web. Each
   * call's are its own, so they can be handed to a worker, not copied.
   */
  bytes = async (id: number): Promise<ArrayBuffer> =>
    withoutCreationDate(await this.read(id))

  private async read(id: number): Promise<ArrayBuffer> {
    if (id !== FACTORY_SOUNDFONT.id) {
      const data = await this.fonts.load(id)
      if (data === null) {
        throw new LocalizedError("sequencer-error-soundfont-gone")
      }
      return data
    }
    const url = FACTORY_SOUNDFONT_URL
    const cached = await this.fonts.cached(url).catch(() => null)
    if (cached !== null) {
      return cached
    }
    const data = await this.fetchFont(url)
    // kept for next time; a full or blocked store only costs a download
    await this.fonts.cache(url, data).catch(() => undefined)
    return data
  }

  private async refresh() {
    // a store that can't be opened leaves just the factory set
    const saved = await this.fonts.list().catch(() => [])
    this.files = [
      FACTORY_SOUNDFONT,
      ...saved.map((file) => ({ ...file, builtIn: false })),
    ]
  }
}
