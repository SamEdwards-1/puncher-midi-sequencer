// The contrast floors every theme keeps: WCAG 2.2 1.4.3 (text, 4.5:1) and
// 1.4.11 (non-text, 3:1), as pairs of palette colours. The theme utility
// (fromVSCode.ts) lifts each made theme to these as its last step, and
// themes.test.ts holds every theme, the two built-in ones in styles.css
// included, to them. A pair belongs here when the app draws the first colour
// on the second as text, or as the only edge of a control; see #300 and the
// audit in #296.
//
// Order matters: a colour is lifted against each of its grounds in turn, so
// its hardest ground goes last, where nothing moves it back.

import { apart, contrast, parseColour, type RGBA, toHex } from "./colour.ts"

export const TEXT = 4.5
export const NON_TEXT = 3

/** [the colour lifted, the colour it stands against, minimum ratio] */
export type Floor = [string, string, number]

export const FLOORS: Floor[] = [
  // primary text, on every surface it is set on. Not on `step`: a step with
  // notes sets its number in --step-on-fill (components.css), dark or light
  // by the fill's own lightness, so a theme's fg never stands on it.
  ["fg", "editor-background", TEXT],
  ["fg", "background-dark", TEXT],
  ["fg", "background", TEXT],
  ["fg", "background-secondary", TEXT],
  // secondary text: step numbers, dialog bodies, unselected lane tabs (on
  // background-secondary)
  ["fg-secondary", "editor-background", TEXT],
  ["fg-secondary", "background-dark", TEXT],
  ["fg-secondary", "background", TEXT],
  ["fg-secondary", "background-secondary", TEXT],
  // tertiary text: the strips' labels, hints, descriptions. Disabled text
  // is exempt (1.4.3), and takes its dimming from opacity instead.
  ["fg-tertiary", "background-dark", TEXT],
  ["fg-tertiary", "background", TEXT],
  ["fg-tertiary", "background-secondary", TEXT],
  ["ruler-label", "ruler-background", TEXT],
  // white (or the theme's own) on the accent: primary buttons, chosen
  // radios. Listed accent-first so the accent moves, not the text on it.
  ["theme", "on-surface", TEXT],
  // coloured text: live modulation values, cut warnings
  ["envelope", "background", TEXT],
  ["envelope", "background-secondary", TEXT],
  ["yellow", "background", TEXT],
  // the name of a modulated setting (ModulationButton), wherever a setting's
  // name is set: the strips, the voice cards and the panels
  ["step-ring", "background-dark", TEXT],
  ["step-ring", "background-secondary", TEXT],
  ["step-ring", "background", TEXT],
  // the only edge of a field (Select, Stepper, ComboBox, checkbox), of an
  // empty step pad, and of an off pattern dot
  ["divider", "background-dark", NON_TEXT],
  ["divider", "background", NON_TEXT],
  // the focus ring and the selected step's ring
  ["theme", "background-dark", NON_TEXT],
  ["theme", "background", NON_TEXT],
]

/** Each floor a palette falls short of, with the ratio it has. */
export const shortfalls = (colour: (name: string) => RGBA) =>
  FLOORS.flatMap(([fore, ground, minimum]) => {
    const ratio = contrast(colour(fore), colour(ground))
    // a hair under, as hex rounding leaves it, still fails: no tolerance
    return ratio >= minimum ? [] : [{ fore, ground, minimum, ratio }]
  })

/**
 * Lifts each colour to its floors, moving only its lightness (colour.ts
 * `apart`), and returns the colours it moved. Colours are judged as the hex
 * they'll be written as, since rounding can leave a ratio a hair under.
 */
export const lift = (
  colour: (name: string) => RGBA,
  set: (name: string, value: RGBA) => void,
) => {
  const seen = (name: string) => parseColour(toHex(colour(name))) as RGBA
  const short = ([fore, ground, minimum]: Floor) =>
    contrast(seen(fore), seen(ground)) < minimum
  const moved = new Set<string>()
  // rounds until nothing is short, since lifting the accent off its text
  // can sink it into the background; a handful settle every theme there is
  for (let round = 0; round < 12 && FLOORS.some(short); round++) {
    for (const floor of FLOORS) {
      const [fore, ground, minimum] = floor
      if (!short(floor)) {
        continue
      }
      // aimed a little higher each round: a dark, out-of-gamut colour can
      // round to a hex that loses more than apart's own margin
      const aim = minimum + round * 0.03
      set(fore, apart(seen(fore), seen(ground), aim))
      moved.add(fore)
      // light text on a mid-grey step, say, can't get there alone: the
      // ground gives the rest
      if (short(floor)) {
        set(ground, apart(seen(ground), seen(fore), aim))
        moved.add(ground)
      }
    }
  }
  return moved
}
