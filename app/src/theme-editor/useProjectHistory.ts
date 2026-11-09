import { type SetStateAction, useReducer } from "react"
import type { Project } from "./model"

const PROJECT_HISTORY_LIMIT = 100

type State = {
  project: Project
  history: Project[]
  future: Project[]
  gesture: { snapshot: Project; recorded: boolean } | null
}
type Action =
  | { kind: "change"; project: Project }
  | { kind: "replace"; update: SetStateAction<Project> }
  | { kind: "apply"; edit: (base: Project) => Project }
  | { kind: "begin" | "end" | "undo" | "redo" }

const remember = (history: Project[], project: Project) => [
  ...history.slice(-(PROJECT_HISTORY_LIMIT - 1)),
  project,
]

const transition = (state: State, action: Action): State => {
  switch (action.kind) {
    case "change":
      return {
        ...state,
        project: action.project,
        history: remember(state.history, state.project),
        future: [],
      }
    case "replace":
      return {
        ...state,
        project:
          typeof action.update === "function"
            ? action.update(state.project)
            : action.update,
      }
    case "begin":
      return { ...state, gesture: { snapshot: state.project, recorded: false } }
    case "end":
      return { ...state, gesture: null }
    case "apply": {
      const base = state.gesture?.snapshot ?? state.project
      const recorded = state.gesture?.recorded ?? false
      return {
        ...state,
        project: action.edit(base),
        history: recorded ? state.history : remember(state.history, base),
        future: recorded ? state.future : [],
        gesture: state.gesture ? { ...state.gesture, recorded: true } : null,
      }
    }
    case "undo": {
      const previous = state.history.at(-1)
      return previous
        ? {
            ...state,
            project: previous,
            history: state.history.slice(0, -1),
            future: [state.project, ...state.future],
          }
        : state
    }
    case "redo": {
      const next = state.future[0]
      return next
        ? {
            ...state,
            project: next,
            history: remember(state.history, state.project),
            future: state.future.slice(1),
          }
        : state
    }
  }
}

/** Owns the draft and its undo history; DOM drag effects stay with the editor. */
export function useProjectHistory(initial: () => Project) {
  const [state, dispatch] = useReducer(
    transition,
    initial,
    (create): State => ({
      project: create(),
      history: [],
      future: [],
      gesture: null,
    }),
  )
  return {
    project: state.project,
    canUndo: state.history.length > 0,
    canRedo: state.future.length > 0,
    change: (project: Project) => dispatch({ kind: "change", project }),
    setProject: (update: SetStateAction<Project>) =>
      dispatch({ kind: "replace", update }),
    apply: (edit: (base: Project) => Project) =>
      dispatch({ kind: "apply", edit }),
    beginGesture: () => dispatch({ kind: "begin" }),
    endGesture: () => dispatch({ kind: "end" }),
    undo: () => dispatch({ kind: "undo" }),
    redo: () => dispatch({ kind: "redo" }),
  }
}
