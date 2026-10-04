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
      "Learn PUNCHER, the browser MIDI step sequencer. Guides to independent voices, conditional jumps, modulation, recording, and export.",
  },
  header: {
    skipToContent: "Skip to content",
    home: "PUNCHER support home",
    fieldGuide: "Field guide",
    search: "Search documentation",
    support: "Support",
    launchApp: "Launch app",
    github: "PUNCHER on GitHub",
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
    findSomething: "Find something specific…",
  },
  navigation: {
    overview: "Support overview",
    backToMusic: "Back to making music",
  },
  footer: {
    tagline: "A browser MIDI sequencer.",
    shortcuts: "Shortcuts",
    reportIssue: "Report an issue",
  },
  guide: {
    onThisPage: "On this page",
    pageContents: "Page contents",
    referenceTable: (section: string) => `${section} reference table`,
    somethingMissing: "Something missing or unclear?",
    suggestImprovement: "Suggest an improvement",
    adjacentGuides: "Adjacent guides",
    previous: "Previous",
    next: "Next",
    supportAndDocs: "Support & documentation",
    needAHand: "NEED A HAND?",
    signalPath: "Start with the signal path.",
    troubleshooting: "Troubleshooting",
  },
  screenshot: {
    enlarge: (caption: string) => `Enlarge screenshot: ${caption}`,
    close: "Close screenshot",
  },
  home: {
    eyebrow: "PUNCHER / DOCUMENTATION",
    // the headline's three lines: "A few notes." / "Four ways" / "to play."
    title: ["A few notes.", "Four ways", "to play."],
    description:
      "Get to know your sequencer. Build a pattern, give each voice its own rhythm, and see where the next step takes you.",
    firstSequence: "Make your first sequence",
    startHere: "START HERE",
    workspace: "THE WORKSPACE",
    steps: "01—64 STEPS",
    frameTitle: "PUNCHER / MIDI STEP SEQUENCER",
    heroCaption:
      "PUNCHER with a 64-step grid, sequencer settings, the step editor, and four voice patterns.",
    // after the big "04" and "01"
    independentVoices: "independent voices",
    sharedSequence: "shared sequence",
    startEyebrow: "FROM FIRST NOTE TO FINISHED PATCH",
    startTitle: "Find your starting point.",
    lookAround: "Take a look around",
    cards: [
      {
        title: "Get connected",
        text: "Hear the built-in synth or send MIDI to your DAW and hardware.",
        label: "Set up your sound",
      },
      {
        title: "Build a sequence",
        text: "Put notes on the grid. Set the pace, choose a route, and add a jump.",
        label: "Work with steps",
      },
      {
        title: "Shape the performance",
        text: "Draw velocity and controller changes. Let each step move the sound.",
        label: "Explore envelopes",
      },
    ],
    deepEyebrow: "UNDER THE SURFACE",
    deepTitle: "A different kind of sequence.",
    // two lines
    deepAside: [
      "The steps hold the notes.",
      "What happens next is up to the voices.",
    ],
    voicesAlt: "Four colored voice pattern rows with independent rhythms",
    voicesEyebrow: "RHYTHM / NOTE CHOICE",
    voicesTitle: "One chord. Four perspectives.",
    voicesText:
      "Each voice reads the current step at its own pace. Turn a chord into a bass line, an arpeggio, and a melody that meet and drift apart.",
    voicesLink: "Understand voices",
    modulationAlt: "A MIDI CC envelope modulating Voice 1's note length",
    modulationEyebrow: "CONTROL / MOVEMENT",
    modulationTitle: "Supports full MIDI CC automation.",
    modulationText:
      "Draw and edit envelopes to modulate the sequencer's settings. Or you can create arbitrary CC envelopes to send along in your MIDI routing.",
    modulationLink: "Work with modulation",
    references: "Useful references",
    exportTitle: "Take it with you",
    exportText: "Export MIDI, WAV, or MP3",
    jumpsTitle: "Change the route",
    jumpsText: "Repeats, detours, and chance",
    shortcutsTitle: "Keep your hands moving",
    shortcutsText: "The keyboard reference",
    helpEyebrow: "WHEN SOMETHING DOESN'T SOUND RIGHT",
    helpTitle: "Let's get you playing.",
    helpText:
      "Check the signal path, find a missing setting, or report a problem.",
    troubleshooting: "Troubleshooting",
    githubIssues: "GitHub issues",
  },
}

export default en

/** The site's words in one language: the English's shape, in full. */
export type SiteStrings = typeof en
