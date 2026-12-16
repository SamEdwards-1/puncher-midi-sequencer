import {
  CC_NAMES,
  CustomPresetJSON,
  choiceIndex,
  defaultModulation,
  heldPresetChoices,
  ModulationJSON,
  ModulationTarget,
  ModulationValue,
  modulationChoices,
  modulationCount,
  modulationOf,
  nextModulationCC,
  rhythmConflict,
  sameTarget,
} from "@midiseq/core"
import {
  createContext,
  FC,
  RefObject,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"
import { useShowModulation } from "../../actions/modulation"
import { usePatchEditor } from "../../actions/patch"
import { useFeatureOpen } from "../../hooks/useFeatureOpen"
import { usePatch, usePatchSelector } from "../../hooks/usePatch"
import { useSelectedStep } from "../../hooks/useSequencerView"
import {
  Localized,
  useFormat,
  useLocalization,
} from "../../localize/useLocalization"
import { trackModulationSet } from "../../services/analytics"
import { Button } from "../ui/Button"
import { cn } from "../ui/cn"
import { CogIcon, CogOutlineIcon } from "../ui/mdi"
import { Select } from "../ui/Select"
import { Stepper } from "../ui/Stepper"
import { modulationTargetLabel, modulationValueLabel } from "./labels"

// 24 px square, the least a pointer target may be (WCAG 2.5.8): a 14 px cog
// in it, so the box is the target, and axe measures it as one. Its focus ring
// is drawn inside the box: the gear sits 2px under the top of the strip's
// scrolling panel, which clips anything outside it.
const GEAR =
  "flex size-6 flex-none items-center justify-center ds-round-ring rounded-control transition-opacity duration-100 [--midiseq-ring-gap:-2px] hover:bg-highlight"

/**
 * A gear in line after its control's name (StripRow). The name's line is
 * 12 px tall with 4 px under it, so the 24 px box hangs up from the control's
 * top edge without covering the control (2.5.8), adding nothing to the line's
 * height; the padding brings the cog back level with the name.
 */
export const GEAR_AFTER_NAME = "relative -mt-2 -mb-1 flex-none pt-1"

/**
 * Where the gear of one control among others goes: out of the control's
 * box, never over it or a neighbour (2.5.8 counts an overlapped target as
 * only what is left of it). Above the control, over its right end, in the
 * name row a strip has there, and the gap over it; in a sheet's row, where
 * the name is beside the control and the row above is right on top of it,
 * at the control's left, at the end of the name's column. The places these
 * go are checked by eye in headless Edge (#302): a new place for one needs
 * the room, a name row's 16 px and 8 px of gap over it.
 */
export const GEAR_OFF_CONTROL =
  "absolute right-1.5 bottom-full z-10 bg-background [.ds-sheet-row_&]:top-1/2 [.ds-sheet-row_&]:right-full [.ds-sheet-row_&]:bottom-auto [.ds-sheet-row_&]:me-3 [.ds-sheet-row_&]:-translate-y-1/2"
// Out of sight until its field's label is hovered, or it is itself, or it
// has the keyboard's focus; where nothing can hover, always there.
const UNTIL_HOVERED =
  "opacity-0 group-has-[[data-field-label]:hover]/field:opacity-100 hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
// the same for a gear of one control among several in a row, which shows
// while that control is hovered, not the row
const UNTIL_CONTROL_HOVERED =
  "opacity-0 group-hover/control:opacity-100 hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"

// The popover goes in the top layer where the browser has one, as the
// Presets panel does; elsewhere, as in jsdom, a popover is only ever hidden.
const POPOVER =
  typeof HTMLElement !== "undefined" && "showPopover" in HTMLElement.prototype
    ? "manual"
    : undefined

// digits are all a typed CC number means; the stepper clamps it
const parseNumber = (text: string) => {
  const number = Number.parseInt(text.replace(/[^0-9]/g, ""), 10)
  return Number.isFinite(number) ? number : null
}

// A modulated setting's name and gear, bright enough to find among the rest: the
// theme's colour for the selected step's ring, on every setting. Not a voice's
// colour on a voice's setting, which falls short on light themes: the ring has
// text floors on every ground a setting's name is set on (theme/contrast.ts).
const MODULATED_COLOUR =
  "var(--midiseq-step-ring, var(--midiseq-step-selected, var(--midiseq-theme)))"
const modulatedGearColour = (blocked: boolean) =>
  blocked
    ? `color-mix(in srgb, ${MODULATED_COLOUR} 50%, transparent)`
    : MODULATED_COLOUR

/**
 * The colour of a setting's name and gear while it is modulated, so the name
 * says so too; undefined while it isn't.
 */
export const useModulatedColour = (
  target: ModulationTarget,
): string | undefined => {
  const modulated = usePatchSelector(
    (patch) => modulationOf(patch, target) !== undefined,
    [JSON.stringify(target)],
  )
  return modulated ? modulatedGearColour(false) : undefined
}

/**
 * Gears a part of the page turns off, and why (#310): the Presets panel
 * turns off its Pace's while the voice's Preset is modulated, Pace keeping
 * its own modulation in the strip. `describedBy` names the element that
 * says so where everyone can read it. A voice's Preset and its Hits, Length
 * and Rotate turn each other's off wherever their gears are, from the patch
 * (rhythmConflict), with or without this.
 */
export interface GearBlocks {
  reason: (target: ModulationTarget) => string | undefined
  describedBy?: string
}
export const GearBlocksContext = createContext<GearBlocks | null>(null)

/**
 * The gear beside a setting's label, which opens its modulation: a CC that
 * drives the setting from the steps' envelopes. It shows while the label is
 * hovered, and stays, in a brighter colour (modulatedGearColour), while the
 * setting is modulated. `className` places it. Blocked (GearBlocks), it stays in the
 * tab order, dimmed and aria-disabled, its tooltip saying why, and opens
 * nothing.
 */
export const ModulationButton: FC<{
  target: ModulationTarget
  className?: string
  // shown while its own control is hovered, in a group/control
  ofControl?: boolean
  // always drawn: what it is in shows and hides it (the Presets list's rows)
  always?: boolean
  // 44 px, for a finger, as a phone's sheet's rows are
  big?: boolean
  // told as its popover opens and closes
  onOpenChange?: (open: boolean) => void
}> = ({
  target,
  className,
  ofControl = false,
  always = false,
  big = false,
  onOpenChange,
}) => {
  const localized = useLocalization()
  const format = useFormat()
  // the setting's own modulation, which most edits leave as it was; a
  // target comes new with each render, so it goes by what it says
  const modulation = usePatchSelector(
    (patch) => modulationOf(patch, target),
    [JSON.stringify(target)],
  )
  // the rhythm setting whose modulation keeps this one from having one
  const conflict = usePatchSelector(
    (patch) => rhythmConflict(patch.modulations, target)?.setting,
    [JSON.stringify(target)],
  )
  const blocks = useContext(GearBlocksContext)
  const blocked =
    conflict === undefined
      ? blocks?.reason(target)
      : localized[
          conflict === "preset"
            ? "sequencer-modulation-blocked-euclid"
            : "sequencer-modulation-blocked-preset"
        ]
  const button = useRef<HTMLButtonElement>(null)
  const [open, setOpenState] = useState(false)
  const setOpen = (next: boolean) => {
    setOpenState(next)
    onOpenChange?.(next)
  }
  // Gone while open — the Presets list's gear moving to another row as an
  // undo takes its custom preset away — it is told closed too, or a list
  // holding its rows for the popover would hold them for good.
  const closing = useRef<(() => void) | undefined>(undefined)
  closing.current = open ? () => onOpenChange?.(false) : undefined
  useEffect(() => () => closing.current?.(), [])
  // a modulated setting's gear says so in its name, not only in its filled
  // icon and its title (4.1.2)
  const name =
    modulation === undefined
      ? format("sequencer-modulation-settings", {
          target: modulationTargetLabel(target, localized),
        })
      : format("sequencer-modulation-settings-by", {
          target: modulationTargetLabel(target, localized),
          cc: modulation.cc,
        })

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={name}
        aria-haspopup={blocked === undefined ? "dialog" : undefined}
        aria-expanded={blocked === undefined ? open : undefined}
        aria-disabled={blocked !== undefined || undefined}
        aria-describedby={
          blocked === undefined ? undefined : blocks?.describedBy
        }
        title={
          blocked ??
          (modulation === undefined
            ? name
            : format("sequencer-modulation-by", { cc: modulation.cc }))
        }
        data-modulated={modulation !== undefined}
        data-blocked={blocked !== undefined}
        style={
          modulation === undefined
            ? undefined
            : { color: modulatedGearColour(blocked !== undefined) }
        }
        className={cn(
          // blocked, it is the gear without its hover, faded; big, in a
          // sheet's row (the Presets list on a phone), 44 px, not 24
          (blocked === undefined
            ? GEAR
            : GEAR.replace("hover:bg-highlight", "cursor-not-allowed")
          ).replace("size-6", big ? "size-11" : "size-6"),
          modulation === undefined &&
            (blocked === undefined
              ? "text-fg-tertiary hover:text-fg"
              : "text-fg-tertiary/50"),
          always || modulation !== undefined || open
            ? "opacity-100"
            : ofControl
              ? UNTIL_CONTROL_HOVERED
              : UNTIL_HOVERED,
          className,
        )}
        onClick={() => {
          if (blocked === undefined) {
            setOpen(!open)
          }
        }}
      >
        {modulation === undefined ? (
          <CogOutlineIcon size={14} />
        ) : (
          <CogIcon size={14} />
        )}
      </button>
      {open && blocked === undefined && (
        <ModulationPopover
          target={target}
          anchor={button}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  )
}

/**
 * A setting's modulation: its CC, offered as the next undefined one nothing
 * uses, and the range of the setting's values the CC's 0 to 127 run across.
 * Once the setting is modulated, changes land as they are made.
 */
const ModulationPopover: FC<{
  target: ModulationTarget
  anchor: RefObject<HTMLElement | null>
  onClose: () => void
}> = ({ target, anchor, onClose }) => {
  const patch = usePatch()
  const localized = useLocalization()
  const format = useFormat()
  const { editModulation, removeModulation } = usePatchEditor()
  const showModulation = useShowModulation()
  const [step] = useSelectedStep()
  useFeatureOpen("modulation")
  const popup = useRef<HTMLDivElement>(null)
  // the changes made while it is open count as one edit
  const editTracked = useRef(false)
  const existing = modulationOf(patch, target)
  // What isn't in the patch: a modulation still to be given, or a change to
  // one that can't land, its CC being another's. Until there is one, what
  // a new modulation would be, which follows the patch: a modulation taken
  // away is offered again as it would start.
  const [draft, setDraft] = useState<ModulationJSON | null>(null)
  const fallback = defaultModulation(patch, target, nextModulationCC(patch))
  const shown = { ...(draft ?? existing ?? fallback), target }
  const clash = patch.modulations.find(
    (modulation) =>
      modulation.cc === shown.cc && !sameTarget(modulation.target, target),
  )
  // the steps sending the setting's CC, which it modulates on, or for a CC
  // still to be given, the steps that would start modulating too
  const listed = existing?.cc ?? shown.cc
  const onSteps = patch.steps.flatMap((each, index) =>
    each.envelopes.some(({ cc }) => cc === listed) ? [index] : [],
  )

  const change = (next: ModulationJSON) => {
    const taken = patch.modulations.some(
      (modulation) =>
        modulation.cc === next.cc && !sameTarget(modulation.target, target),
    )
    if (existing === undefined || taken) {
      setDraft(next)
      return
    }
    setDraft(null)
    // a run of steps on the CC number is one edit
    editModulation(next, `modulation-${JSON.stringify(target)}`)
    if (!editTracked.current) {
      editTracked.current = true
      trackModulationSet(next, "edit", "editor")
    }
  }

  // Below the gear, or above it, kept inside the window once its size is
  // known. In the top layer, so nothing of the card it opens from — its
  // ring, its close button, the dots' options, a stacking context round the
  // settings — nor what comes after the lanes draws over it or takes its
  // presses; still in the gear's tree, for its theme, its tab order and the
  // presses it counts as its own. It follows the gear as the page, or a
  // panel the gear is in, scrolls, and as the window resizes, as the Presets
  // panel does, and again after every edit, which may change its height.
  const [at, setAt] = useState({ x: 0, y: 0 })
  const place = useRef(() => {})
  place.current = () => {
    const element = popup.current
    const gear = anchor.current?.getBoundingClientRect()
    if (element === null || gear === undefined) {
      return
    }
    const { width, height } = element.getBoundingClientRect()
    const margin = 8
    const x = Math.min(
      Math.max(margin, gear.left),
      window.innerWidth - width - margin,
    )
    // above the gear where there is no room below and there is above, so
    // it doesn't cover the gear and its setting
    const below = gear.bottom + 4
    const above = gear.top - 4 - height
    const y = Math.min(
      Math.max(
        margin,
        below + height > window.innerHeight - margin && above >= margin
          ? above
          : below,
      ),
      window.innerHeight - height - margin,
    )
    if (x !== at.x || y !== at.y) {
      setAt({ x, y })
    }
  }
  useLayoutEffect(() => {
    const element = popup.current
    if (
      POPOVER !== undefined &&
      element !== null &&
      !element.matches(":popover-open")
    ) {
      element.showPopover()
    }
    place.current()
    const onScroll = (event: Event) => {
      if (!popup.current?.contains(event.target as Node)) {
        place.current()
      }
    }
    const onResize = () => place.current()
    window.addEventListener("scroll", onScroll, true)
    window.addEventListener("resize", onResize)
    return () => {
      window.removeEventListener("scroll", onScroll, true)
      window.removeEventListener("resize", onResize)
    }
  }, [])
  useLayoutEffect(() => place.current())

  // closes on a click elsewhere — the gear toggles it itself — or Escape
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (
        !popup.current?.contains(target) &&
        !anchor.current?.contains(target)
      ) {
        onClose()
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        // the focus, if it was in the popover, goes back to its gear
        if (popup.current?.contains(document.activeElement)) {
          anchor.current?.focus()
        }
        onClose()
      }
    }
    // and once Tab takes the focus out of it and its gear, rather than stay
    // open over the controls it went to (WCAG 2.4.11, 1.4.13)
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target as Node
      if (
        !popup.current?.contains(target) &&
        !anchor.current?.contains(target)
      ) {
        onClose()
      }
    }
    window.addEventListener("pointerdown", onPointerDown)
    window.addEventListener("keydown", onKeyDown)
    document.addEventListener("focusin", onFocusIn)
    return () => {
      window.removeEventListener("pointerdown", onPointerDown)
      window.removeEventListener("keydown", onKeyDown)
      document.removeEventListener("focusin", onFocusIn)
    }
  }, [anchor, onClose])

  const title = modulationTargetLabel(target, localized)
  const count = modulationCount(shown)
  // From stays the low end and To the high, so each offers only its own side
  // of the other, and an envelope's line goes up as the value does
  const choices = modulationChoices(target)
  const fromAt = Math.max(0, choiceIndex(choices, shown.from))
  const toAt = Math.max(0, choiceIndex(choices, shown.to))

  return (
    <div
      ref={popup}
      role="dialog"
      aria-label={format("sequencer-modulation-of", { target: title })}
      data-modulation-popover
      popover={POPOVER}
      className="fixed inset-auto z-30 m-0 box-border flex w-72 flex-col gap-group ds-popover border p-strip text-body text-fg-secondary shadow-[0_1rem_3rem_var(--midiseq-shadow)]"
      style={{ left: at.x, top: at.y }}
    >
      <div className="text-small font-semibold text-fg">
        {title}
        <span className="font-normal text-fg-tertiary">
          {" "}
          · <Localized name="sequencer-modulation" />
        </span>
      </div>

      <div className="grid grid-cols-[3rem_1fr] items-center gap-group">
        <span>
          <Localized name="sequencer-modulation-cc" />
        </span>
        <div className="flex min-w-0 items-center gap-group">
          <div className="w-28 flex-none">
            <Stepper
              label={format("sequencer-modulation-cc-of", { target: title })}
              value={shown.cc}
              min={0}
              max={127}
              parse={parseNumber}
              invalid={clash !== undefined}
              onChange={(cc) => change({ ...shown, cc })}
            />
          </div>
          {/* two lines before it is cut off, so a long name ("Sound
              Controller 10") shows whole, not only in its tooltip */}
          <span
            className="line-clamp-2 min-w-0 text-small text-fg-tertiary"
            title={CC_NAMES[shown.cc]}
          >
            {CC_NAMES[shown.cc]}
          </span>
        </div>

        <RangeSelect
          label={localized["sequencer-modulation-from"]}
          target={target}
          value={shown.from}
          offers={(index) => index <= toAt}
          custom={patch.customPresets}
          onChange={(from) => change({ ...shown, from })}
        />
        <RangeSelect
          label={localized["sequencer-modulation-to"]}
          target={target}
          value={shown.to}
          offers={(index) => index >= fromAt}
          custom={patch.customPresets}
          onChange={(to) => change({ ...shown, to })}
        />
      </div>

      <div className="text-small text-fg-tertiary" data-modulation-count>
        {format("sequencer-modulation-values", { count })} ·{" "}
        {localized["sequencer-modulation-cc-range"]}
      </div>
      {existing !== undefined && (
        <div className="text-small text-fg-tertiary" data-modulation-steps>
          {onSteps.length === 0 ? (
            <Localized name="sequencer-modulation-on-none" />
          ) : (
            format("sequencer-modulation-on", {
              count: onSteps.length,
              steps: onSteps.map((index) => index + 1).join(", "),
            })
          )}
        </div>
      )}
      {clash !== undefined && (
        <div className="text-small text-error" role="alert">
          {format("sequencer-modulation-taken", {
            cc: shown.cc,
            target: modulationTargetLabel(clash.target, localized),
          })}
        </div>
      )}
      {existing === undefined && clash === undefined && onSteps.length > 0 && (
        <div className="text-small text-yellow">
          {format("sequencer-modulation-on-steps", {
            cc: shown.cc,
            count: onSteps.length,
          })}
        </div>
      )}

      <div className="flex items-center gap-group pt-label">
        {existing === undefined ? (
          <Button
            type="button"
            size="sm"
            primary
            disabled={clash !== undefined}
            onClick={() => {
              setDraft(null)
              showModulation(target, shown)
            }}
          >
            <Localized name="sequencer-modulation-assign" />
          </Button>
        ) : (
          <>
            <Button
              type="button"
              size="sm"
              onClick={() => showModulation(target)}
            >
              {format("sequencer-modulation-show", { step: step + 1 })}
            </Button>
            <div className="grow" />
            <Button
              type="button"
              size="sm"
              title={localized["sequencer-modulation-remove-hint"]}
              onClick={() => {
                removeModulation(target)
                // the focus, not to be lost with the popover, goes to its gear
                if (popup.current?.contains(document.activeElement)) {
                  anchor.current?.focus()
                }
                onClose()
              }}
            >
              <Localized name="sequencer-modulation-remove" />
            </Button>
          </>
        )}
      </div>
    </div>
  )
}

