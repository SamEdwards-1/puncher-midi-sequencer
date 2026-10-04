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
    skipToContent: "Preskočiť na obsah",
    home: "Domovská stránka podpory PUNCHER",
    fieldGuide: "Príručka",
    search: "Hľadať v dokumentácii",
    support: "Podpora",
    launchApp: "Spustiť",
    github: "PUNCHER na GitHube",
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
    reportIssue: "Nahlásiť problém",
  },
  guide: {
    onThisPage: "Na tejto stránke",
    pageContents: "Obsah stránky",
    referenceTable: (section: string) => `Referenčná tabuľka: ${section}`,
    somethingMissing: "Niečo chýba alebo nie je jasné?",
    suggestImprovement: "Navrhnúť vylepšenie",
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
    title: ["Pár nôt.", "Štyri spôsoby,", "ako ich zahrať."],
    description:
      "Spoznajte svoj sekvencér. Vytvorte vzor, dajte každému hlasu vlastný rytmus a pozrite sa, kam vás zavedie ďalší krok.",
    firstSequence: "Vytvorte svoju prvú sekvenciu",
    startHere: "ZAČNITE TU",
    workspace: "PRACOVNÁ PLOCHA",
    steps: "01—64 KROKOV",
    frameTitle: "PUNCHER / KROKOVÝ MIDI SEKVENCÉR",
    heroCaption:
      "PUNCHER so 64-krokovou mriežkou, nastaveniami sekvencéra, editorom kroku a štyrmi vzormi hlasov.",
    independentVoices: "nezávislé hlasy",
    sharedSequence: "spoločná sekvencia",
    startEyebrow: "OD PRVEJ NOTY PO HOTOVÝ PATCH",
    startTitle: "Nájdite, kde začať.",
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
    deepEyebrow: "POD POVRCHOM",
    deepTitle: "Iný druh sekvencie.",
    deepAside: ["Kroky držia noty.", "Čo bude ďalej, je na hlasoch."],
    voicesAlt: "Štyri farebné riadky vzorov hlasov s nezávislými rytmami",
    voicesEyebrow: "RYTMUS / VÝBER NOTY",
    voicesTitle: "Jeden akord. Štyri pohľady.",
    voicesText:
      "Každý hlas číta aktuálny krok vlastnou rýchlosťou. Premeňte akord na basovú linku, arpeggio a melódiu, ktoré sa stretávajú a zase rozchádzajú.",
    voicesLink: "Ako fungujú hlasy",
    modulationAlt: "Obálka MIDI CC modulujúca dĺžku nôt hlasu 1",
    modulationEyebrow: "OVLÁDANIE / POHYB",
    modulationTitle: "Plná podpora automatizácie MIDI CC.",
    modulationText:
      "Kreslite a upravujte obálky, ktoré modulujú nastavenia sekvencéra. Alebo vytvorte ľubovoľné obálky CC, ktoré sa pošlú spolu s vaším MIDI smerovaním.",
    modulationLink: "Práca s moduláciou",
    references: "Užitočné odkazy",
    exportTitle: "Vezmite si to so sebou",
    exportText: "Export MIDI, WAV alebo MP3",
    jumpsTitle: "Zmeňte trasu",
    jumpsText: "Opakovania, odbočky a náhoda",
    shortcutsTitle: "Ruky stále v pohybe",
    shortcutsText: "Prehľad klávesových skratiek",
    helpEyebrow: "KEĎ NIEČO NEZNIE, AKO MÁ",
    helpTitle: "Pomôžeme vám znova hrať.",
    helpText:
      "Skontrolujte cestu signálu, nájdite chýbajúce nastavenie alebo nahláste problém.",
    troubleshooting: "Riešenie problémov",
    githubIssues: "Hlásenia na GitHube",
  },
}

export default sk
