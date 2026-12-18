import { PatchJSON } from "@midiseq/core"
import { intercept, makeObservable, observable } from "mobx"
import { firstPatch } from "./firstPatch"

export class SequencerStore {
  // until a kept or opened patch takes its place
  patch: PatchJSON = firstPatch()
  // First-load detection runs once, even if the phone remounts the grid.
  initialScaleHandled = false
  // the file this patch came from, and whether it has changed since
  fileName: string | null = null
  isSaved = true

  private patchRevision = 0
  get revision() {
    return this.patchRevision
  }

  constructor() {
    makeObservable(this, {
      patch: observable.ref,
      fileName: observable,
      isSaved: observable,
    })
    intercept(this, "patch", (change) => {
      this.patchRevision++
      return change
    })
  }
}
