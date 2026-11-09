import {
  ModulatedSetting,
  ModulationTarget,
  ModulationValue,
} from "@midiseq/core"
import {
  FC,
  HTMLAttributes,
  ReactNode,
  useEffect,
  useRef,
  useState,
} from "react"
import { useLiveModulation } from "../../hooks/useLiveModulation"
import { useLocalization } from "../../localize/useLocalization"
import { cn } from "../ui/cn"
import { ButtonField, Field } from "../ui/Field"
import { GEAR_OFF_CONTROL, ModulationButton } from "./ModulationButton"

/** A setting's value as its field shows it: its own, or a step's for it. */
export type Shown = <T extends ModulationValue>(own: T) => T

/** A name for a setting of its own, so a gear left open for one isn't another's. */
export const targetKey = (target: ModulationTarget) =>
  [
    target.kind,
    "voice" in target ? target.voice : "",
    target.kind === "dot" ? target.dot : "",
    target.setting,
  ].join("-")

/**
 * What a setting's control shows while the sequence plays: the value a
 * step's envelope has the setting at, where one does — until the control
 * itself is pointed at, pressed or focused, when it shows the setting's own
 * value again, which is the one it changes. `showing` is the step's, or
 * undefined for the setting's own; `control` is what the control's box
 * takes to know what is done to it.
 */
export const useShownModulation = (
  target: ModulationTarget,
): {
  showing: ModulatedSetting | undefined
  control: HTMLAttributes<HTMLElement>
} => {
  const live = useLiveModulation(target)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [pressed, setPressed] = useState(false)
  const control = useRef<HTMLElement | null>(null)

  // a press lasts until it is let go, wherever that is
  useEffect(() => {
    if (!pressed) {
      return
    }
    const release = () => setPressed(false)
    window.addEventListener("pointerup", release)
    window.addEventListener("pointercancel", release)
    return () => {
      window.removeEventListener("pointerup", release)
      window.removeEventListener("pointercancel", release)
    }
  }, [pressed])

  // Focus can go with an element taken out from under it, and nothing says
  // so, so the page is asked whether the control still has it.
  const focusedNow =
    focused && control.current?.contains(document.activeElement) === true

  return {
    showing: hovered || focusedNow || pressed ? undefined : live,
    control: {
      onMouseEnter: () => setHovered(true),
      onMouseLeave: () => setHovered(false),
      onFocus: (event) => {
        control.current = event.currentTarget
        setFocused(true)
      },
      onBlur: (event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setFocused(false)
        }
      },
      onPointerDown: () => setPressed(true),
    },
  }
}

/**
 * The row of a setting a CC can drive: its label, the gear beside it that
 * opens its modulation, and its control, which shows the value a step's
 * envelope has the setting at as useShownModulation says, in the envelopes'
 * colour. The label and gear leave it be, so the gear can be opened on a
 * field showing its step's value. `children` is given the value to show for
 * the one it has; `buttons` makes the row a ButtonField.
 */
export const ModulatedField: FC<{
  label: string
  target: ModulationTarget
  buttons?: boolean
  children: (shown: Shown) => ReactNode
}> = ({ label, target, buttons = false, children }) => {
  const { showing, control } = useShownModulation(target)
  const localized = useLocalization()
  const shown: Shown = (own) =>
    showing === undefined ? own : (showing.value as typeof own)
  const Row = buttons ? ButtonField : Field

  return (
    <Row
      label={label}
      // another voice's gear is another gear, so one left open doesn't
      // carry over
      aside={<ModulationButton key={targetKey(target)} target={target} />}
      live={showing !== undefined}
      liveLabel={localized["sequencer-field-live"]}
      control={control}
    >
      {children(shown)}
    </Row>
  )
}

/**
 * One control of a row that has several, with the gear for its own setting
 * over its right end, showing while that control is hovered — not the row —
 * as an action button's does. `live` and `control` are from useShownModulation for the
 * same target, which the row reads to show the step's value. `beside` puts
 * the gear after the control, in the row's flow, where nothing above it has
 * the room (a phone's open voice's head). `gearInName` leaves the gear out,
 * for a StripRow given the same target to draw after the name.
 */
export const ModulatedControl: FC<{
  target: ModulationTarget
  live: boolean
  control: HTMLAttributes<HTMLElement>
  className?: string
  beside?: boolean
  gearInName?: boolean
  children: ReactNode
}> = ({
  target,
  live,
  control,
  className,
  beside = false,
  gearInName = false,
  children,
}) => (
  <div
    className={cn(
      "group/control relative min-w-0",
      beside ? "flex items-center gap-0.5" : "grid",
      className,
    )}
  >
    <div
      {...control}
      data-live={live}
      className={cn("ds-field-control grid min-w-0", beside && "flex-1")}
    >
      {children}
    </div>
    {/* Off the control, not at its corner, where it covered the control
        and its neighbour (2.5.8): over its right end in the name row, so
        in a joined bar (ds-joined) clear of the next field's name too. */}
    {!gearInName && (
      <ModulationButton
        key={targetKey(target)}
        target={target}
        ofControl
        className={beside ? "bg-background" : GEAR_OFF_CONTROL}
      />
    )}
  </div>
)
