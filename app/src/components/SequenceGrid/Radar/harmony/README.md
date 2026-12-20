# Harmony

The registered metrics analyze all stored notes, with grid order as the default
context. Shared controls own draft editing, strict bass and pitch-class locks,
audition, applying one undoable change, and canceling previews.

- Brightness averages distinct pitch classes on signed fifths positions relative
  to the major tonic. C major uses A♭ −6 through C♯ +5, centered on D. The circle
  boundary chooses −6 rather than +6 for the same pitch class; G♯ is therefore
  spelled A♭ in this diagram. Remote keys use corresponding accidentals.
- Gravity awards one point each for the dominant as the lowest stored note, any
  leading tone, and any fourth degree. It measures possible resolution, regardless
  of the next chord or a previewed jump. A zero is a score; an empty step is a gap.
- Chromaticism rounds the percentage of distinct pitch classes outside the actual
  stored scale intervals. Octave doubles never add weight. It supports custom and
  non-major scales. Brightness and Gravity require exactly the major intervals,
  regardless of the scale's name; other modes remain unavailable.

The inverse generator changes one stored note by at most an octave, yielding at
most 24 × note count proposals. It filters locks and MIDI/note bounds before the
shared ranking. It never edits the scale or removes borrowed tones automatically.
It preserves stored order. More distant targets can require several direct edits.

Regression examples: G2 D3 F3 B3 is 3/3 in C major, with no extra point for a
doubled B. Moving G above D removes the bass cue. Em7 is 1/3 even when Fmaj7
follows. F2 D3 G♯3 C4 is −2.75 fifths and 25% chromaticism; doubling C changes
neither. Formula tests transpose these examples across all twelve major keys.

The detail uses the current app's shared layout. Unlike the prototype's offset
radius, production uses signed limits directly. The fifths diagram lists all
twelve positions with contributing notes marked, and the keyboard has text
equivalents. Future measures can be appended to registration without showing
placeholder controls. Expansion to other modes awaits a validated model and
musician review.
