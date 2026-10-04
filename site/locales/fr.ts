import type { SiteStrings } from "./en"

// French
const fr: SiteStrings = {
  meta: {
    title: "PUNCHER — Aide et documentation",
    // "%s" is the guide's title
    titleTemplate: "%s · Aide PUNCHER",
    description:
      "Apprenez à utiliser PUNCHER, le séquenceur pas à pas MIDI qui fonctionne dans le navigateur. Des guides sur les voix indépendantes, les sauts conditionnels, la modulation, l’enregistrement et l’export.",
  },
  header: {
    skipToContent: "Aller au contenu",
    home: "Accueil de l’aide PUNCHER",
    fieldGuide: "Guide pratique",
    search: "Rechercher dans l’aide",
    support: "Aide",
    launchApp: "Ouvrir l’app",
    github: "PUNCHER sur GitHub",
    darkMode: "Passer en mode sombre",
    lightMode: "Passer en mode clair",
    openMenu: "Ouvrir le menu de la documentation",
    language: "Langue",
    searchPlaceholder: "Rechercher pas, voix, MIDI…",
    closeSearch: "Fermer la recherche",
    // French counts 0 and 1 in the singular
    matchingGuides: (count: number) =>
      count < 2
        ? `${count} guide correspondant`
        : `${count} guides correspondants`,
    popularGuides: "Guides populaires",
    noMatches: (query: string) =>
      `Aucun guide ne correspond à « ${query} ». Essayez « MIDI », « vélocité » ou « export ».`,
    moveThroughResults: "parcourir les résultats",
    close: "fermer",
    menu: "Menu de la documentation",
    documentation: "Documentation",
    closeMenu: "Fermer le menu",
    findSomething: "Chercher quelque chose de précis…",
  },
  navigation: {
    overview: "Vue d’ensemble de l’aide",
    backToMusic: "Retour à la musique",
  },
  footer: {
    tagline: "Un séquenceur MIDI dans le navigateur.",
    shortcuts: "Raccourcis",
    reportIssue: "Signaler un problème",
  },
  guide: {
    onThisPage: "Sur cette page",
    pageContents: "Sommaire de la page",
    referenceTable: (section: string) => `Tableau de référence : ${section}`,
    somethingMissing: "Quelque chose manque ou n’est pas clair ?",
    suggestImprovement: "Proposer une amélioration",
    adjacentGuides: "Guides voisins",
    previous: "Précédent",
    next: "Suivant",
    supportAndDocs: "Aide et documentation",
    needAHand: "BESOIN D’UN COUP DE MAIN ?",
    signalPath: "Commencez par le trajet du signal.",
    troubleshooting: "Dépannage",
  },
  screenshot: {
    enlarge: (caption: string) => `Agrandir la capture d’écran : ${caption}`,
    close: "Fermer la capture d’écran",
  },
  home: {
    eyebrow: "PUNCHER / DOCUMENTATION",
    // the headline's three lines: "Quelques notes." / "Quatre façons" / "de jouer."
    title: ["Quelques notes.", "Quatre façons", "de jouer."],
    description:
      "Faites connaissance avec votre séquenceur. Construisez un motif, donnez à chaque voix son propre rythme, et voyez où le pas suivant vous emmène.",
    firstSequence: "Créer votre première séquence",
    startHere: "COMMENCEZ ICI",
    workspace: "L’ESPACE DE TRAVAIL",
    steps: "01—64 PAS",
    frameTitle: "PUNCHER / SÉQUENCEUR PAS À PAS MIDI",
    heroCaption:
      "PUNCHER avec une grille de 64 pas, les réglages du séquenceur, l’éditeur de pas et les motifs de quatre voix.",
    // after the big "04" and "01"
    independentVoices: "voix indépendantes",
    sharedSequence: "séquence partagée",
    startEyebrow: "DE LA PREMIÈRE NOTE AU PATCH FINI",
    startTitle: "Trouvez votre point de départ.",
    lookAround: "Faire le tour",
    cards: [
      {
        title: "Se connecter",
        text: "Écoutez le synthé intégré ou envoyez du MIDI vers votre DAW et vos instruments.",
        label: "Configurer le son",
      },
      {
        title: "Construire une séquence",
        text: "Placez des notes sur la grille. Réglez la cadence, choisissez un parcours et ajoutez un saut.",
        label: "Travailler avec les pas",
      },
      {
        title: "Façonner le jeu",
        text: "Dessinez la vélocité et les changements de contrôleur. Laissez chaque pas faire bouger le son.",
        label: "Découvrir les enveloppes",
      },
    ],
    deepEyebrow: "SOUS LA SURFACE",
    deepTitle: "Un autre genre de séquence.",
    // two lines
    deepAside: ["Les pas contiennent les notes.", "La suite dépend des voix."],
    voicesAlt:
      "Quatre rangées de motifs colorées, une par voix, aux rythmes indépendants",
    voicesEyebrow: "RYTHME / CHOIX DES NOTES",
    voicesTitle: "Un accord. Quatre points de vue.",
    voicesText:
      "Chaque voix lit le pas en cours à sa propre cadence. Faites d’un accord une ligne de basse, un arpège et une mélodie qui se rejoignent puis s’éloignent.",
    voicesLink: "Comprendre les voix",
    modulationAlt:
      "Une enveloppe de CC MIDI qui module la durée des notes de la voix 1",
    modulationEyebrow: "CONTRÔLE / MOUVEMENT",
    modulationTitle: "Automation complète des CC MIDI.",
    modulationText:
      "Dessinez et modifiez des enveloppes pour moduler les réglages du séquenceur. Ou créez des enveloppes de CC libres, à envoyer dans votre routage MIDI.",
    modulationLink: "Travailler avec la modulation",
    references: "Références utiles",
    exportTitle: "Emportez votre musique",
    exportText: "Exporter en MIDI, WAV ou MP3",
    jumpsTitle: "Changer de parcours",
    jumpsText: "Répétitions, détours et hasard",
    shortcutsTitle: "Gardez les mains en mouvement",
    shortcutsText: "Les raccourcis clavier",
    helpEyebrow: "QUAND QUELQUE CHOSE SONNE MAL",
    helpTitle: "On vous remet en selle.",
    helpText:
      "Vérifiez le trajet du signal, retrouvez un réglage manquant ou signalez un problème.",
    troubleshooting: "Dépannage",
    githubIssues: "Tickets GitHub",
  },
}

export default fr
