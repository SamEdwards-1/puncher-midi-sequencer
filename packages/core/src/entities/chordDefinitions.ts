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
  // Four-note extended voicings retain the root, third, seventh and named extension.
  add9: { type: "add9", intervals: [0, 4, 7, 14], suffix: "add9" },
  minorAdd9: { type: "m(add9)", intervals: [0, 3, 7, 14], suffix: "m(add9)" },
  dominant9: { type: "9", intervals: [0, 4, 10, 14], suffix: "9" },
  minor9: { type: "m9", intervals: [0, 3, 10, 14], suffix: "m9" },
  major9: { type: "maj9", intervals: [0, 4, 11, 14], suffix: "maj9" },
  dominant11: { type: "11", intervals: [0, 4, 10, 17], suffix: "11" },
  minor11: { type: "m11", intervals: [0, 3, 10, 17], suffix: "m11" },
  dominant13: { type: "13", intervals: [0, 4, 10, 21], suffix: "13" },
  minor13: { type: "m13", intervals: [0, 3, 10, 21], suffix: "m13" },
  flat9: { type: "7b9", intervals: [0, 4, 10, 13], suffix: "7b9" },
  sharp9: { type: "7#9", intervals: [0, 4, 10, 15], suffix: "7#9" },
} as const
