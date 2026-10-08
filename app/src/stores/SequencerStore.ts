import { PatchJSON } from "@midiseq/core"
import { makeObservable, observable } from "mobx"
import { firstPatch } from "./firstPatch"

export class SequencerStore {
  // until a kept or opened patch takes its place
  patch: PatchJSON = firstPatch()
  // the file this patch came from, and whether it has changed since
  fileName: string | null = null
  isSaved = true

  constructor() {
    makeObservable(this, {
      patch: observable.ref,
      fileName: observable,
      isSaved: observable,
    })
  }
}
