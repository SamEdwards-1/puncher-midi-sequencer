import type { SiteStrings } from "./en"

// Slovak
const sk: SiteStrings = {
  meta: {
    title: "PUNCHER — Podpora a dokumentácia",
    titleTemplate: "%s · Podpora PUNCHER",
    description:
      "Spoznajte PUNCHER, krokový MIDI sekvencér v prehliadači. Návody k nezávislým hlasom, podmieneným skokom, modulácii, nahrávaniu a exportu.",
  },
  header: {
    mainNavigation: "Hlavná navigácia",
    skipToContent: "Preskočiť na obsah",
    home: "Domovská stránka podpory PUNCHER",
    fieldGuide: "Príručka",
    search: "Hľadať v dokumentácii",
    support: "Podpora",
    launchApp: "Spustiť",
    darkMode: "Prepnúť na tmavý režim",
    lightMode: "Prepnúť na svetlý režim",
    openMenu: "Otvoriť ponuku dokumentácie",
    language: "Jazyk",
    searchPlaceholder: "Hľadať kroky, hlasy, MIDI…",
    closeSearch: "Zavrieť vyhľadávanie",
    // Slovak counts: 1 návod, 2–4 návody, 0 and 5+ návodov
    matchingGuides: (count: number) =>
      count === 1
        ? "1 zodpovedajúci návod"
        : count >= 2 && count <= 4
          ? `${count} zodpovedajúce návody`
          : `${count} zodpovedajúcich návodov`,
    popularGuides: "Obľúbené návody",
    noMatches: (query: string) =>
      `Hľadaniu „${query}“ nezodpovedá žiadny návod. Skúste „MIDI“, „velocity“ alebo „export“.`,
    moveThroughResults: "pohyb vo výsledkoch",
    close: "zavrieť",
    menu: "Ponuka dokumentácie",
    documentation: "Dokumentácia",
    closeMenu: "Zavrieť ponuku",
    findSomething: "Nájdite niečo konkrétne…",
  },
  navigation: {
    overview: "Prehľad podpory",
    backToMusic: "Späť k tvorbe hudby",
  },
  footer: {
    tagline: "MIDI sekvencér v prehliadači.",
    shortcuts: "Skratky",
  },
  guide: {
    onThisPage: "Na tejto stránke",
    pageContents: "Obsah stránky",
    referenceTable: (section: string) => `Referenčná tabuľka: ${section}`,
    adjacentGuides: "Susedné návody",
    previous: "Predchádzajúci",
    next: "Ďalší",
    supportAndDocs: "Podpora a dokumentácia",
    needAHand: "POTREBUJETE POMOC?",
    signalPath: "Začnite cestou signálu.",
    troubleshooting: "Riešenie problémov",
  },
  screenshot: {
    enlarge: (caption: string) => `Zväčšiť snímku obrazovky: ${caption}`,
    close: "Zavrieť snímku obrazovky",
  },
  home: {
    eyebrow: "PUNCHER / DOKUMENTÁCIA",
    title: ["Vaša prvá", "MIDI", "sekvencia"],
    description:
      "Zadajte akord a vypočujte si ho na vstavanom syntetizátore. Jeden hlas môže hrať basovú linku a druhý rozklad toho istého akordu.",
    firstSequence: "Vytvorte svoju prvú sekvenciu",
    startHere: "ZAČNITE TU",
    workspace: "PRACOVNÁ PLOCHA",
    steps: "01—64 KROKOV",
    frameTitle: "PUNCHER / KROKOVÝ MIDI SEKVENCÉR",
    heroCaption:
      "PUNCHER so 16 krokmi, nastaveniami sekvencera, editorom kroku a štyrmi dráhami hlasov nad piano rollom; hlas 1 je otvorený na bode.",
    independentVoices: "nezávislé hlasy",
    sharedSequence: "spoločná sekvencia",
    startEyebrow: "PRVÉ KROKY",
    startTitle: "Základy práce s PUNCHEROM",
    lookAround: "Poobzerajte sa",
    cards: [
      {
        title: "Pripojte sa",
        text: "Počúvajte vstavaný syntetizátor alebo posielajte MIDI do DAW a hardvéru.",
        label: "Nastavte si zvuk",
      },
      {
        title: "Vytvorte sekvenciu",
        text: "Umiestnite noty do mriežky. Nastavte rýchlosť, zvoľte trasu a pridajte skok.",
        label: "Práca s krokmi",
      },
      {
        title: "Tvarujte prednes",
        text: "Kreslite velocity a zmeny kontrolérov. Nechajte každý krok pohnúť zvukom.",
        label: "Preskúmajte obálky",
      },
    ],
    deepEyebrow: "VZORY A MODULÁCIA",
    deepTitle: "Ako hlasy hrajú akord",
    deepAside: [
      "Do kroku sa zmestia štyri tóny.",
      "Každý hlas hrá naraz jeden z nich.",
    ],
    voicesAlt:
      "Hlas 1 rozbalený cez piano roll s viditeľnými bodmi vzoru, nastaveniami hlasu a voľbami bodu",
    voicesEyebrow: "RYTMUS / VÝBER NOTY",
    voicesTitle: "Basová linka a rozklad akordu",
    voicesText:
      "Nechajte prvý hlas opakovať najnižší tón. Druhý hlas môže hrať tóny akordu postupne zdola nahor.",
    voicesLink: "Ako fungujú hlasy",
    modulationAlt:
      "Stupňovitá obálka MIDI CC mení Gate hlasu 1 cez šestnásť hodnôt",
    modulationEyebrow: "OVLÁDANIE / POHYB",
    modulationTitle: "Zmena dĺžky tónov",
    modulationText:
      "Otvorte ozubené koliesko pri Gate a nakreslite obálku. Čím vyššie vedie čiara, tým dlhšie tóny znejú.",
    modulationLink: "Práca s moduláciou",
    references: "Užitočné odkazy",
    exportTitle: "Export sekvencie",
    exportText: "Export MIDI, WAV alebo MP3",
    jumpsTitle: "Zmeňte trasu",
    jumpsText: "Opakovania, odbočky a náhoda",
    shortcutsTitle: "Klávesové skratky",
    shortcutsText: "Prehľad klávesových skratiek",
    helpEyebrow: "KEĎ NIEČO NEZNIE, AKO MÁ",
    helpTitle: "Nepočujete nič?",
    helpText: "Skontrolujte zapnuté hlasy a výstupy MIDI.",
    troubleshooting: "Riešenie problémov",
  },
}

export default sk
