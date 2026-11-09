import { describe, expect, it } from "vitest"
import {
  MemoryRecentFilesStorage,
  type RecentFile,
  type RecentFilesStorage,
} from "../services/RecentFilesStorage"
import { RecentFilesStore } from "./RecentFilesStore"

const deferred = <T>() => {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

const file = (name: string): RecentFile => ({
  name,
  handle: { name } as FileSystemFileHandle,
})

describe("overlapping recent-file updates", () => {
  it.each([
    false,
    true,
  ])("keeps accepted addition order when an earlier save fails: %s", async (failSave) => {
    const memory = new MemoryRecentFilesStorage()
    const compared = deferred<void>()
    const matching = deferred<boolean>()
    const original = file("original")
    original.handle.isSameEntry = () => {
      compared.resolve()
      return matching.promise
    }
    const first = file("first")
    const second = file("second")
    const midi = file("midi")
    await memory.save("patch", [original])
    const storage: RecentFilesStorage = {
      load: (kind) => memory.load(kind),
      save: async (kind, files) => {
        if (failSave && files[0] === first) throw new Error("storage blocked")
        await memory.save(kind, files)
      },
    }
    const store = new RecentFilesStore(storage)
    await store.init()
    const adding = store.add("patch", first)
    await compared.promise
    const next = store.add("patch", second)
    // A patch's pending handle comparison must not block the other list.
    await store.add("midi", midi)
    expect(store.midi).toEqual([midi])
    matching.resolve(false)
    await Promise.all([adding, next])
    expect(store.patch).toEqual([second, first, original])
    expect(await memory.load("patch")).toEqual([second, first, original])
  })

  it("does not restore an entry removed during a pending addition", async () => {
    const storage = new MemoryRecentFilesStorage()
    const compared = deferred<void>()
    const matching = deferred<boolean>()
    const original = file("original")
    original.handle.isSameEntry = () => {
      compared.resolve()
      return matching.promise
    }
    const added = file("added")
    await storage.save("patch", [original])
    const store = new RecentFilesStore(storage)
    await store.init()
    const adding = store.add("patch", added)
    await compared.promise
    const removing = store.remove("patch", original)
    matching.resolve(false)
    await Promise.all([adding, removing])
    expect(store.patch).toEqual([added])
    expect(await storage.load("patch")).toEqual([added])
  })
})
