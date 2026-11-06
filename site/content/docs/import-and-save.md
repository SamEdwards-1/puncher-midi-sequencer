---
title: Patches & MIDI import
group: Files & recording
description: Keep an editable patch or use an existing MIDI file as material for a sequence.
order: 13
---

## Save an editable patch {#patch-files}

**File → Save** writes a `.midiseq.json` file. In Chrome and Edge, saving can write back to the file you opened; other browsers download a copy. **Save as** creates a separate file.

The browser keeps a working copy every ten seconds. New, Open, and closing the tab warn about unsaved changes. Save a patch file for anything you want to keep outside this browser.

## Import MIDI into steps {#import-midi}

Choose **File → Import MIDI…**. Select the tracks and CCs, then set the starting step and notes per step. Drag the preview ruler to zoom or scroll, or use the zoom buttons over the keys; use the range handles, or the **Start bar** and **End bar** steppers beside **Snap**, to select the passage to import.

Notes enter steps in start-time order. Chords are ordered from low to high, and a key is stored only once per step. Note lengths do not determine how the resulting sequence plays: the sequencer and voices do that.

![The preview shows which notes enter each step and which extend beyond the grid.](/screenshots/import-midi.png)

## Filter and fit the material {#filter-and-fit}

Choose channels, note range, transposition, minimum velocity, and CCs. The filter begins with your MIDI input settings, but changes here apply to this import. Choose a scale and Up, Down, Exclude, or Ignore for out-of-scale notes.

Gray notes are filtered out. Red notes will not fit in the grid. **Loop until the grid is full** repeats the chosen passage. You can also import the file's tempo.

## What an import replaces {#what-changes}

The filled steps replace their previous contents. The selected note count becomes **Notes per step**, and the chosen scale becomes the patch's scale. The sequencer pace stays as it was. CCs become stepped envelopes.

One undo restores the state before the import. Set default import options in **Settings → MIDI Import**.

## Insert a chord progression {#chord-progressions}

Choose **File → Insert chord progression…** to give a sequence a harmonic start in one move. Pick a progression, a **Key** and how it should land, listen if you like, and press **Insert**. It is one undo; **Cancel** changes nothing.

