import { act, renderHook } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import type { Project } from "./model"
import { useProjectHistory } from "./useProjectHistory"

const initial = (): Project => ({
  format: "puncher-theme-project",
  version: 1,
  name: "original",
  type: "dark",
  palette: [],
  roles: {},
  overrides: {},
})
const setup = () => renderHook(() => useProjectHistory(initial))

describe("theme project history", () => {
  it("invalidates redo when a discrete edit follows undo", () => {
    const { result } = setup()
    act(() =>
      result.current.change({ ...result.current.project, name: "first" }),
    )
    act(() => result.current.undo())
    expect(result.current.project.name).toBe("original")
    expect(result.current.canRedo).toBe(true)
    act(() =>
      result.current.change({ ...result.current.project, name: "replacement" }),
    )
    expect(result.current.canRedo).toBe(false)
    act(() => result.current.redo())
    expect(result.current.project.name).toBe("replacement")
  })

  it("records one drag from its starting snapshot and leaves an unmoved press alone", () => {
    const { result } = setup()
    act(() => {
      result.current.beginGesture()
      result.current.endGesture()
    })
    expect(result.current.canUndo).toBe(false)
    act(() => {
      result.current.beginGesture()
      result.current.apply((base) => ({ ...base, name: base.name + " one" }))
      result.current.apply((base) => ({ ...base, name: base.name + " two" }))
      result.current.endGesture()
    })
    expect(result.current.project.name).toBe("original two")
    act(() => result.current.undo())
    expect(result.current.project.name).toBe("original")
    expect(result.current.canUndo).toBe(false)
    act(() => result.current.redo())
    expect(result.current.project.name).toBe("original two")
    // Outside a drag, apply is a discrete undoable edit.
    act(() => result.current.apply((base) => ({ ...base, name: "outside" })))
    act(() => result.current.undo())
    expect(result.current.project.name).toBe("original two")
  })

  it("keeps replacement and preview-only updates out of history without losing redo", () => {
    const { result } = setup()
    act(() =>
      result.current.change({ ...result.current.project, name: "candidate" }),
    )
    act(() =>
      result.current.setProject({
        ...result.current.project,
        name: "another candidate",
      }),
    )
    act(() => result.current.undo())
    expect(result.current.project.name).toBe("original")
    act(() =>
      result.current.setProject((current) => ({
        ...current,
        name: "named preview",
      })),
    )
    expect(result.current.canUndo).toBe(false)
    expect(result.current.canRedo).toBe(true)
    act(() => result.current.redo())
    expect(result.current.project.name).toBe("another candidate")
    act(() => result.current.undo())
    expect(result.current.project.name).toBe("named preview")
  })

  it("retains exactly the latest 100 edits across undo and redo", () => {
    const { result } = setup()
    act(() => {
      for (let index = 1; index <= 101; index++)
        result.current.change({ ...initial(), name: String(index) })
    })
    act(() => {
      for (let index = 0; index < 100; index++) result.current.undo()
    })
    expect(result.current.project.name).toBe("1")
    expect(result.current.canUndo).toBe(false)
    act(() => result.current.undo())
    expect(result.current.project.name).toBe("1")
    act(() => {
      for (let index = 0; index < 100; index++) result.current.redo()
    })
    expect(result.current.project.name).toBe("101")
    expect(result.current.canRedo).toBe(false)
  })
})
