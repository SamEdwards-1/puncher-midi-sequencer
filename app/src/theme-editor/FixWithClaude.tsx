// The header's "Fix with Claude": the button opens the direction panel
// (ClaudeDirection.tsx); running it sends the draft and the direction to the
// dev server, once per take, side by side, and each take Claude returns is a
// reworked palette, roles and name.
//
// Takes open in a popover under the button as they arrive, each with the
// contrast checks it still fails (Claude can't run them) and Claude's account
// on hover. The first to arrive is applied as one undoable change; picking
// another swaps it in place of that one while it is still the last change, so
// Undo goes back to the draft from before Claude, and is a step of its own
// once the draft has moved on. Closing only hides the takes: the direction
// panel shows them again until the next run. A run takes from seconds to a
// minute or two; edits made meanwhile are replaced by the first take.

import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { ClaudeDirection, type Reference } from "./ClaudeDirection"
import {
  applyClaudeFix,
  type ClaudeFix,
  type Direction,
  defaultDirection,
  directionText,
  FIX_ROUTE,
  fixRequest,
} from "./claudeFix"
import { saveProject } from "./download"
import { contrastChecks, type Project, resolveTokens } from "./model"

const directionKey = "puncher.theme-studio.claude-direction"
// the last direction, so "the same again, warmer" is one nudge; the reference
// image isn't kept, being large and usually one-off
const savedDirection = (): Direction => {
  try {
    const { kind: _, ...saved } = JSON.parse(
      localStorage.getItem(directionKey) ?? "{}",
    )
    const { accent, voices, name } = { ...defaultDirection.keep, ...saved.keep }
    return { ...defaultDirection, ...saved, keep: { accent, voices, name } }
  } catch {
    return defaultDirection
  }
}

type Take =
  | { state: "working" }
  | { state: "failed"; error: string }
  | {
      state: "done"
      next: Project
      summary: string
      failing: ReturnType<typeof contrastChecks>
    }

// the colours a take's card shows, as a strip
const SWATCHES = [
  "background",
  "background-secondary",
  "fg",
  "theme",
  "voice-0",
  "voice-1",
  "voice-2",
  "voice-3",
  "envelope",
] as const

/** Places a top-layer popover under the button, kept inside the window. */
const placeUnder = (
  popover: HTMLElement | null,
  anchor: HTMLElement | null,
) => {
  const box = anchor?.getBoundingClientRect()
  if (!popover || !box) return
  popover.style.top = `${box.bottom + 8}px`
  popover.style.right = `${Math.max(8, innerWidth - box.right)}px`
}