Notes go on steps, not on a voice: each chord fills one step, and the voices choose from its notes by their [rule](/docs/voices#note-rules). Reach for the rules and [rhythm presets](/docs/voices#rhythm-presets) next, to turn the chords into arpeggios or a bass line.

- **Key** starts at the patch's tonic, or C. Whether the chords are major or minor comes from the progression.
- **From step** starts after the last step holding notes. It can't go past the end of the sequence, or so far that the progression stops fitting.
- **Notes a step** gives each chord that many different notes, and becomes the patch's **Notes per step**: 1 is the root, 2 adds the third, 3 adds the fifth (a seventh chord takes its seventh instead), and 4 adds the seventh, or a triad's lowest note an octave up.
- **Voicing**: **Smooth** takes each chord in the inversion that moves least from the one before. **Root position** keeps the root lowest, so chords jump but voice 1 plays a bass line.
- **Octave** sets the key note's octave. Lowest notes stay near the key note, so a long progression doesn't climb.
- **Each chord lasts** sets the sequencer's pace, because at an 8th chords flash by. Pace belongs to the whole sequence, so with notes already there it starts at the current pace, and otherwise at 1 Bar.
- **Turn on voices for the whole chord** enables voices 1 up to the note count with the Nth rule, so each plays its own note. It starts ticked only for an empty sequence.

Written steps lose their notes and play, even if they were rests or skips, but keep their jumps and CC envelopes. Other steps are untouched. The sequence grows to fit and never shrinks, and a Custom loop ending before the last chord moves out to it. A progression's [scale](/docs/scales#scale-fit) may change too; the dialog says so first.

Click a chord in the strip to hear it, or press **Play** to go through them all, as they would sound. Both are off while the sequence plays.

Right-click a step and choose **Insert chord progression…** to put one in straight after it, or after the last of several selected steps. Later steps move along to make room, with the jumps that lead to them, so no notes are replaced, and it works after the grid's last step too. The dialog then shows where it goes in place of **From step**, and says how many steps it adds. If the patch has too few steps left, it says so and **Insert** is off until you choose a shorter progression. From the **File** menu nothing moves: it fills the steps from **From step**, replacing notes already there, and adds only what it needs.

![The chord progression dialog at Pop axis in C, with the chord strip and what the insert will do.](/screenshots/chord-progression.png)

## The chord progressions {#progression-list}

| Progression | Group | Chords | Scale | In C |
| --- | --- | --- | --- | --- |
| Pop axis | Pop & rock | I V vi IV | major | C G Am F |
| Axis from vi | Pop & rock | vi IV I V | major | Am F C G |
| Fifties | Pop & rock | I vi IV V | major | C Am F G |
| Three-chord rock | Pop & rock | I IV V IV | major | C F G F |
| Country | Pop & rock | I IV I V | major | C F C G |
| Royal road | Pop & rock | IVmaj7 V7 iii7 vi7 | major | Fmaj7 G7 Em7 Am7 |
| Stepwise climb | Pop & rock | I ii iii IV | major | C Dm Em F |
| Falling eight | Pop & rock | I V vi iii IV I IV V | major | C G Am Em F C F G |
| Rock cadence | Pop & rock | I ♭VI ♭VII I | none | C Ab Bb C |
| Mixolydian rock | Pop & rock | I ♭VII IV I | mixolydian | C Bb F C |
| Minor axis | Minor | i ♭VI ♭III ♭VII | minor | Cm Ab Eb Bb |
| Aeolian climb | Minor | i ♭VII ♭VI ♭VII | minor | Cm Bb Ab Bb |
| Andalusian cadence | Minor | i ♭VII ♭VI V | none | Cm Bb Ab G |
| Natural minor | Minor | i iv v i | minor | Cm Fm Gm Cm |
| Harmonic minor cadence | Minor | i iv V i | harmonic minor | Cm Fm G Cm |
| Minor lift | Minor | i ♭VI ♭VII i | minor | Cm Ab Bb Cm |
| Minor wander | Minor | i ♭III ♭VII iv | minor | Cm Eb Bb Fm |
| Minor drift | Minor | i v ♭VI ♭III | minor | Cm Gm Ab Eb |
| Falling fifths in minor | Minor | i iv ♭VII ♭III ♭VI ii° V i | none | Cm Fm Bb Eb Ab Ddim G Cm |
| Two-five-one | Jazz & soul | ii7 V7 Imaj7 Imaj7 | major | Dm7 G7 Cmaj7 Cmaj7 |
| Minor two-five-one | Jazz & soul | iiø7 V7 i7 i7 | none | Dm7b5 G7 Cm7 Cm7 |
| Turnaround | Jazz & soul | Imaj7 vi7 ii7 V7 | major | Cmaj7 Am7 Dm7 G7 |
| Long turnaround | Jazz & soul | iii7 vi7 ii7 V7 | major | Em7 Am7 Dm7 G7 |
| Circle of fifths | Jazz & soul | Imaj7 IVmaj7 viiø7 iii7 vi7 ii7 V7 Imaj7 | major | Cmaj7 Fmaj7 Bm7b5 Em7 Am7 Dm7 G7 Cmaj7 |
| Tritone substitute | Jazz & soul | ii7 ♭II7 Imaj7 Imaj7 | none | Dm7 Db7 Cmaj7 Cmaj7 |
| Soul descent | Jazz & soul | IVmaj7 iii7 ii7 Imaj7 | major | Fmaj7 Em7 Dm7 Cmaj7 |
| 12-bar blues | Blues | I7 I7 I7 I7 IV7 IV7 I7 I7 V7 IV7 I7 V7 | none | C7 C7 C7 C7 F7 F7 C7 C7 G7 F7 C7 G7 |
| Quick-change blues | Blues | I7 IV7 I7 I7 IV7 IV7 I7 I7 V7 IV7 I7 V7 | none | C7 F7 C7 C7 F7 F7 C7 C7 G7 F7 C7 G7 |
| 8-bar blues | Blues | I7 V7 IV7 IV7 I7 V7 I7 V7 | none | C7 G7 F7 F7 C7 G7 C7 G7 |
| Minor blues | Blues | i7 i7 i7 i7 iv7 iv7 i7 i7 ♭VI7 V7 i7 V7 | none | Cm7 Cm7 Cm7 Cm7 Fm7 Fm7 Cm7 Cm7 Ab7 G7 Cm7 G7 |
| Dorian vamp | Modal vamps | i7 IV7 | dorian | Cm7 F7 |
| Phrygian vamp | Modal vamps | i ♭II | phrygian | Cm Db |
| Lydian vamp | Modal vamps | I II | lydian | C D |
| Mixolydian vamp | Modal vamps | I ♭VII | mixolydian | C Bb |
| Minor vamp | Modal vamps | i ♭VI | minor | Cm Ab |
| Suspended vamp | Modal vamps | Isus4 I | major | Csus4 C |

The chords are written as Roman numerals counted from the major scale, whatever the progression's mode, so ♭VI is 8 semitones above the key note in major and minor alike.
