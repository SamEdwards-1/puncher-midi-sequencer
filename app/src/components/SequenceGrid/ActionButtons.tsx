import { ActionTarget, EngineActions } from "@midiseq/core"
import type { MdiReactIconComponentType } from "mdi-react"
import {
  FC,
  KeyboardEvent as KeyEvent,
  memo,
  PointerEvent,
  useEffect,
} from "react"
import { useActions, useLatchActions } from "../../hooks/useActions"
import { useSelectedVoice } from "../../hooks/useSequencerView"
import { useSettings } from "../../hooks/useSettings"
import { Localized, useLocalization } from "../../localize/useLocalization"
import { targetKey, useShownModulation } from "../Modulation/ModulatedField"
import {
  GEAR_OFF_CONTROL,
  ModulationButton,
} from "../Modulation/ModulationButton"
import { cn } from "../ui/cn"
import { HandBackRightIcon, SineWaveIcon, SwapVerticalIcon } from "../ui/mdi"
import { GUTTER_RIGHT } from "../ui/Panel"
import { Toggle } from "../ui/Toggle"
import { Tooltip } from "../ui/Tooltip"
import { FlipIcon } from "./FlipIcon"
import { SyncIcon } from "./SyncIcon"

const ACTION_BUTTON =
  "flex h-8 min-w-20 touch-none items-center justify-center gap-1 rounded-2xl px-3 text-body"

const ACTION_ICON =
  "relative flex h-7 w-7 touch-none items-center justify-center rounded-full"

type Action = keyof EngineActions

const ACTIONS: {
  action: Action
  key: string
  icon: MdiReactIconComponentType
}[] = [
  { action: "hold", key: "KeyH", icon: HandBackRightIcon },
  { action: "sync", key: "KeyY", icon: SyncIcon },
  { action: "flip", key: "KeyF", icon: FlipIcon },
  { action: "transpose", key: "KeyT", icon: SwapVerticalIcon },
]

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  ["INPUT", "SELECT", "TEXTAREA"].includes(target.tagName)

// On while held or latched, like a key down. While a step's envelope has
// the action, on or off in the envelopes' colour, as a field showing a
// step's value is.
const lit = (on: boolean, live: boolean) =>
  live
    ? on
      ? "bg-envelope text-on-surface"
      : "bg-background-secondary text-envelope hover:bg-highlight"
    : on
      ? "bg-theme text-on-surface"
      : "bg-background-secondary text-fg hover:bg-highlight"

/**
 * While a step's envelope has the action, an envelope mark and words for
 * it, so that isn't told only by the button's colour (WCAG 1.4.1), as a
 * field's LiveMark does.
 */
const LiveMark: FC<{ live: boolean }> = ({ live }) => {
  const localized = useLocalization()
  return live ? (
    <>
      <SineWaveIcon
        aria-hidden
        size={12}
        data-live-mark
        className="ms-1 inline align-[-0.1em]"
      />
      <span className="sr-only"> {localized["sequencer-field-live"]}</span>
    </>
  ) : null
}

// Enter and Space, which press a focused button (WCAG 2.1.1)
const isPress = (event: KeyEvent<HTMLButtonElement>) =>
  event.key === " " || event.key === "Enter"

// "KeyH" → "H", as aria-keyshortcuts spells a key
const keyName = (code: string) => code.replace(/^Key/, "")

/**
 * An action as its button shows it, and what a press does: holds it while
 * the button is down — by pointer, or by Enter or Space while it has the
 * focus — or with Latch on, turns it on or off with a click. The latch is on
 * click, not on pointer-down, so a press slid off the button is let go of
 * (2.5.2), and Enter and Space, which click a button, latch it too. While
 * the sequence plays a step whose envelope has the action — Sync, the
 * selected voice's — the button shows it as the step has it, until it is
 * pointed at or pressed, when it shows the button's own again. Not while it
 * has the focus, which a button keeps after a click. `aria-pressed` is the
 * button's own state, held or latched, whatever it shows.
 */
