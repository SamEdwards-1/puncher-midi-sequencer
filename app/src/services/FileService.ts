import {
  FILE_EXTENSION,
  MIDI_EXTENSION,
  PATTERNS_EXTENSION,
} from "@midiseq/core"
import {
  formatInPage,
  type LocalizationKey,
  LocalizedError,
} from "../localize/messages"

export interface OpenedFile {
  name: string
  text: string
  handle: FileSystemFileHandle | null
}

// A binary file, such as MIDI, as it was read.
export interface OpenedBinaryFile {
  name: string
  bytes: Uint8Array
}

interface FilePickers {
  showOpenFilePicker?: (options?: unknown) => Promise<FileSystemFileHandle[]>
  showSaveFilePicker?: (options?: unknown) => Promise<FileSystemFileHandle>
}

// What a picker offers, and what a file input accepts.
export interface FileKind {
  // a key: the picker names the kind in the page's language when it opens
  description: LocalizationKey
  extension: string
  // JSON unless it says otherwise
  mimeType?: string
  // other extensions it is also found under
  alsoAccepts?: string[]
}

// A file's contents: text, or bytes for a binary format such as MIDI.
export type FileContents = string | Uint8Array<ArrayBuffer>

/**
 * A file written a piece at a time, for one too large to hold at once:
 * kept, under the name `close` gives back, once closed, or left as it was
 * if aborted instead.
 */
export interface FileStream {
  write(bytes: Uint8Array<ArrayBuffer>): Promise<void>
  close(): Promise<string>
  abort(): Promise<void>
}

// How much of a download is gathered in pieces before they are folded into
// the file so far: a file the browser may keep out of the page's memory.
const DOWNLOAD_FOLD = 16 * 1024 * 1024

export const PATCH_FILE: FileKind = {
  description: "sequencer-file-kind-patch",
  extension: FILE_EXTENSION,
}

export const PATTERNS_FILE: FileKind = {
  description: "sequencer-file-kind-patterns",
  extension: PATTERNS_EXTENSION,
}

export const MIDI_FILE: FileKind = {
  description: "sequencer-file-kind-midi",
  extension: MIDI_EXTENSION,
  mimeType: "audio/midi",
  alsoAccepts: [".midi"],
}

export const WAV_FILE: FileKind = {
  description: "sequencer-file-kind-wav",
  extension: ".wav",
  mimeType: "audio/wav",
}

export const MP3_FILE: FileKind = {
  description: "sequencer-file-kind-mp3",
  extension: ".mp3",
  mimeType: "audio/mpeg",
}

const mimeTypeOf = (kind: FileKind) => kind.mimeType ?? "application/json"

const extensionsOf = (kind: FileKind) => [
  kind.extension,
  ...(kind.alsoAccepts ?? []),
]

const pickerOptions = (kind: FileKind) => ({
  types: [
    {
      description: formatInPage(kind.description),
      accept: { [mimeTypeOf(kind)]: extensionsOf(kind) },
    },
  ],
})

// The browser remembers the last directory per picker ID. Share it across
// patch, pattern and MIDI reads, independently of Save and Export.
const openPickerOptions = (kind: FileKind) => ({
  ...pickerOptions(kind),
  id: "midiseq-open",
})

// A file picked, with nothing read from it yet, and its handle where the
// browser gives one, to open it again later.
export interface PickedFile {
  file: File
  handle: FileSystemFileHandle | null
}

// Chrome and Edge ask again before a handle kept from an earlier visit is
// read; the DOM types don't declare how.
interface PermissionedHandle {
  queryPermission?: (descriptor: { mode: "read" }) => Promise<PermissionState>
  requestPermission?: (descriptor: { mode: "read" }) => Promise<PermissionState>
}

const allowReading = async (handle: FileSystemFileHandle) => {
  const asking = handle as FileSystemFileHandle & PermissionedHandle
  const read = { mode: "read" } as const
  if (
    asking.queryPermission === undefined ||
    (await asking.queryPermission(read)) === "granted"
  ) {
    return
  }
  if ((await asking.requestPermission?.(read)) !== "granted") {
    throw new LocalizedError("sequencer-error-read-denied")
  }
}

