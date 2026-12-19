import { EnvelopeJSON, PatchJSON } from "@midiseq/core"
import { makeObservable, observable } from "mobx"
import { SequencerStore } from "./SequencerStore"

const LIMIT = 200
// Dense imports retained about 64 bytes per point in V8. Allow roughly
// 32 MiB of point data across both stacks, counting shared curves once.
const POINT_LIMIT = 524_288

type Points = EnvelopeJSON["points"]

const curves = (patch: PatchJSON) => {
  const arrays = new Set<Points>()
  for (const step of patch.steps) {
    for (const { points } of step.envelopes) arrays.add(points)
  }
  return arrays
}

// repeated pushes with the same key inside this window count as one edit, so
// a slider drag or a held stepper is a single undo entry
const COALESCE_MS = 800

/**
 * Undo/redo for the patch. Patches are replaced rather than mutated, so a
 * snapshot is just a reference to the previous patch.
 */
export class HistoryStore {
  canUndo = false
  canRedo = false

  private undoStack: PatchJSON[] = []
  private redoStack: PatchJSON[] = []
  private references = new Map<Points, number>()
  private pointCount = 0
  private lastKey: string | null = null
  private lastPushedAt = 0
  // while held, only the first push records: a drag is one edit however long
  private held: "no" | "yes" | "pushed" = "no"

  constructor(
    private readonly sequencerStore: SequencerStore,
    private readonly now: () => number = () => Date.now(),
    private readonly pointLimit = POINT_LIMIT,
  ) {
    makeObservable(this, {
      canUndo: observable,
      canRedo: observable,
    })
  }

  // Call before changing the patch. Pass a key for a continuous gesture.
  push = (key?: string) => {
    if (this.held === "pushed") {
      return
    }
    if (this.held === "yes") {
      this.held = "pushed"
    }
    const now = this.now()
    if (
      key !== undefined &&
      key === this.lastKey &&
      now - this.lastPushedAt < COALESCE_MS
    ) {
      this.lastPushedAt = now
      return
    }
    this.lastKey = key ?? null
    this.lastPushedAt = now

    for (const patch of this.redoStack) this.forget(patch)
    this.redoStack = []
    this.record(this.undoStack, this.redoStack)
    this.sync()
  }

  undo = () => {
    const previous = this.undoStack.pop()
    if (previous === undefined) {
      return
    }
    this.forget(previous)
    this.record(this.redoStack, this.undoStack)
    this.sequencerStore.patch = previous
    this.endGesture()
    this.sync()
  }

  redo = () => {
    const next = this.redoStack.pop()
    if (next === undefined) {
      return
    }
    this.forget(next)
    this.record(this.undoStack, this.redoStack)
    this.sequencerStore.patch = next
    this.endGesture()
    this.sync()
  }

  clear = () => {
    this.undoStack = []
    this.redoStack = []
    this.references.clear()
    this.pointCount = 0
    this.endGesture()
    this.sync()
  }

  // Holds every push until release as one entry, for a gesture that has no
  // key of its own.
  hold = () => {
    this.held = "yes"
  }

  release = () => {
    this.held = "no"
    this.endGesture()
  }

  // Ends coalescing, so the next push starts a new entry.
  endGesture = () => {
    this.lastKey = null
  }

  private record(stack: PatchJSON[], other: PatchJSON[]) {
    const patch = this.sequencerStore.patch
    stack.push(patch)
    let size = 0
    for (const points of curves(patch)) {
      size += points.length
      const count = this.references.get(points) ?? 0
      if (count === 0) this.pointCount += points.length
      this.references.set(points, count + 1)
    }
    // Even a single oversized import must be reversible. Edits sharing
    // those same points can still use the full history depth.
    const limit = Math.max(this.pointLimit, size)
    while (stack.length > LIMIT || this.pointCount > limit) {
      const oldest = (stack.length > 1 ? stack : other).shift()
      if (oldest === undefined) break
      this.forget(oldest)
    }
  }

  private forget(patch: PatchJSON) {
    for (const points of curves(patch)) {
      const count = this.references.get(points)
      if (count === 1) {
        this.references.delete(points)
        this.pointCount -= points.length
      } else if (count !== undefined) {
        this.references.set(points, count - 1)
      }
    }
  }

  private sync() {
    this.canUndo = this.undoStack.length > 0
    this.canRedo = this.redoStack.length > 0
  }
}
