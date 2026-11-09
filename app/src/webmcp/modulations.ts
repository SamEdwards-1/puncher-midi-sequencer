import {
  defaultModulation,
  MAX_PATTERN_LENGTH,
  ModulationJSON,
  ModulationTarget,
  modulationOf,
  nextModulationCC,
  removeModulation,
  rhythmConflict,
  sameTarget,
  setModulation,
} from "@midiseq/core"
import { trackModulations } from "../services/analytics"
import { describeModulation, modulationLabel } from "./describe"
import {
  InputError,
  MODULATION_SETTING_NAMES,
  modulationSettingName,
  readBoolean,
  readFields,
  readList,
  readModulationSetting,
  readModulationValue,
  readNumber,
  readVoice,
} from "./input"
import {
  boolean,
  fieldsOf,
  integer,
  list,
  named,
  object,
  oneOf,
  present,
  ToolContext,
  text,
  tool,
} from "./tool"

const MODULATION = object(
  {
    setting: oneOf(
      MODULATION_SETTING_NAMES,
      "The setting the CC drives: a voice's enabled, pace, gate, rule, transpose_amt, transpose_fit, pattern_length, channel or instrument, or its sync; a voice's rhythm, as its Presets panel sets it: preset, which changes only the dots that start while a step's envelope holds a preset other than what they are, within one loop of the pattern from the step's start, never the voice's length, pace or rule; or euclidean_hits, euclidean_length or euclidean_rotate, which redraw the voice's dots for a whole step whose value differs from what they are, as it lands — a voice's preset and its Euclidean settings can't both be modulated; one of a voice's dots' articulation, ratchet, probability or condition; the sequencer's pace, max_notes_per_step or sync_voices (its size, direction, loop, scale, tonic, transpose and fit are set once and can't be modulated); or the hold, flip or transpose action",
    ),
    voice: integer(
      "The voice whose setting it is, 1 to 4: needed for a voice's settings, its dots' and sync. Without one, pace, transpose_amt and transpose_fit are the sequencer's",
      1,
      4,
    ),
    dot: integer(
      "The dot of the voice's pattern whose option it is, 1 to 16: needed for a dot's articulation, ratchet, probability and condition, and for nothing else",
      1,
      16,
    ),
    cc: integer(
      "The controller that drives it; each drives one setting. A new modulation takes the first undefined controller nothing uses unless given",
      0,
      119,
    ),
    from: text(
      'The low end of the range, the setting\'s value the CC\'s 0 stands for, as its field takes it: a pace ("16th"), a gate in percent (35), a rule ("updown"), semitones (-7), a fit ("up"), a pattern length (8), a preset\'s id ("tresillo", or "none" for the voice\'s own dots), Euclidean hits (0 to 16), length (1 to 16) or rotate (0 to 15), a channel (1 to 16), an instrument ("Vibraphone"), a tonic ("F#"), a scale without its tonic ("minor", or "none"), a dot\'s articulation ("hold"), ratchet (1 to 4), probability (50) or condition ("3:3"), or on or off for an action, a voice\'s enabled or sync_voices. A new modulation runs across all of the setting\'s values unless given, or for a scale the patch has, its ten scales without none',
    ),
    to: text(
      "The high end of the range, the value the CC's 127 stands for. The values between from and to spread evenly across the CC's, lowest first, so an envelope goes up as the value does: a longer pace and a higher probability are higher, and a setting with no such order goes as its field lists it. From and to given the other way round are swapped",
    ),
    remove: boolean(
      "Stops the CC driving the setting. The steps' envelopes for it stay, as plain CCs",
    ),
  },
  ["setting"],
)

// Which setting an entry names. A voice's needs the voice, and pace,
// transpose_amt and transpose_fit without one are the sequencer's.
const readTarget = (
  fields: Record<string, unknown>,
  where: string,
): ModulationTarget => {
  const setting = readModulationSetting(fields.setting, `${where}.setting`)
  const voice = present(fields.voice)
    ? readVoice(fields.voice, `${where}.voice`)
    : null
  const name = modulationSettingName(setting)
  const dot = present(fields.dot)
    ? readNumber(fields.dot, `${where}.dot`, 1, MAX_PATTERN_LENGTH) - 1
    : null
  switch (setting) {
    case "articulation":
    case "ratchet":
    case "probability":
    case "condition":
      if (voice === null || dot === null) {
        throw new InputError(
          `${where}: ${name} is a dot's, so give the voice, 1 to 4, and the dot, 1 to 16`,
        )
      }
      return { kind: "dot", voice, dot, setting }
  }
  if (dot !== null) {
    throw new InputError(`${where}: ${name} isn't a dot's, so give no dot`)
  }
  switch (setting) {
    case "hold":
    case "flip":
    case "transpose":
      if (voice !== null) {
        throw new InputError(
          `${where}: ${name} is an action for the whole sequence, so give no voice`,
        )
      }
      return { kind: "action", setting }
    case "sync":
      if (voice === null) {
        throw new InputError(
          `${where}: each voice has a sync of its own, so give the voice`,
        )
      }
      return { kind: "action", setting, voice }
    case "maxNotesPerStep":
    case "syncVoices":
      if (voice !== null) {
        throw new InputError(
          `${where}: ${name} is the sequencer's, so give no voice`,
        )
      }
      return { kind: "sequencer", setting }
    case "pace":
      return voice === null
        ? { kind: "sequencer", setting }
        : { kind: "voice", voice, setting }
    default:
      if (voice === null) {
        throw new InputError(
          `${where}: ${name} is a voice's, so give the voice, 1 to 4`,
        )
      }
      return { kind: "voice", voice, setting }
  }
}