/** Whether a file opened again has since been moved or deleted. */
export const isGone = (error: unknown) =>
  error instanceof DOMException && error.name === "NotFoundError"

// Closing a picker is a choice, and ends quietly. Anything else is a failure
// the person clicking needs to hear about, so it carries on up.
const dismissed = (error: unknown): null => {
  if (error instanceof DOMException && error.name === "AbortError") {
    return null
  }
  throw error
}

// A picked file, written a piece at a time. It is only opened for writing
// once written to, and what is written goes to a copy the browser keeps
// aside, which takes the file's place once closed, or is thrown away.
const handleStream = (handle: FileSystemFileHandle): FileStream => {
  let opened: Promise<FileSystemWritableFileStream> | null = null
  const open = () => {
    opened ??= handle.createWritable()
    return opened
  }
  return {
    write: async (bytes) => (await open()).write(bytes),
    close: async () => {
      await (await open()).close()
      return handle.name
    },
    abort: async () => {
      if (opened !== null) {
        await (await opened).abort()
      }
    },
  }
}

/**
 * Opening and saving `.midiseq.json` files. Chrome and Edge can write back to
 * the file that was opened; elsewhere it falls back to a file input and a
 * download. Other files — exported patterns — are read and written as copies,
 * leaving the patch's own file where it was.
 */
export class FileService {
  private handle: FileSystemFileHandle | null = null
  private documentId = 0
  private patchWrites = Promise.resolve()

  // the pickers live on window, where the DOM types don't declare them
  constructor(
    private readonly pickers: FilePickers = window as unknown as FilePickers,
  ) {}

  get canWriteInPlace(): boolean {
    return this.handle !== null
  }

  // the patch's own file, as last opened or saved, where there is a handle
  get currentHandle(): FileSystemFileHandle | null {
    return this.handle
  }

  // Only a validated Open or a New command replaces the current document.
  replaceDocument(handle: FileSystemFileHandle | null) {
    this.documentId++
    this.handle = handle
  }

  open() {
    return this.pick(PATCH_FILE)
  }

  // Opens a patch file again by the handle kept for it, without a picker.
  async reopen(handle: FileSystemFileHandle): Promise<OpenedFile> {
    const file = await this.reread(handle)
    const text = await file.text()
    return { name: file.name, text, handle }
  }

  // A file, such as MIDI, again by the handle kept for it, not yet read.
  async reread(handle: FileSystemFileHandle): Promise<File> {
    await allowReading(handle)
    return handle.getFile()
  }

  // Reads a file without making it the one Save writes to.
  async openCopy(kind: FileKind): Promise<OpenedFile | null> {
    return this.pick(kind)
  }

  // Reads a binary file, such as MIDI, as bytes.
  async openBinary(kind: FileKind): Promise<OpenedBinaryFile | null> {
    const picked = await this.pickFile(kind)
    return picked === null
      ? null
      : {
          name: picked.file.name,
          bytes: new Uint8Array(await picked.file.arrayBuffer()),
        }
  }

  // The file picked, with nothing read from it yet, so whoever asked can
  // say it is loading before reading it.
  async pickFile(kind: FileKind): Promise<PickedFile | null> {
    if (this.pickers.showOpenFilePicker === undefined) {
      const file = await this.fileFromInput(kind)
      return file === null ? null : { file, handle: null }
    }
    try {
      const [handle] = await this.pickers.showOpenFilePicker(
        openPickerOptions(kind),
      )
      return { file: await handle.getFile(), handle }
    } catch (error) {
      return dismissed(error)
    }
  }

  private async pick(kind: FileKind): Promise<OpenedFile | null> {
    const picked = await this.pickFile(kind)
    if (!picked) return null
    const { file, handle } = picked
    return { name: file.name, text: await file.text(), handle }
  }

  // Writes back to the open file when there is one, and asks where to put it
  // otherwise.
  async save(text: string, suggestedName: string): Promise<string | null> {
    return this.handle === null
      ? this.saveAs(text, suggestedName)
      : this.writePatch(this.handle, text, this.documentId)
  }

