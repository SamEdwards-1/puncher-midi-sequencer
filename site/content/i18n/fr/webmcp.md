---
title: Agents IA (WebMCP)
group: Agents
description: Laissez un agent IA du navigateur lire et modifier la séquence sous vos yeux, grâce à WebMCP.
order: 15
---

## Ce qu’est WebMCP {#what-it-is}

[WebMCP](https://webmachinelearning.github.io/webmcp/) est une proposition de standard du Web qui permet à une page d’offrir des **outils** à un agent IA qui tourne dans le navigateur. Chaque outil a un nom, une description et une description de l’entrée qu’il attend. Un agent découvre les outils de la page et les appelle, un peu comme il appellerait des outils par le [Model Context Protocol](https://modelcontextprotocol.io/), sauf que ces outils s’exécutent dans la page elle-même.

L’agent travaille donc sur ce que vous voyez : votre patch ouvert, dans votre propre session, sans compte, sans serveur et sans envoi de fichier. Tout ce qu’il change apparaît dans PUNCHER au moment même.

WebMCP est un brouillon du W3C Web Machine Learning Community Group. L’API évolue encore, et aucun navigateur ne l’active encore pour tous les sites.

## Ce que peut faire un agent {#tools}

PUNCHER offre dix-neuf outils. Avec eux, un agent peut lire toute la séquence et modifier presque tout ce que vous pouvez modifier à la main.

| Outil | Fonction |
| --- | --- |
| `get_sequence` | Lit tout : les réglages, les voix et leurs motifs, chaque pas qui contient quelque chose, les modulations, le transport et la sélection |
| `set_steps` | Notes, transposition, silences et pas ignorés, [sauts](/docs/jumps) et [enveloppes de CC](/docs/envelopes), sur autant de pas que l’on veut |
| `set_voices` | Les réglages d’une voix, son motif et les options de ses pastilles |
| `list_rhythm_presets` | Liste les rythmes nommés du panneau **Préréglages** de la voix, chacun avec son groupe, sa cadence et ses pastilles |
| `apply_rhythm_preset` | Place un rythme nommé sur une voix, comme le fait le choisir dans le panneau **Préréglages** |
| `set_euclidean` | Répartit un nombre de frappes aussi régulièrement que possible sur un motif, puis le décale, comme le font **Frappes**, **Longueur** et **Rotation** du panneau |
| `transform_pattern` | Ce que fait la barre **Modifier** du panneau : rétrograde, inverser, miroir, doubler, moitié, aléatoire, effacer ou remplir |
| `set_sequencer` | Le tempo, la taille, la cadence, la direction, la boucle, la gamme et les autres réglages du séquenceur |
| `set_modulations` | Lie un réglage à un CC, comme le fait son engrenage, pour que les enveloppes des pas le [modulent](/docs/modulation) |
| `step_menu` | Ce qu’offre un clic droit sur un pas : copier, coller, insérer avant ou après, effacer, supprimer |
| `play`, `pause`, `stop` | Le transport |
| `set_recording` | Le bouton **Enreg.**, et le pas dans lequel va l’enregistrement |
| `set_actions` | [Maintenir, Sync, Retourner et Transposer](/docs/actions) |
| `select_step` | Ce que fait un clic sur un pas : l’afficher, le faire sonner ou le jouer ensuite |
| `undo`, `redo` | **Édition → Annuler** et **Rétablir** |
| `clear_sequence` | Vide les pas et réinitialise les voix |

Les pas, les voix et les pastilles sont numérotés à partir de 1, comme PUNCHER les montre. Les notes sont nommées, avec C4 pour le do du milieu. Quand les pastilles d’une voix forment un préréglage ou un rythme euclidien, les outils l’indiquent à côté, comme le fait le panneau **Préréglages**.

## Ce qui reste à vous {#limits}

Un agent ne peut pas enregistrer, ouvrir ni exporter de fichiers, car cela demande votre clic dans une boîte de dialogue de fichier. Il ne peut pas modifier les **Réglages** : sorties et entrées MIDI, thèmes et SoundFonts. Il peut lancer un enregistrement, mais vous seul pouvez jouer dedans.

Les navigateurs ne démarrent par ailleurs l’audio qu’après un clic ou une touche pressée sur la page, et l’appel d’un agent ne compte pas. Si le synthé intégré reste muet, cliquez une fois n’importe où dans PUNCHER. `play` et `get_sequence` signalent à l’agent quand rien ne s’entendrait.

## Annulation et sécurité {#undo}

- **Chaque requête est une étape d’annulation.** Quelle que soit l’ampleur d’un seul appel, **Édition → Annuler** (Ctrl + Z) l’annule d’un coup. Un appel qui ne change rien ne laisse aucune entrée.
- **Tout ou rien.** Si une partie d’une requête ne peut pas être exécutée, rien ne change, et l’agent apprend ce qu’il doit corriger.
- **Vous le voyez arriver.** Le premier pas ou la première voix qu’un agent modifie est sélectionné, pour que le changement soit sous vos yeux.
- **Le patch reste dans votre navigateur.** Les outils agissent sur le patch ouvert dans la page. L’agent ne voit que ce que ses appels renvoient, surtout par `get_sequence`, et les statistiques d’usage de PUNCHER n’enregistrent que l’outil appelé. Les noms de patch et de fichier peuvent venir de n’importe quel fichier que vous avez ouvert : l’agent est donc invité à les traiter comme un contenu non fiable.

## L’activer {#turn-on}

Sur [punchermidi.app](https://www.punchermidi.app/edit/), utilisez **Chrome 149 ou plus récent**. PUNCHER participe à l’[essai d’origine](https://developer.chrome.com/docs/web-platform/origin-trials) de WebMCP de Chrome, qui active l’API pour ce site sans rien à régler de votre côté. L’essai dure jusqu’en mars 2027.

Faire tourner PUNCHER sur votre propre ordinateur, ou à une autre adresse, demande plutôt l’indicateur de test de Chrome :

1. Ouvrez `chrome://flags/#enable-webmcp-testing`.
2. Réglez **WebMCP for testing** sur **Enabled**, puis relancez Chrome.

Les autres navigateurs, et les autres applications basées sur Chromium, n’offrent pas encore WebMCP. Dans ceux-là, PUNCHER n’offre aucun outil, et rien d’autre ne change.

## L’essayer {#try-it}

Le moyen le plus rapide de voir les outils est l’extension **Model Context Tool Inspector** de Chrome :

1. Installez-la depuis le [Chrome Web Store](https://chromewebstore.google.com/detail/gbpdfapgefenggkahomfgkhfehlcenpd).
2. Ouvrez l’[éditeur](https://www.punchermidi.app/edit/), puis cliquez sur l’icône de l’extension pour ouvrir son panneau latéral. Il liste les outils de PUNCHER avec l’entrée de chacun.
3. Choisissez `get_sequence`, saisissez `{}` et lancez-le. Le patch actuel revient.
4. Choisissez `set_sequencer` et lancez `{ "tempo": 96, "scale": "A minor" }`. Les réglages du séquenceur au-dessus de la grille suivent aussitôt, et **Édition → Annuler** remet tout en place.

Demandez ensuite à un agent quelque chose de musical, comme *« Fais une boucle de quatre accords en la mineur, avec une basse sur la voix 1 et un arpège sur la voix 2, puis joue-la. »* Un bon agent commence par lire la séquence, puis fait quelques appels et joue le résultat.

## Si aucun outil n’apparaît {#troubleshooting}

- Vérifiez que vous êtes dans Google Chrome 149 ou plus récent, et non dans un autre navigateur.
- Rechargez l’éditeur avec **Ctrl + Shift + R**.
- Dans les DevTools, ouvrez **Application → Frames → top**. Sous **Origin Trials**, Chrome indique s’il a accepté le jeton de PUNCHER pour WebMCP, et pourquoi il ne l’a pas fait le cas échéant.
- Hors de punchermidi.app, y compris sur votre propre ordinateur, activez l’indicateur décrit dans [L’activer](/docs/webmcp#turn-on).

## En savoir plus {#learn-more}

- [Spécification WebMCP](https://webmachinelearning.github.io/webmcp/), le brouillon du W3C Web Machine Learning Community Group
- [WebMCP sur GitHub](https://github.com/webmachinelearning/webmcp), avec l’explicatif, les tickets et les propositions
- [Aperçu anticipé de WebMCP](https://developer.chrome.com/blog/webmcp-epp), l’annonce de Chrome et l’inscription à sa documentation et à ses démos
- [Essais d’origine](https://developer.chrome.com/docs/web-platform/origin-trials), la façon dont Chrome essaie de nouvelles fonctionnalités sur de vrais sites
- [Model Context Tool Inspector](https://github.com/beaufortfrancois/model-context-tool-inspector), le code source de l’extension et ses instructions
- [Model Context Protocol](https://modelcontextprotocol.io/), le protocole dont WebMCP s’inspire
