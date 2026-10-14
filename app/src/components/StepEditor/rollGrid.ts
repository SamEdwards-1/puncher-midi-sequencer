import { PIANO_WIDTH } from "./PianoKeys"

// The piano roll's three columns: its keys, the plot across the rest of the
// column, and the axis naming values down the right. The voice lanes, laid
// out against the roll (see VoiceLanes' timeline), take the same columns, so
// each dot sits over the notes it plays; change one and the lanes follow.
//
// the keys' column: the keyboard and the line at its right
export const ROLL_KEYS = PIANO_WIDTH + 1
export const ROLL_AXIS = 36
// how far in from the plot's edges the step's start and end are drawn
export const ROLL_PAD = 6