  async saveAs(text: string, suggestedName: string): Promise<string | null> {
    return this.saveTo(text, suggestedName, PATCH_FILE, true)
  }

  // Writes a file without making it the one Save writes to.
  async saveCopy(
    contents: FileContents,
    suggestedName: string,
    kind: FileKind,
  ): Promise<string | null> {
    return this.saveTo(contents, suggestedName, kind, false)
  }

  /**
   * Asks where a copy goes now, while the click that asked for it still
   * lets a picker open, and gives back a stream that writes it there a piece
   * at a time — for a file that takes a while to make, and may be too large
   * to hold. Where the browser can write to the file, each piece goes to
   * disk as it comes, and the file is only replaced once the stream is
   * closed. Where there is no picker, the pieces are gathered up as a
   * download under `suggestedName`, and downloaded once it is closed.
   */
  async streamCopyLater(
    suggestedName: string,
    kind: FileKind,
  ): Promise<FileStream | null> {
    if (this.pickers.showSaveFilePicker === undefined) {
      return this.downloadStream(suggestedName, kind)
    }
    try {
      const handle = await this.pickers.showSaveFilePicker({
        ...pickerOptions(kind),
        suggestedName,
      })
      return handleStream(handle)
    } catch (error) {
      return dismissed(error)
    }
  }

  private async saveTo(
    text: FileContents,
    suggestedName: string,
    kind: FileKind,
    remember: boolean,
  ): Promise<string | null> {
    if (this.pickers.showSaveFilePicker === undefined) {
      return this.download(text, suggestedName, kind)
    }
    const documentId = this.documentId
    const handle = await this.pickers
      .showSaveFilePicker({
        ...pickerOptions(kind),
        suggestedName,
      })
      .catch(dismissed)
    if (!handle) return null
    return remember
      ? this.writePatch(handle, text, documentId)
      : this.write(handle, text)
  }

  // A writable replaces its file at close. Serialize patch writes across
  // both keyboard and menu saves, keeping picker calls in the user gesture.
  private writePatch(
    handle: FileSystemFileHandle,
    text: FileContents,
    documentId: number,
  ) {
    const write = this.patchWrites.then(async () => {
      const name = await this.write(handle, text)
      if (documentId !== this.documentId) return null
      this.handle = handle
      return name
    })
    this.patchWrites = write.then(
      () => undefined,
      () => undefined,
    )
    return write
  }

  private async write(
    handle: FileSystemFileHandle,
    text: FileContents,
  ): Promise<string> {
    const writable = await handle.createWritable()
    await writable.write(text)
    await writable.close()
    return handle.name
  }

  private fileFromInput(kind: FileKind): Promise<File | null> {
    return new Promise((resolve) => {
      const input = document.createElement("input")
      input.type = "file"
      input.accept = extensionsOf(kind).join(",")
      input.onchange = () => resolve(input.files?.[0] ?? null)
      input.oncancel = () => resolve(null)
      input.click()
    })
  }

  // Pieces gathered into a download, folded into a file as they add up.
  private downloadStream(name: string, kind: FileKind): FileStream {
    const type = mimeTypeOf(kind)
    let file = new Blob([], { type })
    let pieces: Uint8Array<ArrayBuffer>[] = []
    let gathered = 0
    const fold = () => {
      file = new Blob([file, ...pieces], { type })
      pieces = []
      gathered = 0
    }
    return {
      write: async (bytes) => {
        pieces.push(bytes)
        gathered += bytes.length
        if (gathered >= DOWNLOAD_FOLD) {
          fold()
        }
      },
      close: async () => {
        fold()
        return this.download(file, name, kind)
      },
      abort: async () => {
        pieces = []
        file = new Blob([], { type })
      },
    }
  }

  private download(
    contents: FileContents | Blob,
    name: string,
    kind: FileKind = PATCH_FILE,
  ): string {
    const url = URL.createObjectURL(
      new Blob([contents], { type: mimeTypeOf(kind) }),
    )
    const link = document.createElement("a")
    link.href = url
    link.download = name
    link.click()
    URL.revokeObjectURL(url)
    return name
  }
}