/**
 * Settings bound to CCs, as a setting's gear makes them: what makes the
 * steps' envelopes change a voice's pace or the sequencer's as the sequence
 * plays. All of it one undo, or none of it if any can't be done.
 */
export const modulationsTool = ({ stores, view, edit }: ToolContext) =>
  tool({
    name: "set_modulations",
    title: "Bind settings to CCs",
    description:
      "Makes, changes or removes modulations, as a setting's gear does. A modulation lets a CC drive a setting — a voice's pace, rule or transpose, the sequencer's pace, an action — so a step with an envelope for that CC sets the setting as the envelope goes, across that step, and a step without one leaves the setting as it is. The CC's values 0 to 127 spread evenly over the setting's values from `from` to `to`. A setting has at most one modulation, and a CC drives one setting. Changing a modulation takes the envelopes on its CC along, so each step plays as it did wherever it can. List each by its setting, and a voice's by its voice, with only what should change; the whole call is one entry in the app's undo history. The first voice whose setting is modulated is shown, its card opened in the lanes with the setting's gear in it, which also makes it the voice Sync plays. Then draw envelopes for the CC with set_steps: each modulation returned lists the CC value that stands for each of its setting's values.",
    input: object(
      {
        modulations: list(
          MODULATION,
          "The modulations to make, change or remove",
        ),
      },
      ["modulations"],
    ),
    run: (input) => {
      const before = stores.sequencerStore.patch
      let patch = before
      const edited: ModulationTarget[] = []
      const removed: string[] = []
      const warnings: string[] = []

      readList(input.modulations, "modulations").forEach((item, position) => {
        const at = `modulations[${position}]`
        const fields = readFields(item, at, fieldsOf(MODULATION))
        const target = readTarget(fields, at)
        const label = modulationLabel(target)
        const existing = modulationOf(patch, target)
        const changes = ["cc", "from", "to"].filter((field) =>
          present(fields[field]),
        )

        if (
          present(fields.remove) &&
          readBoolean(fields.remove, `${at}.remove`)
        ) {
          if (changes.length > 0) {
            throw new InputError(
              `${at}: remove takes ${label}'s modulation away, so give no ${changes.join(" or ")}`,
            )
          }
          if (existing === undefined) {
            throw new InputError(`${at}: ${label} has no modulation to remove`)
          }
          patch = removeModulation(patch, target)
          removed.push(label)
          return
        }
        if (existing !== undefined && changes.length === 0) {
          throw new InputError(
            `${at} changes nothing: ${label} is modulated already, so give its cc, from or to, or remove it`,
          )
        }
        // a voice's preset and its Euclidean settings exclude each other
        // (#310), as the Presets panel's gears do
        const conflict = rhythmConflict(patch.modulations, target)
        if (conflict !== undefined) {
          throw new InputError(
            `${at}: ${label} can't be modulated while ${modulationLabel(conflict)} is, as a voice's preset and its euclidean_hits, euclidean_length and euclidean_rotate exclude each other, so remove that modulation first`,
          )
        }

        const cc = present(fields.cc)
          ? readNumber(fields.cc, `${at}.cc`, 0, 119)
          : (existing?.cc ?? nextModulationCC(patch))
        const clash = patch.modulations.find(
          (modulation) =>
            modulation.cc === cc && !sameTarget(modulation.target, target),
        )
        if (clash !== undefined) {
          throw new InputError(
            `${at}: CC ${cc} drives ${modulationLabel(clash.target)} already, and a CC drives one setting, so give another cc`,
          )
        }
        const start = existing ?? defaultModulation(patch, target, cc)
        const next: ModulationJSON = {
          target,
          cc,
          from: present(fields.from)
            ? readModulationValue(target, fields.from, `${at}.from`)
            : start.from,
          to: present(fields.to)
            ? readModulationValue(target, fields.to, `${at}.to`)
            : start.to,
        }

        // envelopes the steps already have for the CC start driving it
        if (existing?.cc !== cc) {
          const sending = patch.steps.flatMap((step, index) =>
            step.envelopes.some((envelope) => envelope.cc === cc)
              ? [index]
              : [],
          )
          if (sending.length > 0) {
            warnings.push(
              `${label} now follows the envelopes for CC ${cc} that ${named("step", sending)} already had`,
            )
          }
        }
        patch = setModulation(patch, next)
        if (!edited.some((each) => sameTarget(each, target))) {
          edited.push(target)
        }
      })
      if (edited.length === 0 && removed.length === 0) {
        throw new InputError("modulations lists nothing to change")
      }

      edit(patch)
      trackModulations(before, patch, "agent")
      // a voice's gear is in its card in the lanes, shown as a click on
      // its lane's name shows it, which Sync follows
      const voice = edited.flatMap((target) =>
        "voice" in target ? [target.voice] : [],
      )[0]
      if (voice !== undefined) {
        view.selectVoice(voice)
        stores.player.setSelectedVoice(voice)
      }
      const modulations = edited.flatMap((target) => {
        const modulation = modulationOf(patch, target)
        return modulation === undefined
          ? []
          : [describeModulation(patch, modulation)]
      })
      const idle = modulations.filter(({ steps }) => steps.length === 0)
      return {
        modulations,
        ...(removed.length > 0 && { removed }),
        ...(idle.length > 0 && {
          note: `No step has an envelope for ${idle
            .map(({ label, cc }) => `${label}'s CC ${cc}`)
            .join(
              ", ",
            )} yet, so nothing drives it: draw them with set_steps, using the values' CC values`,
        }),
        ...(warnings.length > 0 && { warnings }),
      }
    },
  })
