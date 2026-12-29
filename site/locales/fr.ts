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
    mainNavigation: "Navigation principale",
    skipToContent: "Aller au contenu",
    home: "Accueil de l’aide PUNCHER",
    fieldGuide: "Guide pratique",
    search: "Rechercher dans l’aide",
    support: "Aide",
    launchApp: "Ouvrir l’app",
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
  },
  guide: {
    onThisPage: "Sur cette page",
    pageContents: "Sommaire de la page",
    referenceTable: (section: string) => `Tableau de référence : ${section}`,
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
    title: ["Votre", "première", "séquence MIDI"],
    description:
      "Entrez un accord et écoutez-le sur le synthé intégré. Faites jouer la basse à une voix et l’arpège à une autre.",
    firstSequence: "Créer votre première séquence",
    startHere: "COMMENCEZ ICI",
    workspace: "L’ESPACE DE TRAVAIL",
    steps: "01—64 PAS",
    frameTitle: "PUNCHER / SÉQUENCEUR PAS À PAS MIDI",
    heroCaption:
      "PUNCHER avec une grille de 16 pas, les réglages du séquenceur, l’éditeur de pas et quatre pistes de voix au-dessus du piano roll, la voix 1 ouverte sur un point.",
    // after the big "04" and "01"
    independentVoices: "voix indépendantes",
    sharedSequence: "séquence partagée",
    startEyebrow: "PREMIERS PAS",
    startTitle: "Les bases de PUNCHER",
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
    deepEyebrow: "MOTIFS ET MODULATION",
    deepTitle: "Comment les voix jouent un accord",
    // two lines
    deepAside: [
      "Un pas contient jusqu’à quatre notes.",
      "Chaque voix en joue une à la fois.",
    ],
    voicesAlt:
      "La voix 1 déployée sur le piano roll, avec les points du motif, les réglages de voix et les options du point visibles",
    voicesEyebrow: "RYTHME / CHOIX DES NOTES",
    voicesTitle: "Une basse et un arpège",
    voicesText:
      "Faites répéter la note la plus grave par la première voix. Réglez la deuxième pour qu’elle joue les notes de l’accord de bas en haut.",
    voicesLink: "Comprendre les voix",
    modulationAlt:
      "Une enveloppe MIDI CC en paliers fait varier le Gate de la voix 1 sur seize valeurs",
    modulationEyebrow: "CONTRÔLE / MOUVEMENT",
    modulationTitle: "Varier la durée des notes",
    modulationText:
      "Ouvrez la roue dentée du Gate et dessinez une enveloppe. Plus la courbe monte, plus les notes durent.",
    modulationLink: "Travailler avec la modulation",
    references: "Références utiles",
    exportTitle: "Exporter la séquence",
    exportText: "Exporter en MIDI, WAV ou MP3",
    jumpsTitle: "Changer de parcours",
    jumpsText: "Répétitions, détours et hasard",
    shortcutsTitle: "Raccourcis clavier",
    shortcutsText: "Les raccourcis clavier",
    helpEyebrow: "QUAND QUELQUE CHOSE SONNE MAL",
    helpTitle: "Vous n’entendez rien ?",
    helpText: "Vérifiez les voix actives et les sorties MIDI.",
    troubleshooting: "Dépannage",
  },
}

export default fr
