// Intervals and suffixes shared by chord recognition and progression notation.
// Declaration order breaks recognition ties when neither root is the bass.
export const chordDefinitions = {
  major: { type: "major", intervals: [0, 4, 7], suffix: "" },
  minor: { type: "minor", intervals: [0, 3, 7], suffix: "m" },
  dominant7: { type: "7", intervals: [0, 4, 7, 10], suffix: "7" },
  major7: { type: "maj7", intervals: [0, 4, 7, 11], suffix: "maj7" },
  minor7: { type: "m7", intervals: [0, 3, 7, 10], suffix: "m7" },
  diminished: { type: "diminished", intervals: [0, 3, 6], suffix: "dim" },
  augmented: { type: "augmented", intervals: [0, 4, 8], suffix: "aug" },
  sus4: { type: "sus4", intervals: [0, 5, 7], suffix: "sus4" },
  sus2: { type: "sus2", intervals: [0, 2, 7], suffix: "sus2" },
  major6: { type: "6", intervals: [0, 4, 7, 9], suffix: "6" },
  minor6: { type: "m6", intervals: [0, 3, 7, 9], suffix: "m6" },
  halfDiminished7: { type: "m7b5", intervals: [0, 3, 6, 10], suffix: "m7b5" },
  dim7: { type: "dim7", intervals: [0, 3, 6, 9], suffix: "dim7" },
} as const
