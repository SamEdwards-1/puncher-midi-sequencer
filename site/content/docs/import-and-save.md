---
title: Patches & MIDI import
group: Files & recording
description: Save your work, bring in a MIDI passage, or insert a chord progression.
order: 13
---

## Save an editable patch {#patch-files}

Choose **File → Save** to write a `.midiseq.json` file. Chrome and Edge can update the file you opened. Other browsers download a copy. **Save as** adds a word to the suggested filename, such as `Bitter Flare Prism.midiseq.json`, and keeps the original patch name.

The browser keeps a working copy every ten seconds. New, Open, and closing the tab warn about unsaved changes. Save a patch file for anything you want to keep outside this browser.

## Import MIDI into steps {#import-midi}

Choose **File → Import MIDI…**. Pick the tracks and controllers you want, then set the starting step and number of notes per step.

Drag the handles in the preview to select a passage, or set **Start bar** and **End bar** beside **Snap**. Drag the ruler vertically to zoom or sideways to scroll. The zoom buttons sit above the piano keys.

PUNCHER groups notes by start time and sorts simultaneous notes from low to high. It stores each pitch only once per step. Your voice patterns and pace settings determine how long the notes play.

![Three tracks selected for import. The preview shows where their notes fall across two bars.](/screenshots/import-midi.png)

## Choose which notes to keep {#filter-and-fit}

Choose channels, note range, transposition, minimum velocity, and CCs. The filter begins with your MIDI input settings, but changes here apply to this import. Choose a scale and Up, Down, Exclude, or Ignore for out-of-scale notes.

Gray notes are filtered out. Red notes will not fit in the grid. **Loop until the grid is full** repeats the chosen passage. You can also import the file's tempo.

## What an import replaces {#what-changes}

The filled steps replace their previous contents. The selected note count becomes **Notes per step**, and the chosen scale becomes the patch's scale. The sequencer pace stays as it was. CCs become stepped envelopes.

One undo restores the state before the import. Set default import options in **Settings → MIDI Import**.

## Insert a chord progression {#chord-progressions}

Select a step and click **Insert chord progression** on the sequence toolbar or right-click the step and choose **Insert chord progression…**. Each chord takes one step.

Choose a progression under **Presets**, or open **Custom** and add chords from the palette in the order you want. You can move or remove a chord without starting over. The chart below the chords shows how each note moves.

Click a chord to hear it or press **Play** to preview the progression. Stop the main sequence first. Inserting chords leaves the tempo, pace, and voices alone. If you hear only the lowest note in a new patch, enable another voice or change Voice 1’s [note rule](/docs/voices#note-rules) to **Up**. Try a [rhythm preset](/docs/voices#rhythm-presets) to change the timing.

- **Key** defaults to the patch’s tonic, or C if none is set. The preset determines the mode.
- **Notes a step** also sets the patch’s **Notes per step**. One note gives you the root. Two add the third. With three notes you get the fifth, or the seventh in a seventh chord. Four gives you the full seventh chord or doubles the bottom note of a triad an octave higher.
- For **Voicing**, choose **Smooth** to minimize movement between chords or **Root position** to keep the root in the bass.
- **Octave** sets the register of the key note. The bass stays near that register throughout the progression.

### Where the chords go

| Selection | First chord |
| --- | --- |
| Empty sequence | Step 1 |
| One empty step | The selected step |
| One occupied step | The following step, even at the end of the grid |
| Several steps | The first selected step. The progression replaces the selection. |

Empty steps fill in place. When later steps move, jumps to them move too. Replacing a long selection with fewer chords can shorten the sequence. New chord steps have no jumps or CC envelopes.

Check the step numbers in the preview before pressing **Insert**. If the result would exceed 64 steps, shorten the progression. **Cancel** leaves the patch alone. **Undo** reverses the entire insertion.

![Pop axis in C fills steps 2–5. The lines show how the four notes move from C to G, Am, and F.](/screenshots/chord-progression.png)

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

Read the Roman numerals against the major scale, even in minor keys. For example, ♭VI is eight semitones above the tonic in either mode.