/**
 * One end of a modulation's range, from every value its setting has — but
 * for a Preset, only the custom slots the patch holds (and the end itself,
 * should its slot be empty): an empty one is a choice too, playing the dots
 * as drawn, but not one to offer (customPresets.ts).
 */
const RangeSelect: FC<{
  label: string
  target: ModulationTarget
  value: ModulationJSON["from"]
  // which of the setting's choices, by index, this end may be
  offers: (index: number) => boolean
  custom: readonly CustomPresetJSON[] | undefined
  onChange: (value: ModulationJSON["from"]) => void
}> = ({ label, target, value, offers, custom, onChange }) => {
  const localized = useLocalization()
  const format = useFormat()
  const choices = modulationChoices(target)
  const at = Math.max(0, choiceIndex(choices, value))
  const offered: readonly ModulationValue[] =
    target.kind === "voice" && target.setting === "preset"
      ? heldPresetChoices(custom)
      : choices
  const option = (index: number) => (
    <option key={index} value={index}>
      {modulationValueLabel(target, choices[index], localized, custom, format)}
    </option>
  )
  return (
    <>
      <span>{label}</span>
      <Select
        aria-label={`${modulationTargetLabel(target, localized)} ${label}`}
        className="min-w-0"
        value={String(at)}
        onChange={(event) => onChange(choices[Number(event.target.value)])}
      >
        {choices.map((choice, index) =>
          index === at || (offers(index) && offered.includes(choice))
            ? option(index)
            : null,
        )}
      </Select>
    </>
  )
}
