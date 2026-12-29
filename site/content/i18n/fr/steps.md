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

## Lire les notes avec Radar {#radar}

Utilisez les onglets au-dessus des pas pour choisir **Grille**, **Classes de hauteur**, **Intervalles**, **Conduite des voix**, **Disposition** ou **Harmonie**. La grille s’ouvre en premier. Les flèches permettent de changer d’onglet. La sélection, les modifications appliquées, la lecture et l’historique d’annulation sont conservés. Sur petit écran, le détail se trouve sous le graphique.

- **Classes de hauteur (Pitch classes)** place C en haut et relie les notes dans le sens horaire. **Chromatique / Quintes** choisit l’ordre par demi-tons ou quintes justes. Les doublures à l’octave partagent un point ; une seule hauteur donne un point, deux donnent une ligne. Un anneau supplémentaire marque la fondamentale. Les notes hors de la gamme choisie sont colorées et barrées ; sans gamme, aucune exception n’est signalée. Le détail indique les notes communes avec le pas précédent et les exceptions à la gamme.
- **Intervalles (Intervals)** compte les paires de classes de hauteur distinctes sur six axes, de 1 à 6 demi-tons. Chaque paire utilise la plus petite distance : une quinte juste compte pour 5, comme une quarte juste. Les doublures à l’octave n’ajoutent rien ; chaque triton compte une fois. Sélectionnez un nombre pour lire les paires correspondantes. Le signe égal marque les pas dont les six nombres correspondent : **Dm7** et **Am7** correspondent malgré leurs fondamentales différentes. Ces nombres ne désignent pas un accord unique. Les pas vides ou à une seule hauteur n’ont aucune paire et ne correspondent pas.
- **Conduite des voix (Voice leading)** compare les pas voisins dans l’**ordre de la grille**, indépendamment des sauts et du sens de lecture. Le premier se compare au dernier de la taille active. Les notes, doublures à l’octave comprises, sont triées du grave à l’aigu et appariées par rang. Une branche plus longue indique davantage de mouvement total en demi-tons ; le détail montre les notes tenues et chaque montée ou descente. Silences, pas sautés, notes absentes ou nombres de notes différents interrompent la courbe plutôt que d’indiquer un mouvement nul. Au-delà de 16 pas, des pages de 16 pas au maximum permettent la sélection ; les comparaisons traversent leurs limites.

En do majeur, essayez **F3 A3 C4 E4** au pas 13 et **F3 G#3 C4 D4** au pas 14. Classes de hauteur signale G# hors gamme et F et C en commun. Conduite des voix montre deux notes tenues et deux descentes, de un et deux demi-tons, soit trois au total. **Écouter en contexte (Play in context)** pré-écoute les notes mémorisées du pas précédent puis du pas sélectionné avec le lecteur réel, ses motifs de voix et ses limites de notes habituels ; cette commande est disponible pour les comparaisons valides. **Pré-écoute** fonctionne aussi dans Radar.

Les diagrammes analysent toutes les notes mémorisées, y compris au-delà de la limite de lecture. Les pas vides, silences, pas sautés ou contenant uniquement des CC gardent leurs indications d’état. La vue change la façon de lire la séquence ; les réglages des voix continuent de déterminer ce que vous entendez.

En **Conduite des voix**, comparez le pas choisi à ses deux voisins. La continuité compte les notes gardées à la même octave, divisées par le nombre de notes de l’accord le plus fourni. Deux notes communes à un accord de trois notes et un de quatre donnent 50 %. La tension dépend des intervalles internes de l’accord.

Dans **Disposition**, jouez C3 G3 B3 E4. L’écart entre les extrêmes est de 16 demi-tons. Descendez E4 d’une octave. L’écart passe à 11 et la mélodie supérieure suit désormais B3.

Dans **Harmonie**, en majeur, la luminosité est la position moyenne des notes distinctes sur le cycle des quintes. La gravité estime l’attraction de la tonique. En do majeur, un sol à la basse, un si et un fa valent chacun un point. Le chromatisme indique la part des classes de hauteur hors de la gamme choisie.

Faites glisser les extrémités de la plage sous la roue pour changer le nombre de pas, ou son centre pour la déplacer. Le trait en pointillés indique le pas suivant. **Afficher les sauts** trace les sauts possibles. Prévisualisez une destination sans modifier la règle. À l’arrêt, modifiez les notes de la colonne centrale du piano, puis écoutez en contexte. Appliquez la modification en une seule opération ou annulez-la avec Échap.

Lisez les pas dans le sens horaire à partir du haut, un par rayon. La brillance va de −6 quintes sur le cercle intérieur à +5 sur le cercle extérieur. La limite du cercle utilise −6 plutôt que +6 pour la même classe de hauteur.

Un indice de résolution est une note qui suggère un retour au repos. Chaque indice en surbrillance vaut un point, même si la note est doublée à l’octave. Les flèches indiquent des mouvements possibles. Seul l’accord actuel compte.

**Voix supérieure** · Hauteur absolue, MIDI 0–127. Les croix indiquent les notes absentes ; les notes voisines peuvent être hors page.

## Calcul de la tension {#tension}

À l’arrêt, déplacez le point du pas dans **Conduite des voix**. Le mouvement mesure le déplacement depuis l’accord précédent. La tension dépend uniquement des intervalles dans l’accord choisi. Écoutez le résultat avant de l’appliquer au pas.

Ignorez les doublures à l’octave. Comptez 2 points par demi-ton, septième majeure ou triton, 1 par ton ou septième mineure et 0 pour les autres paires. Cmaj7 vaut 2 points pour B–C. C7 en vaut 3.

## Chromatisme {#chromaticism}

Le chromatisme mesure la proportion de notes de l’accord étrangères à la gamme choisie. Une note jouée à plusieurs octaves ne compte qu’une fois.

Lisez les pas dans le sens horaire à partir du haut, un par rayon. Sur le cercle intérieur, aucune note ne sort de la gamme (0 %). Sur le cercle extérieur, elles en sortent toutes (100 %).

Dans cet exemple, E♭ remplace E. Une note sur trois sort de la gamme.

![En do majeur, C E G donne 0 %. Avec E♭ à la place de E, le score passe à 33 %.](/screenshots/chromaticism.png)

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
