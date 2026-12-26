// The support site's own words, around the guides: the header, navigation,
// home page and page furniture. Each other language has a file like this
// one, with the same shape. A function makes a sentence from a value, so
// each language can put the value where its own word order wants it.
const en = {
  meta: {
    title: "PUNCHER — Support & documentation",
    // "%s" is the guide's title
    titleTemplate: "%s · PUNCHER Support",
    description:
      "Learn how to play PUNCHER in your browser, connect a MIDI keyboard, and export a sequence to your DAW.",
  },
  header: {
    mainNavigation: "Main",
    skipToContent: "Skip to content",
    home: "PUNCHER support home",
    fieldGuide: "User guide",
    search: "Search documentation",
    support: "Support",
    launchApp: "Launch app",
    darkMode: "Switch to dark mode",
    lightMode: "Switch to light mode",
    openMenu: "Open documentation menu",
    language: "Language",
    searchPlaceholder: "Search steps, voices, MIDI…",
    closeSearch: "Close search",
    matchingGuides: (count: number) =>
      count === 1 ? "1 matching guide" : `${count} matching guides`,
    popularGuides: "Popular guides",
    noMatches: (query: string) =>
      `No guides match “${query}”. Try “MIDI”, “velocity”, or “export”.`,
    moveThroughResults: "move through results",
    close: "close",
    menu: "Documentation menu",
    documentation: "Documentation",
    closeMenu: "Close menu",
    findSomething: "Search the guides…",
  },
  navigation: {
    overview: "Support overview",
    backToMusic: "Open the sequencer",
  },
  footer: {
    tagline: "A browser MIDI sequencer.",
    shortcuts: "Shortcuts",
  },
  guide: {
    onThisPage: "On this page",
    pageContents: "Page contents",
    referenceTable: (section: string) => `${section} reference table`,
    adjacentGuides: "Adjacent guides",
    previous: "Previous",
    next: "Next",
    supportAndDocs: "Support & documentation",
    needAHand: "NO SOUND?",
    signalPath: "Check your MIDI outputs.",
    troubleshooting: "Troubleshooting",
  },
  screenshot: {
    enlarge: (caption: string) => `Enlarge screenshot: ${caption}`,
    close: "Close screenshot",
  },
  home: {
    eyebrow: "PUNCHER / DOCUMENTATION",
    title: ["Write your", "first MIDI", "sequence"],
    description:
      "Enter a chord in PUNCHER and hear it on the built-in synth. Try a steady bass note under a fast arpeggio, all on the same step.",
    firstSequence: "Open PUNCHER",
    startHere: "IN YOUR BROWSER",
    workspace: "THE WORKSPACE",
    steps: "1–64 STEPS",
    frameTitle: "PUNCHER / MIDI STEP SEQUENCER",
    heroCaption:
      "Step 8 selected in a 16-step sequence. Voice 1’s pattern sits above the piano roll.",
    // after the big "04" and "01"
    independentVoices: "independent voices",
    sharedSequence: "shared sequence",
    startEyebrow: "GETTING STARTED",
    startTitle: "Your first few steps",
    lookAround: "Tour the editor",
    cards: [
      {
        title: "Set up MIDI",
        text: "Choose a sound or send the sequence to an instrument in your DAW.",
        label: "Connect MIDI",
      },
      {
        title: "Enter a chord",
        text: "Add notes to a step and decide how long each chord lasts.",
        label: "Work with steps",
      },
      {
        title: "Edit note velocity",
        text: "Drag a note to change its velocity or draw a curve across several notes.",
        label: "Edit envelopes",
      },
    ],
    deepEyebrow: "PATTERNS AND MODULATION",
    deepTitle: "How voices play a chord",
    // two lines
    deepAside: [
      "Each step holds up to four notes.",
      "Each voice picks one at a time.",
    ],
    voicesAlt:
      "Voice 1 expanded across the piano roll, with pattern dots, voice settings, and dot options visible",
    voicesEyebrow: "VOICE SETTINGS",
    voicesTitle: "Play two parts at once",
    voicesText:
      "Set one voice to Lowest for a bass line. Set another to Up and it’ll cycle through the chord from the bottom up.",
    voicesLink: "Choose a note rule",
    modulationAlt:
      "A stepped MIDI CC envelope varying Voice 1's gate across sixteen values",
    modulationEyebrow: "MIDI CC",
    modulationTitle: "Vary the length of each note",
    modulationText:
      "Open the gear beside Gate and draw an envelope. Higher values let notes ring longer. Lower values cut them short.",
    modulationLink: "Set up modulation",
    references: "Useful references",
    exportTitle: "Export a sequence",
    exportText: "Export MIDI, WAV, or MP3",
    jumpsTitle: "Conditional jumps",
    jumpsText: "Repeat or skip steps",
    shortcutsTitle: "Keyboard shortcuts",
    shortcutsText: "Editing and playback",
    helpEyebrow: "TROUBLESHOOTING",
    helpTitle: "Can’t hear your sequence?",
    helpText:
      "Check which voices are playing and where PUNCHER sends their notes.",
    troubleshooting: "Troubleshooting",
  },
}

export default en

/** The site's words in one language: the English's shape, in full. */
export type SiteStrings = typeof en