const useAction = (action: Action) => {
  const { actions, setAction, toggleAction } = useActions()
  const [latch] = useLatchActions()
  const { actionKeys } = useSettings()
  const [voice] = useSelectedVoice()
  const target: ActionTarget =
    action === "sync"
      ? { kind: "action", setting: "sync", voice }
      : { kind: "action", setting: action }
  const { showing, control } = useShownModulation(target)
  const held = actions[action]
  const key = ACTIONS.find((each) => each.action === action)?.key ?? ""
  return {
    target,
    held,
    live: showing !== undefined,
    className: lit(
      showing === undefined ? held : showing.value === true,
      showing !== undefined,
    ),
    handlers: {
      "aria-pressed": held,
      // only while the window's single-key shortcuts are on
      "aria-keyshortcuts": actionKeys ? keyName(key) : undefined,
      onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
        control.onPointerDown?.(event)
        if (!latch) {
          setAction(action, true)
        }
      },
      onPointerUp: () => !latch && setAction(action, false),
      onPointerLeave: () => !latch && setAction(action, false),
      onClick: () => latch && toggleAction(action),
      onKeyDown: (event: KeyEvent<HTMLButtonElement>) => {
        if (!latch && isPress(event) && !event.repeat) {
          setAction(action, true)
        }
      },
      onKeyUp: (event: KeyEvent<HTMLButtonElement>) =>
        !latch && isPress(event) && setAction(action, false),
      onBlur: () => !latch && setAction(action, false),
      onMouseEnter: control.onMouseEnter,
      onMouseLeave: control.onMouseLeave,
    },
  }
}

/**
 * An action's hint. Each locale's hint ends with its key, "(H)" or "（H）";
 * with the single-key shortcuts off in Settings that key does nothing, so
 * the suffix is dropped rather than advertise a dead key.
 */
const useActionHint = (action: Action) => {
  const hint = useLocalization()[`sequencer-action-${action}-hint`]
  const { actionKeys } = useSettings()
  return actionKeys ? hint : hint.replace(/\s*[(（][A-Z][)）]$/, "")
}

/**
 * An action's button in the row under the grid, with the gear that opens
 * its modulation over its right end, showing while the button is hovered. The
 * button is its own label.
 */
const ActionButton: FC<{
  action: Action
  icon: MdiReactIconComponentType
}> = ({ action, icon: Icon }) => {
  const { target, held, live, className, handlers } = useAction(action)
  const hint = useActionHint(action)
  return (
    <span className="group/field relative flex">
      {/* a tooltip, not a title, so the keyboard sees the hint and its key
          too (1.4.13, 3.3.2) */}
      <Tooltip content={hint}>
        <button
          type="button"
          data-field-label
          data-held={held}
          data-live={live}
          className={cn(ACTION_BUTTON, className)}
          {...handlers}
        >
          <Icon size={16} aria-hidden />
          <Localized name={`sequencer-action-${action}`} />
          <LiveMark live={live} />
        </button>
      </Tooltip>
      {/* Sync's is the selected voice's, and another voice's is another
          gear, so one left open doesn't carry over */}
      <ModulationButton
        key={targetKey(target)}
        target={target}
        className={GEAR_OFF_CONTROL}
      />
    </span>
  )
}

