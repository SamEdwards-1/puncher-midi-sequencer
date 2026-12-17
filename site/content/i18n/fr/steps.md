---
title: Les pas et la grille
group: Construire une séquence
description: Saisissez des notes, réglez la boucle et choisissez comment le séquenceur parcourt la grille.
order: 5
---

## Sélectionner un pas {#select-a-step}

Activez **Avatars des pas** sous le clavier de gamme ou dans **Réglages → Thème**. Le contenu de chaque pas non vide détermine son motif et sa couleur dans le thème. Cochez **Animer** pour animer le pas joué. Les deux options sont désactivées par défaut. La réduction des animations empêche le mouvement.

Un contour en pointillés relie l’ancre et la destination juste avant un saut. Les deux repères se remplissent à l’arrivée et le restent pendant ce pas.

Cliquez sur un pas pour afficher ses notes. Avec **Pré-écoute**, il sonne aussi. Pendant la lecture, un pas contenant quelque chose est mis en attente pour jouer ensuite ; un pas vide est seulement sélectionné. Pendant l’enregistrement, le clic change la cible. Sur ordinateur, une copie du pas choisi à droite de la ligne du séquenceur permet de le réécouter même quand la grille n’est plus visible.

La pré-écoute fait suivre la lecture à l’éditeur. Désactivez-la pour garder un pas ouvert pendant la lecture.

![Les pas pleins ont du contenu ; les paires colorées marquent les sauts. Le pas 8 est sélectionné.](/screenshots/grid.png)

## Sélectionner plusieurs pas {#select-several}

**Maj + clic** sélectionne tous les pas entre le pas courant et celui visé. On peut aussi dessiner un rectangle depuis l’espace autour des pas ; commencer sur un pas lance son export MIDI hors du navigateur. L’éditeur garde le premier pas sélectionné.

Un clic droit, ou un appui long sur écran tactile, ouvre le menu. Le menu, **Copier**, **Coller**, **Effacer**, **Ctrl + C** et **Ctrl + V** agissent sur le groupe. Un clic droit dans le groupe le conserve ; ailleurs, il sélectionne ce seul pas.

- **Copier** suit l’ordre de la séquence. **Coller** insère un groupe au pas choisi et décale les suivants ; un seul pas copié remplace toujours sa destination. Les pas collés sont ensuite sélectionnés.
- **Insérer avant / après** crée autant de pas vides que de pas sélectionnés.
- **Convertir en silence** et **Sauter** règlent l’état de chaque pas. Un pas vide qui n’est pas un silence n’a rien à copier ou supprimer : ces deux commandes y sont désactivées.
- **Exporter le pas en MIDI** écrit le pas affiché, comme [Exporter le pas en MIDI](/docs/export).
- **Effacer** vide les pas sauf si tous sont déjà des silences ; **Supprimer** les retire et referme les espaces.

Chaque opération s’annule en une fois. Un saut vers un autre pas copié suit sa copie, avec sa propre couleur ; un saut vers l’extérieur garde sa destination. Celle-ci affiche les icônes des sauts entrants en bas à droite, chacune dans sa couleur.

Un pas vide entre des pas avec notes apparaît comme un silence, avec son icône à la place du numéro. Seul son aspect change.

## Modifier les notes {#notes}

L’en-tête de l’éditeur nomme le pas et résume ses notes. Le chevron à gauche replie l’éditeur sur cet en-tête ou le rouvre.

Le clavier d’une octave éclaire toutes les notes du pas, même si leur voix est désactivée ou si elles dépassent la limite de lecture. Les notes hors de la gamme choisie sont rouges et barrées. Un point marque la fondamentale. **Accord** affiche par exemple **Am**, ou **C/E** si mi est la basse. Si aucun accord ne correspond, le clavier indique le nom des notes. Il est grisé quand le pas ne contient aucune note.

Utilisez **+ Ajouter une note**, puis tapez ou faites défiler le nom. `G#5` règle hauteur et octave ; `D` conserve l’octave. Transposez une note ou l’accord par demi-ton ou octave. **Copier**, **Coller**, **Effacer** concernent le pas sélectionné.

**Notes par pas** fixe la limite active de 1 à 4. La réduire estompe et rend muettes les notes en trop sans les effacer. **Rogner l’excédent** les retire.

## Régler le parcours et le rythme {#sequencer-settings}

| Commande | Comportement |
| --- | --- |
| Taille | 1–64 pas ; les pas au-delà sont conservés. |
| Cadence | De 16 mesures au triolet de triples croches. Au-delà d’une mesure, chaque nombre pair jusqu’à 16 est disponible, indiqué en chiffres romains : 2 mesures II, 16 mesures XVI. |
| Direction | Avant, Arrière, alternances, Aléatoire ou Aléatoire+. |
| Aléatoire+ | Choisit un autre pas que le précédent. |
| Boucle : Enregistrée | Finit au dernier pas avec notes, CC ou silence. |
| Boucle : Complète | Inclut toute la grille. |
| Boucle : Personnalisée | Finit à la fin choisie. |
| Sync des voix | Repart de la première pastille à chaque pas. |

![Les réglages du séquenceur commandent le rythme et le parcours indépendamment des voix.](/screenshots/sequencer.png)
