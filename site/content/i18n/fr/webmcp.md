---
title: Agents IA (WebMCP)
group: Agents
description: Laissez un agent IA dans le navigateur lire et modifier la séquence sous vos yeux avec WebMCP.
order: 15
---

## Qu’est-ce que WebMCP ? {#what-it-is}

[WebMCP](https://webmachinelearning.github.io/webmcp/) propose un standard web permettant à une page d’offrir des **outils** à un agent IA dans le navigateur. Chaque outil décrit son nom, son rôle et ses entrées. L’agent les découvre et les appelle comme avec le [Model Context Protocol](https://modelcontextprotocol.io/), mais ils s’exécutent dans la page.

L’agent travaille donc sur votre patch ouvert, dans votre session, sans compte, serveur ni téléversement. Ses changements apparaissent immédiatement dans PUNCHER.

C’est un brouillon du W3C Web Machine Learning Community Group. L’API évolue et aucun navigateur ne l’active encore pour tous les sites.

## Ce qu’un agent peut faire {#tools}

PUNCHER offre dix-neuf outils pour lire toute la séquence et changer presque tout ce que vous modifiez à la main.

| Outil | Rôle |
| --- | --- |
| `get_sequence` | Lit réglages, voix, motifs, pas non vides, modulations, transport et sélection |
| `set_steps` | Notes, transposition, silences, pas sautés, [sauts](/docs/jumps) et [enveloppes CC](/docs/envelopes), sur plusieurs pas |
| `set_voices` | Réglages, motif et options des points d’une voix |
| `list_rhythm_presets` | Liste les rythmes du panneau Préréglages avec groupe, cadence et points |
| `apply_rhythm_preset` | Applique un rythme nommé comme le panneau |
| `set_euclidean` | Répartit régulièrement les frappes et tourne le motif comme Frappes, Longueur, Rotation |
| `transform_pattern` | Inverser l’ordre, inverser, miroir, doubler, réduire, aléatoire, effacer, remplir |
| `list_chord_progressions` | Liste les progressions d’accords, avec groupe, gamme, accords et longueur |
| `import_chord_progression` | Comme **Barre d’outils de la séquence → Insérer une progression d'accords…** : écrit une progression dans les pas, en une annulation |
| `set_sequencer` | Tempo, taille, cadence, direction, boucle, gamme et autres réglages |
| `set_modulations` | Lie un réglage à un CC pour le [moduler](/docs/modulation) |
| `step_menu` | Copier, coller, insérer avant ou après, effacer, supprimer |
| `play`, `pause`, `stop` | Transport |
| `set_recording` | Enregistrement et pas cible |
| `set_actions` | [Hold, Sync, Flip, Transpose](/docs/actions) |
| `select_step` | Affiche, écoute ou met en attente un pas |
| `undo`, `redo` | Annuler et rétablir |
| `clear_sequence` | Vide les pas et réinitialise les voix |

Pas, voix et points sont numérotés depuis 1. Les notes utilisent les noms internationaux, C4 étant le Do central. Les outils reconnaissent préréglages et rythmes euclidiens comme le panneau.

## Ce qui reste entre vos mains {#limits}

L’agent ne peut ni enregistrer, ouvrir ou exporter des fichiers (ces dialogues exigent votre clic), ni changer les **Réglages** : entrées/sorties MIDI, thèmes et SoundFonts. Il peut armer l’enregistrement, mais vous seul jouez les notes entrantes.

Le navigateur exige aussi un clic ou une touche sur la page pour l’audio ; un appel d’agent ne compte pas. Si le synthé reste muet, cliquez dans PUNCHER. `play` et `get_sequence` signalent à l’agent quand rien ne sera audible.

## Annulation et sécurité {#undo}

- **Un appel, une annulation.** **Édition → Annuler** (Ctrl + Z) retire tout l’appel. Aucun changement, aucune entrée.
- **Tout ou rien.** Une partie impossible empêche tout changement et indique la correction à l’agent.
- **Visible immédiatement.** Le premier pas ou la première voix modifiée est sélectionné.
- **Le patch reste dans votre navigateur.** Les outils agissent sur le patch ouvert. L’agent ne voit que les retours, surtout `get_sequence`. Les statistiques PUNCHER ne notent que l’outil appelé. Noms de patch et de fichier pouvant venir d’un fichier ouvert, l’agent doit les traiter comme contenu non fiable.

## Activer WebMCP {#turn-on}

Sur [punchermidi.app](https://www.punchermidi.app/edit/), utilisez **Chrome 149 ou ultérieur**. PUNCHER participe à l’[essai d’origine](https://developer.chrome.com/docs/web-platform/origin-trials) de Chrome : rien à régler sur ce site. L’essai court jusqu’en mars 2027.

Sur votre ordinateur ou une autre adresse :
1. Ouvrez `chrome://flags/#enable-webmcp-testing`.
2. Activez **WebMCP for testing**, puis relancez Chrome.

La disponibilité évolue : [Microsoft Edge propose aussi un essai WebMCP](https://developer.microsoft.com/en-us/microsoft-edge/origin-trials/trials/0b76fe60-b266-458e-a285-04e375c0c31a). Ces instructions concernent Chrome. PUNCHER expose ses outils seulement si l’API WebMCP est activée dans la page ; le nom du navigateur ne garantit pas l’accès. Sans cette API, le séquenceur fonctionne normalement.

## Essayer {#try-it}

L’extension Chrome **Model Context Tool Inspector** permet de voir les outils :
1. Installez-la depuis le [Chrome Web Store](https://chromewebstore.google.com/detail/gbpdfapgefenggkahomfgkhfehlcenpd).
2. Ouvrez l’[éditeur](https://www.punchermidi.app/edit/), puis son icône pour afficher le panneau et les entrées des outils.
3. Lancez `get_sequence` avec `{}` pour lire le patch.
4. Lancez `set_sequencer` avec `{ "tempo": 96, "scale": "A minor" }`. Les réglages changent aussitôt ; **Édition → Annuler** restaure.

Demandez ensuite : *« Crée une boucle de quatre accords en la mineur, une basse sur la voix 1 et un arpège sur la voix 2, puis joue-la. »* Un bon agent lit d’abord, fait quelques appels, puis joue.

## Si aucun outil n’apparaît {#troubleshooting}

- Vérifiez Google Chrome 149 ou ultérieur.
- Rechargez avec **Ctrl + Maj + R**.
- Dans DevTools, **Application → Frames → top → Origin Trials** indique si Chrome accepte le jeton PUNCHER et pourquoi il le refuse.
- Hors punchermidi.app, activez le drapeau décrit dans [Activer](/docs/webmcp#turn-on).

## En savoir plus {#learn-more}

- [Spécification WebMCP](https://webmachinelearning.github.io/webmcp/), brouillon du groupe W3C
- [WebMCP sur GitHub](https://github.com/webmachinelearning/webmcp), explications, problèmes et propositions
- [Aperçu WebMCP](https://developer.chrome.com/blog/webmcp-epp), annonce Chrome, documentation et démonstrations
- [Essais d’origine](https://developer.chrome.com/docs/web-platform/origin-trials), tests de nouvelles fonctions
- [Model Context Tool Inspector](https://github.com/beaufortfrancois/model-context-tool-inspector), sources et instructions
