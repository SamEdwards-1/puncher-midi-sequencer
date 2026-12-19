import { createDefaultPatch, setSequencer } from "@midiseq/core"
import { beforeEach, describe, expect, it } from "vitest"
import { HistoryStore } from "./HistoryStore"
import { SequencerStore } from "./SequencerStore"

describe("HistoryStore", () => {
  let store: SequencerStore
  let history: HistoryStore
  let clock: number

  const setTempo = (tempo: number, key?: string) => {
    history.push(key)
    store.patch = setSequencer(store.patch, { tempo })
  }

  beforeEach(() => {
    store = new SequencerStore()
    store.patch = createDefaultPatch()
    clock = 0
    history = new HistoryStore(store, () => clock)
  })

  it("undoes and redoes an edit", () => {
    expect(history.canUndo).toBe(false)

    setTempo(90)
    expect(store.patch.tempo).toBe(90)
    expect(history.canUndo).toBe(true)

    history.undo()
    expect(store.patch.tempo).toBe(120)
    expect(history.canRedo).toBe(true)

    history.redo()
    expect(store.patch.tempo).toBe(90)
  })

  it("walks back through several edits", () => {
    setTempo(90)
    setTempo(100)
    setTempo(110)

    history.undo()
    history.undo()
    expect(store.patch.tempo).toBe(90)
    history.undo()
    expect(store.patch.tempo).toBe(120)
    expect(history.canUndo).toBe(false)
  })

  const replace = (value: number, length = 2) => {
    const patch = createDefaultPatch()
    patch.steps[0].envelopes = [
      {
        id: 1,
        cc: 1,
        channel: 1,
        points: Array.from({ length }, (_, time) => ({ time, value })),
      },
    ]
    store.patch = patch
    return patch
  }

  it("evicts old imports without charging shared envelope points for every tempo edit", () => {
    history = new HistoryStore(store, () => clock, 4)
    replace(1)
    history.push()
    replace(2)
    setTempo(90)
    setTempo(100)
    history.push()
    replace(3)
    setTempo(110)

    for (const tempo of [120, 100, 90, 120]) {
      history.undo()
      expect(store.patch.tempo).toBe(tempo)
    }
    expect(history.canUndo).toBe(false)
    history.redo()
    expect(store.patch.tempo).toBe(90)
    setTempo(80)
    expect(history.canRedo).toBe(false)
    history.undo()
    history.undo()
    expect(store.patch.tempo).toBe(120)
  })

  it("keeps the immediate redo when undoing an import larger than the point budget", () => {
    history = new HistoryStore(store, () => clock, 1)
    setTempo(80)
    history.push()
    const small = replace(5, 1)
    history.push()
    const large = replace(6)
    history.undo()
    history.redo()
    expect(store.patch).toBe(large)
    history.undo()
    history.undo()
    expect(store.patch.tempo).toBe(80)
    history.redo()
    expect(store.patch).toBe(small)
    expect(history.canRedo).toBe(false)
  })

  it("counts one gesture as a single entry", () => {
    setTempo(121, "tempo")
    clock += 100
    setTempo(122, "tempo")
    clock += 100
    setTempo(123, "tempo")

    history.undo()
    expect(store.patch.tempo).toBe(120)
    expect(history.canUndo).toBe(false)
  })

  it("holds every push until release as one entry", () => {
    history.hold()
    setTempo(90)
    clock += 5000
    setTempo(100)
    history.release()
    setTempo(110)

    history.undo()
    expect(store.patch.tempo).toBe(100)
    history.undo()
    expect(store.patch.tempo).toBe(120)
    expect(history.canUndo).toBe(false)
  })

  it("starts a new entry once a gesture goes quiet", () => {
    setTempo(121, "tempo")
    clock += 2000
    setTempo(130, "tempo")

    history.undo()
    expect(store.patch.tempo).toBe(121)
  })

  it("keeps separate gestures apart", () => {
    setTempo(121, "tempo")
    history.push("velocity")
    store.patch = setSequencer(store.patch, { transposeAmt: 5 })

    history.undo()
    expect(store.patch.transposeAmt).toBe(12)
    history.undo()
    expect(store.patch.tempo).toBe(120)
  })

  it("drops the redo trail after a new edit", () => {
    setTempo(90)
    history.undo()
    expect(history.canRedo).toBe(true)

    setTempo(100)
    expect(history.canRedo).toBe(false)
  })

  it("forgets everything when cleared", () => {
    setTempo(90)
    history.clear()
    expect(history.canUndo).toBe(false)
    expect(history.canRedo).toBe(false)
  })
})