export function FixWithClaude({
  project,
  onApply,
  onNotice,
  onUndo,
}: {
  project: Project
  // replace: swap the take in for the one applied before it, with no new
  // step in the history
  onApply: (next: Project, replace: boolean) => void
  onNotice: (notice: string) => void
  onUndo: () => void
}) {
  const [direction, setDirection] = useState(savedDirection)
  const [reference, setReference] = useState<Reference | null>(null)
  const [takes, setTakes] = useState<Take[] | null>(null)
  const [chosen, setChosen] = useState<number | null>(null)
  // a run's number, so a run started while the last one's takes are still
  // open places and focuses the popover again
  const [runs, setRuns] = useState(0)
  const [open, setOpen] = useState(false)
  // the take last applied from here, by identity: while the draft is still
  // that very object, nothing has changed since, so another take can swap in
  // for it and Undo means "before Claude"
  const applied = useRef<Project | null>(null)
  const onTop = applied.current !== null && project === applied.current
  const calls = useRef<AbortController | null>(null)
  const button = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const report = useRef<HTMLDivElement>(null)
  const busy = !!takes?.some(({ state }) => state === "working")

  useEffect(() => {
    try {
      const { kind: _, ...kept } = direction
      localStorage.setItem(directionKey, JSON.stringify(kept))
    } catch {
      // kept for this visit only
    }
  }, [direction])

  const reportOpen = open && takes !== null
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs is the trigger
  useLayoutEffect(() => {
    const element = report.current
    if (!element || !reportOpen) return
    placeUnder(element, button.current)
    if (!element.matches(":popover-open")) element.showPopover()
    element.focus({ preventScroll: true })
  }, [reportOpen, runs])

  // Closing hides the takes and keeps whichever is on; takes still coming
  // carry on, and the direction panel shows them all again.
  const closeReport = () => {
    report.current?.hidePopover()
    setOpen(false)
  }
  const showTakes = () => {
    panel.current?.hidePopover()
    setOpen(true)
    setRuns((count) => count + 1)
  }
  const closing = useRef(closeReport)
  closing.current = closeReport
  // Escape from anywhere, not only with focus inside, since trying a take
  // sends you to the preview; and a press outside, once no take is still
  // coming, so a stray click can't cancel a run part way through
  const settled = !!takes && !takes.some(({ state }) => state === "working")
  useEffect(() => {
    if (!reportOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closing.current()
    }
    const onPress = (event: PointerEvent) => {
      const target = event.target as Node
      if (
        settled &&
        !report.current?.contains(target) &&
        !button.current?.contains(target)
      )
        closing.current()
    }
    document.addEventListener("keydown", onKey)
    document.addEventListener("pointerdown", onPress)
    return () => {
      document.removeEventListener("keydown", onKey)
      document.removeEventListener("pointerdown", onPress)
    }
  }, [reportOpen, settled])

  const run = () => {
    panel.current?.hidePopover()
    calls.current?.abort()
    setChosen(null)
    setOpen(true)
    const controller = new AbortController()
    calls.current = controller
    const base = project
    const count = direction.variations
    let tried = false
    setRuns((count) => count + 1)
    setTakes(Array.from({ length: count }, () => ({ state: "working" })))
    onNotice(
      count > 1
        ? `Claude is working on ${count} takes… they open as they arrive.`
        : "Claude is reworking the theme…",
    )
    const settle = (index: number, take: Take) =>
      setTakes((all) =>
        all && controller === calls.current
          ? all.map((each, at) => (at === index ? take : each))
          : all,
      )
    for (let index = 0; index < count; index++) {
      fetch(FIX_ROUTE, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          fixRequest(
            base,
            directionText(
              direction,
              base.type,
              { index, of: count },
              !!reference,
            ),
            reference
              ? { media_type: reference.media_type, data: reference.data }
              : undefined,
          ),
        ),
        signal: controller.signal,
      })
        .then(async (response) => {
          const answer = (await response.json()) as ClaudeFix & {
            error?: string
          }
          if (!response.ok) throw new Error(answer.error ?? response.statusText)
          const next = applyClaudeFix(
            base,
            answer,
            direction.keep,
            direction.kind ?? base.type,
          )
          settle(index, {
            state: "done",
            next,
            summary: answer.summary || "Claude didn't say what it changed.",
            failing: contrastChecks(resolveTokens(next)).filter(
              ({ ratio, minimum }) => (ratio ?? 0) < minimum,
            ),
          })
          // the first to arrive is tried on at once
          if (!tried && controller === calls.current) {
            tried = true
            onApply(next, false)
            applied.current = next
            setChosen(index)
          }
        })
        .catch((error: Error) => {
          if (controller.signal.aborted) return
          settle(index, { state: "failed", error: error.message })
          onNotice(`Fix with Claude: ${error.message}`)
        })
    }
  }

  // Takes run side by side and can share a name, so a clashing one is saved
  // with its take number to keep the files apart.
  const save = (index: number) => {
    const take = takes?.[index]
    if (take?.state !== "done") return
    const clash = takes?.some(
      (other, at) =>
        at !== index &&
        other.state === "done" &&
        other.next.name === take.next.name,
    )
    saveProject(take.next, clash ? `take-${index + 1}` : undefined)
  }
  const done = takes?.flatMap((take, index) =>
    take.state === "done" ? [index] : [],
  )

  const choose = (index: number) => {
    const take = takes?.[index]
    if (take?.state !== "done" || index === chosen) return
    onApply(take.next, onTop)
    applied.current = take.next
    setChosen(index)
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        className="te-claude"
        aria-busy={busy}
        aria-haspopup="dialog"
        title={busy ? "Stop" : "Ask Claude to rework the theme, with direction"}
        onClick={() => {
          if (busy) {
            onNotice("Stopped asking Claude.")
            if (!takes?.some(({ state }) => state === "done")) {
              calls.current?.abort()
              closeReport()
              setTakes(null)
              return
            }
            calls.current?.abort()
            setTakes(
              (all) =>
                all?.map((take) =>
                  take.state === "working"
                    ? { state: "failed", error: "stopped" }
                    : take,
                ) ?? null,
            )
            return
          }
          placeUnder(panel.current, button.current)
          panel.current?.togglePopover()
        }}
      >
        {busy ? "Claude is working… (stop)" : "✦ Fix with Claude"}
      </button>

      <div
        ref={panel}
        // auto: a press outside closes it, as a menu would
        popover="auto"
        className="te-claude-popover"
        role="dialog"
        aria-labelledby="te-direction-title"
      >
        <ClaudeDirection
          direction={direction}
          type={project.type}
          onChange={setDirection}
          reference={reference}
          onReference={setReference}
          onRun={run}
          lastTakes={
            takes && !reportOpen
              ? { count: takes.length, show: showTakes }
              : undefined
          }
        />
      </div>

      <div
        ref={report}
        // manual: it stays open while the takes are tried on in the preview
        popover="manual"
        className="te-claude-popover te-claude-report"
        role="alertdialog"
        aria-labelledby="te-claude-title"
        tabIndex={-1}
      >
        {takes && (
          <>
            <div className="te-claude-report-head">
              <h2 id="te-claude-title">
                ✦{" "}
                {takes.length > 1
                  ? "Claude's takes: pick one to try it on"
                  : "Claude reworked the theme"}
              </h2>
              <button
                type="button"
                className="te-claude-close"
                aria-label="Close, keeping the take that's on"
                title="Close (Esc), keeping the take that's on"
                onClick={closeReport}
              >
                ×
              </button>
            </div>
            <ol className="te-claude-takes">
              {takes.map((take, index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: each take keeps its slot, in the order asked for
                <li key={index}>
                  {take.state === "done" ? (
                    <>
                      <button
                        type="button"
                        className="te-claude-take"
                        aria-pressed={index === chosen}
                        // Claude's account, on hover: too long for the card
                        title={take.summary}
                        onClick={() => choose(index)}
                      >
                        <span className="te-claude-take-head">
                          <strong>{take.next.name}</strong>
                          {index === chosen && (
                            <em>{onTop ? "On now" : "Last tried"}</em>
                          )}
                        </span>
                        <span className="te-claude-swatches" aria-hidden>
                          {SWATCHES.map((token) => (
                            <span
                              key={token}
                              style={{
                                background: resolveTokens(take.next)[token],
                              }}
                            />
                          ))}
                        </span>
                        <span className="te-claude-verdict">
                          {take.failing.length
                            ? `Falls short: ${take.failing
                                .map(
                                  ({ label, ratio, minimum }) =>
                                    `${label} ${ratio?.toFixed(2) ?? "?"}:1 of ${minimum}:1`,
                                )
                                .join(", ")}`
                            : "Every contrast check passes."}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="te-claude-save"
                        title="Save this take as a project file, to open later with Import project"
                        onClick={() => save(index)}
                      >
                        Save
                      </button>
                    </>
                  ) : (
                    <div className="te-claude-take" data-state={take.state}>
                      {take.state === "working"
                        ? `Take ${index + 1}: Claude is working…`
                        : `Take ${index + 1} failed: ${take.error}`}
                    </div>
                  )}
                </li>
              ))}
            </ol>
            <div className="te-claude-actions">
              {done && done.length > 1 && (
                <button
                  type="button"
                  className="te-claude-save-all"
                  title="Save every take as its own project file"
                  onClick={() =>
                    // a beat apart: a browser may drop downloads started in
                    // one go, or ask once before allowing several
                    done.forEach((index, at) =>
                      setTimeout(() => save(index), at * 250),
                    )
                  }
                >
                  Save all {done.length}
                </button>
              )}
              {onTop && (
                <button
                  type="button"
                  onClick={() => {
                    onUndo()
                    closeReport()
                  }}
                >
                  Undo
                </button>
              )}
              <button
                type="button"
                className="te-primary"
                onClick={closeReport}
              >
                {onTop ? "Keep it" : "Close"}
              </button>
            </div>
          </>
        )}
      </div>
    </>
  )
}