// apart from the grid, which draws again each time the sequence moves on
export const ActionButtons: FC = memo(() => {
  const { setAction, toggleAction } = useActions()
  const [latch] = useLatchActions()
  const { actionKeys } = useSettings()

  // H, Y, F and T hold an action for as long as the key is down, from
  // anywhere but a text field, unless turned off in Settings (WCAG 2.1.4)
  useEffect(() => {
    if (!actionKeys) {
      return
    }
    const match = (event: KeyboardEvent) =>
      event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target)
        ? undefined
        : ACTIONS.find(({ key }) => key === event.code)

    const onKeyDown = (event: KeyboardEvent) => {
      const found = match(event)
      if (found === undefined || event.repeat) {
        return
      }
      event.preventDefault()
      if (latch) {
        toggleAction(found.action)
      } else {
        setAction(found.action, true)
      }
    }

    const onKeyUp = (event: KeyboardEvent) => {
      const found = match(event)
      if (found !== undefined && !latch) {
        setAction(found.action, false)
      }
    }

    window.addEventListener("keydown", onKeyDown)
    window.addEventListener("keyup", onKeyUp)
    return () => {
      window.removeEventListener("keydown", onKeyDown)
      window.removeEventListener("keyup", onKeyUp)
    }
  }, [actionKeys, latch, setAction, toggleAction])

  return (
    // on a phone, two rows rather than out of sight at both ends; on the
    // grid's dots, no line between them
    <div
      data-action-buttons
      className={cn(
        "flex flex-wrap items-center justify-center gap-strip ps-panel",
        GUTTER_RIGHT,
        "py-strip",
      )}
    >
      {ACTIONS.map(({ action, icon }) => (
        <ActionButton key={action} action={action} icon={icon} />
      ))}
      <Latch />
    </div>
  )
})

const Latch: FC = () => {
  const { setAction } = useActions()
  const [latch, setLatch] = useLatchActions()
  const localized = useLocalization()

  return (
    // a div, not a label: a label wrapping the switch would double-fire
    // clicks. Its hint a tooltip, shown as the switch takes the focus.
    <Tooltip content={localized["sequencer-action-latch-hint"]}>
      <div className="ms-group flex items-center gap-group text-small font-normal text-fg-secondary">
        <Toggle
          label={localized["sequencer-action-latch"]}
          checked={latch}
          onChange={(next) => {
            setLatch(next)
            // leaving latch drops anything still on
            if (!next) {
              for (const { action } of ACTIONS) {
                setAction(action, false)
              }
            }
          }}
        />
        <Localized name="sequencer-action-latch" />
      </div>
    </Tooltip>
  )
}

// An action as an icon, for the title bar, with its gear after it: the bar
// is a 28 px icon high, so a gear over the icon would sit on the strip of
// settings above the bar, and one at its corner on the icon and the next
// (2.5.8).
const ActionIcon: FC<{
  action: Action
  icon: MdiReactIconComponentType
}> = ({ action, icon: Icon }) => {
  const { target, held, live, className, handlers } = useAction(action)
  const localized = useLocalization()
  const hint = useActionHint(action)
  return (
    <span className="group/field relative flex items-center gap-0.5">
      <Tooltip content={hint}>
        <button
          type="button"
          aria-label={
            live
              ? `${localized[`sequencer-action-${action}`]}, ${localized["sequencer-field-live"]}`
              : localized[`sequencer-action-${action}`]
          }
          data-field-label
          data-held={held}
          data-live={live}
          className={cn(ACTION_ICON, className)}
          {...handlers}
        >
          <Icon size={16} />
          {live && (
            <SineWaveIcon
              aria-hidden
              size={9}
              data-live-mark
              className="absolute right-0 bottom-0"
            />
          )}
        </button>
      </Tooltip>
      <ModulationButton key={targetKey(target)} target={target} />
    </span>
  )
}

/**
 * The same actions as icons, and Latch, for the grid's title bar while the
 * buttons are scrolled away under the grid. They drop into view when
 * `shown`, and are out of reach, to the mouse, keyboard and screen readers,
 * when not.
 */
export const ActionIcons: FC<{ shown: boolean }> = ({ shown }) => (
  <div
    data-action-icons
    aria-hidden={!shown}
    inert={!shown}
    className={cn(
      "flex items-center gap-label transition-[translate,opacity] duration-200 ease-out",
      shown ? "translate-y-0 opacity-100" : "-translate-y-8 opacity-0",
    )}
  >
    {ACTIONS.map(({ action, icon }) => (
      <ActionIcon key={action} action={action} icon={icon} />
    ))}
    <Latch />
  </div>
)
