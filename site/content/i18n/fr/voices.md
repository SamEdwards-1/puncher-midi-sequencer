---
title: Voix et motifs
group: Construire une séquence
description: Donnez aux mêmes notes quatre rythmes, registres et instruments différents.
order: 6
---

## Quatre voix indépendantes {#independent-voices}

Chaque voix a sa cadence, son **Gate** (durée en proportion de la cadence), sa règle, sa transposition, son [ajustement à la gamme](/docs/scales#scale-fit), sa vélocité, son canal et son motif. Le synthé intégré lui donne un instrument. Le lien près d’**Instrument** donne à toutes les voix l’instrument sélectionné et lie les changements.

Le séquenceur choisit l’accord. Chaque pastille active choisit une note selon sa **Règle**. Sans notes, silence ; avec une seule note, toutes les règles la choisissent.

![La voix 4 ouverte sur la pastille 4 : réglages au-dessus du motif, options de la pastille dessous ; les autres voix restent visibles.](/screenshots/voices.png)

## Activation et Solo {#enable-and-solo}

**Activer** est l’interrupteur enregistré au début des outils du motif, au-dessus des points. Son engrenage relie l’automation CC, lue à chaque point.

**Muet** (l’icône de haut-parleur d’origine) coupe temporairement la voix sans modifier Activer ni son automation. Les notes restent visibles en contours pointillés. Muet n’est pas enregistré dans le patch et ne modifie pas les exports.

Les préréglages sont groupés avec la longueur du motif, la cadence, la règle et la vélocité. Les deux barres restent sur une ligne. Quand la carte rétrécit, les commandes passent progressivement dans **⋯** : les éditions de points, puis condition, probabilité, répétitions, vélocité, accent et articulation. L’image utilise les préréglages Croches pointées, Noires legato, Habanera et Soutenu pour montrer les liaisons et les tenues.

**Solo** (casque) est une commande d’écoute séparée. Elle isole une voix sans modifier les activations. Passez à une autre voix ou appuyez à nouveau pour entendre toutes les voix actives. Une voix désactivée reste silencieuse tant que son interrupteur ou son automatisation ne l’active pas. Les modifications d’activation faites pendant le Solo restent après sa désactivation. Le Solo n’est ni automatisé ni enregistré dans le patch et ne modifie pas les exports MIDI ou audio.

## Choisir une règle de note {#note-rules}

| Règle | Choix de la note |
| --- | --- |
| N-ième | La voix 1 prend la note la plus grave, la voix 2 la suivante, et ainsi de suite. Se rabat sur la plus aiguë si besoin. |
| Plus grave / Plus aiguë | Toujours la note du bas ou celle du haut. |
| Montant / Descendant | Parcourt les notes dans l’ordre des hauteurs et repart du début une fois au bout. |
| Mont. / Desc., Desc. / Mont. | Fait des allers-retours entre les extrémités sans répéter la note du demi-tour. |
| Mont. / Desc. +, Desc. / Mont. + | Joue deux fois chaque note du demi-tour. |
| Montée / Descente | Avance de deux positions dans un sens, puis recule d’une, en bouclant. |
| Bords → centre / Centre → bords | Alterne des bords vers le centre, ou du centre vers l’extérieur. |
| Extrêmes | Alterne la note la plus grave et la plus aiguë. |
| Aléatoire | Tire au sort indépendamment à chaque fois ; les répétitions sont possibles. |
| Mélange | Joue chaque note une fois dans un ordre aléatoire, puis remélange. |
| Marche | Monte ou descend d’une position au hasard, en repartant vers l’intérieur à un bord. |
| Sans répétition | Choisit une hauteur différente de la précédente, s’il y en a une. |

## Modifier le motif {#pattern-dots}

Un motif compte **1–16 pastilles**. Cliquez ou touchez une pastille pour la sélectionner et ouvrir sa voix sans changer le rythme. Cliquez ou touchez de nouveau la pastille sélectionnée pour l’activer ou la désactiver. Le clic droit ou l’appui long sélectionne sans basculer. La piste devient une carte : réglages en haut, longueur près des points numérotés, options en bas (actif, articulation, accent, vélocité, ratchet, probabilité, condition). Copier, coller, décaler, échanger, insérer et réinitialiser sont à droite ou dans **⋯**. Au survol, les options sauf accent et vélocité montrent leur engrenage de [modulation](/docs/modulation#dot-options) ; les réglages de voix sauf vélocité aussi, celui de Activer pour l’activation. Ratchet répète dans un point ; probabilité et [conditions](#dot-conditions) décident du jeu.

Cliquez sur une autre pastille, ou utilisez flèches, Home, End. Fermer ou Échap referme. Les autres voix restent petites et reflètent les changements. Le roll entoure les notes du point sélectionné ; la première porte point, note et vélocité. Sur téléphone, **Options** en bas ouvre une feuille. Voir [Sur téléphone](/docs/the-interface#phone).

Ratchet divise le point, probabilité le remplit proportionnellement, accent change sa taille, condition marque son coin, maintien et liaison le joignent au suivant. **Maintien** ignore Gate, dure tout le point puis relâche pour une nouvelle attaque. **Liaison** retarde la fin : même note continue, ou note suivante démarrée avant la fin de l’autre pour le glide. Le roll montre une fin nette pour maintien et un arc pour liaison. Numéro ou instrument ouvre et referme sans changer le rythme.

## Aligner une voix sur le roll {#against-the-roll}

Les flèches près de Fermer étirent les pistes à la largeur du roll, chaque point à l’heure de ses notes. Un motif court se répète avec une ligne pointillée de sa couleur au début de chaque tour ; grille et battements se prolongent derrière. Zoom et défilement suivent la règle. Chaque répétition reste le même point : un clic le sélectionne, le suivant le bascule pour toutes ses répétitions ; les flèches suivent l’ordre temporel. Les autres voix montrent seulement leur numéro.

Une seule voix reste ouverte : aligner ferme les autres, en ouvrir une autre ferme la précédente. Les flèches rentrantes ou Échap rétablissent les colonnes ; un autre Échap ferme. Fermer la voix rétablit aussi les colonnes. Sur téléphone, elles restent toujours.

## Préréglages rythmiques {#rhythm-presets}

La **baguette** avant **Motif** ouvre les **Préréglages** sous la carte, ou au-dessus si la place y est meilleure. Les points restent visibles. Échap ou un clic extérieur ferme, sauf sur les points et le fond de carte : on peut [sélectionner](#select-dots) sans fermer. Chaque changement s’annule en une fois.

**Préréglage** nomme le rythme, sinon **Personnalisé**. La liste regroupe **Percussion** (Batterie, Clave et latin, Polymétries, Variations), **Mélodie** (Pulsations, Phrases), puis [vos rythmes](#custom-presets) sous **Personnalisé**. Chaque ligne montre points, cadence et règle éventuelle. Survol ou flèches prévisualisent en pointillé avec la bande de cadence ; sortir restaure les points. Clic ou Entrée applique points, longueur, cadence et règle éventuelle. Voir la [table](#preset-table).

L’engrenage de la ligne survolée ou ciblée ouvre la même [modulation](/docs/modulation#pattern-automation) partout. Tab l’atteint depuis la liste.

Sur téléphone, la baguette ouvre une feuille, **Préréglage** une autre avec la liste ; choisir applique immédiatement. L’engrenage reste sur la ligne cochée, et le champ garde aussi le sien. Voir [Sur téléphone](/docs/the-interface#phone).

## Vos propres préréglages {#custom-presets}

**Enregistrer le motif comme préréglage**, à droite de Frappes, Longueur et Rotation, garde exactement les points dessinés, toutes leurs options, la longueur active et la cadence. Nommez-le dessous et faites **Enregistrer** ou Entrée ; Échap ou **Annuler** abandonne. Il rejoint la fin de **Personnalisé**, coché. Prévisualisez-le, appliquez-le à une voix ou aux [points sélectionnés](#select-dots), ou choisissez-le en [modulation](/docs/modulation#pattern-automation). Il ne stocke pas de règle : celle de la voix reste.

**Supprimer** est au bout de chaque ligne près de l’engrenage. Sauvegarde et suppression s’annulent chacune en une fois. Maximum 16 par patch ; supprimez-en un avant d’ajouter au-delà.

Ils appartiennent au patch et suivent son fichier et ses enveloppes partout. Un nouveau patch n’en a aucun. Supprimer une valeur utilisée par une enveloppe fait jouer les points dessinés. Un ajout prend la prochaine place libre, pas celle supprimée, jusqu’à utilisation des 16 places.

## Sélectionner des pastilles {#select-dots}

Tracez un rectangle dans Motifs sauf sur une commande : départ sur un point, près d’un motif court, sur le fond d’une carte ou entre pistes. Il atteint les points d’une seule voix y compris les points estompés après la fin du motif : piste de départ, sinon voix ouverte si atteinte, sinon rangée atteinte la plus proche du départ. Les anneaux des points atteints remplacent celui du point ouvert durant le geste. Une voix fermée s’ouvre sur le premier au relâchement. Ne pas atteindre un autre point reste un clic. **Maj + clic** ou **Maj + flèches, Home, End** sélectionne depuis le point ouvert. Sur téléphone, la souris part entre points ; le doigt maintient un point ouvert puis balaie.

La bande indique leur nombre et applique actif, articulation, accent, vélocité, ratchet, probabilité et condition à tous en une annulation. Des valeurs différentes donnent **Mixte**, liste vide ou aucun choix ; l’interrupteur Mixte éteint les active tous au clic. Vélocité affiche la plage (89–99) : boutons, glissement et flèches décalent tous du même montant ; une valeur saisie y place le minimum. Pas d’engrenages multiples : un CC pilote un point. Coller et réinitialiser touchent tous ; copier et déplacer attendent un seul point.

Le panneau indique **Sur les 4 pastilles sélectionnées seulement**. Prévisualiser ou choisir un préréglage ne touche qu’elles, aux mêmes positions dans le préréglage répété. Longueur, cadence et règle restent. Les transformations traitent la sélection comme un motif entier ; Doubler et Réduire la remplissent sans changer la longueur. Frappes, Longueur et Rotation redessinent toujours le motif entier.

Clic, clic droit, flèches sans Maj ou appui long sélectionnent un seul point. **Toutes les pastilles**, Échap et fermer la voix retirent aussi le groupe.

![Le panneau Préréglages de la voix 1 avec Son clave 3–2 en surbrillance et son aperçu en pointillé, les réglages euclidiens, la cadence et les transformations.](/screenshots/presets.png)

## Rythmes euclidiens et transformations {#euclidean}

**Frappes**, **Longueur**, **Rotation** répartissent aussi régulièrement que possible les frappes sur la longueur, puis tournent le résultat. Les valeurs partent du motif actuel et redessinent immédiatement. E(3, 8), trois frappes sur huit points, est le tresillo.

Préréglage, ces trois valeurs et Cadence ont un engrenage. Un préréglage change les points démarrant sous sa valeur durant un tour, jamais la cadence ; l’euclidien change tout le pas. Les deux modes ne se modulent pas ensemble. Les points dessinés sont gardés et jouent sans enveloppe. Voir [Automatisation](/docs/modulation#pattern-automation).

Puis **Cadence**, identique à la bande de voix, et **Transformer** :
| Transformation | Effet |
| --- | --- |
| Inverser l’ordre | Joue à l’envers. |
| Inverser | Échange actif et inactif. |
| Miroir | La seconde moitié reflète la première à l’envers. |
| Doubler | Répète chaque point deux fois, au plus 16. |
| Réduire de moitié | Garde un point sur deux. |
| Aléatoire | Mélange en gardant le nombre actif. |
| Effacer / Remplir | Désactive ou active tout. |

Les points emportent leurs options ; les notes tenues restent jointes si leurs points restent voisins. La dernière ligne indique nombre actif, rythme euclidien, préréglage éventuel et nombre de points atteint par un pas.

## Les préréglages intégrés {#preset-table}

● joue, ○ se tait, – prolonge la note précédente. Chaque préréglage fixe sa cadence et sa règle éventuelle ; sans règle, celle de la voix reste.

| Préréglage | Groupe | Pastilles | Cadence | Règle |
| --- | --- | --- | --- | --- |
| Quatre temps | Batterie | ● ○ ○ ○ ● ○ ○ ○ ● ○ ○ ○ ● ○ ○ ○ | Double croche |  |
| Backbeat | Batterie | ○ ○ ○ ○ ● ○ ○ ○ ○ ○ ○ ○ ● ○ ○ ○ | Double croche |  |
| Hi-hat en croches | Batterie | ● ○ ● ○ ● ○ ● ○ ● ○ ● ○ ● ○ ● ○ | Double croche |  |
| Boom bap | Batterie | ● ○ ○ ○ ○ ○ ○ ● ○ ○ ● ○ ○ ○ ○ ○ | Double croche |  |
| Shaker | Batterie | ● ● ● ○ ● ● ● ○ | Double croche |  |
| Son clave 3–2 | Clave et latin | ● ○ ○ ● ○ ○ ● ○ ○ ○ ● ○ ● ○ ○ ○ | Double croche |  |
| Rumba clave | Clave et latin | ● ○ ○ ● ○ ○ ○ ● ○ ○ ● ○ ● ○ ○ ○ | Double croche |  |
| Tresillo | Clave et latin | ● ○ ○ ● ○ ○ ● ○ | Double croche |  |
| Cinquillo | Clave et latin | ● ○ ● ● ○ ● ● ○ | Double croche |  |
| Bossa nova | Clave et latin | ● ○ ○ ● ○ ○ ● ○ ○ ○ ● ○ ○ ● ○ ○ | Double croche |  |
| Cáscara | Clave et latin | ● ○ ● ○ ● ● ○ ● ○ ● ○ ● ● ○ ● ○ | Double croche |  |
| Cinq contre quatre | Polymétries | ● ○ ● ○ ● | Double croche |  |
| Sept | Polymétries | ● ○ ● ○ ● ● ○ | Double croche |  |
| Galop (triolet de croches) | Polymétries | ● – ● ● – ● ● – ● ● – ● | Triolet de croches |  |
| Notes fantômes | Variations | ● ○ ● ○ ● ○ ● ● ● ○ ● ○ ● ○ ● ● | Double croche |  |
| Break toutes les quatre | Variations | ● ○ ○ ○ ● ○ ○ ○ ● ○ ○ ○ ● ● ● ● (pastilles 14–16 sur 4:4) | Double croche |  |
| Chaque pastille | Pulsations | ● ● ● ● ● ● ● ● | Double croche |  |
| Noires | Pulsations | ● ● ● ● | Noire |  |
| Contretemps | Pulsations | ○ ● ○ ● ○ ● ○ ● | Croche |  |
| Une sur trois | Pulsations | ● ○ ○ | Double croche |  |
| Tenue | Phrases | ● – – – | Noire |  |
| Noires liées | Phrases | ● – ● – ● – ● – | Croche |  |
| Croches pointées | Phrases | ● – – ● – – ● – – ● – – ● – – ○ | Double croche |  |
| Charleston | Phrases | ● – – ● – ○ ○ ○ | Croche |  |
| Habanera | Phrases | ● – – ● ● – ● – | Double croche |  |
| Pédale et réponse | Phrases | ● – – – ○ ● ● ● | Croche | Extrêmes |
| Arpège en course | Phrases | ● ● ● ● ● ● ● – | Double croche | Montant |
| Appel et silence | Phrases | ● ● ○ ● – ○ ○ ○ | Croche |  |

## Conditions des pastilles {#dot-conditions}

Une **Condition** décide des passages joués. Un passage est une visite, donc une par tour. Ces cycles ressemblent aux trigs conditionnels Elektron. Toute condition autre que Toujours marque le coin.

Condition et **Probabilité** doivent réussir ensemble. Le menu montre huit passages ; mêmes cycles que les [sauts](/docs/jumps#rules).

| Condition | Type | Jeu | Passages 1–8 |
| --- | --- | --- | --- |
| Toujours | Constant | Tous. | ● ● ● ● ● ● ● ● |
| 2:2 | Deuxième sur deux | 2, 4, 6, 8… | ○ ● ○ ● ○ ● ○ ● |
| 3:3 | Troisième sur trois | 3, 6, 9, 12… | ○ ○ ● ○ ○ ● ○ ○ |
| 4:4 | Quatrième sur quatre | 4, 8, 12, 16… | ○ ○ ○ ● ○ ○ ○ ● |
| 5:5–8:8 | Dernier sur cinq à huit | 8:8 joue une fois sur huit. | ○ ○ ○ ○ ○ ○ ○ ● (8:8) |
| 1x | Un actif, un muet | Alterne. | ● ○ ● ○ ● ○ ● ○ |
| 2x | Deux actifs, un muet | Deux puis un silence. | ● ● ○ ● ● ○ ● ● |
| 3x | Trois actifs, un muet | Trois puis un silence. | ● ● ● ○ ● ● ● ○ |
| 4x–7x | Quatre à sept actifs, un muet | 7x saute seulement le huitième. | ● ● ● ● ● ● ● ○ (7x) |
| Dernier | Suit le précédent | Joue si le précédent a joué, y compris sa probabilité. | Selon le précédent |
| Pas dernier | Inverse | Joue si le précédent n’a pas joué ; réponses alternatives. | Selon le précédent |

Dernier et Pas dernier avec une faible probabilité sur le point précédent font varier chaque tour.

## Comprendre le début d’un pas {#pattern-phase}

Les motifs continuent entre pas. Avec un pas d’une mesure et une voix en croches, seize points donnent 1–8 au pas 1, puis 9–16 au pas 2. **Sync des voix** redémarre à chaque pas.

Roll et vélocité montrent les mêmes notes. À l’arrêt ou en pause, survoler une note ou son bâton la surligne et fait rebondir sur sa pastille une note à la cadence de la voix : double croche, croche pointée ou cadence modulée. Survoler un point entoure ses notes dans le roll.

## Voir les pastilles atteintes {#pace-bands}

Une **bande** ombrée marque les points joués pendant un pas. Longueur = cadence du séquenceur divisée par cadence de la voix : sur une mesure, double croche atteint 16 points, croche 8, noire 4, blanche 2, sans dépasser le motif.

À droite, **1×**, **½×**, **2⅔×** indiquent les tours. Une fraction trop longue est arrondie, l’infobulle donne la valeur exacte.

À l’arrêt, la bande suit le pas édité ; en lecture, le pas entendu. Les deux cadences la redimensionnent aussitôt ; les modulations de cadence et de longueur sont prises en compte.

![Pas 1 d’une mesure : les quatre cadences atteignent 16, 8, 4 et 2 points.](/screenshots/pace-bands.png)

## Quand une bande déborde {#band-wraps}

Les motifs continuent d’un pas à l’autre : chaque bande commence donc là où le pas précédent s’est arrêté. Quand une bande dépasse la fin du motif, elle se divise en deux : une partie va jusqu’à la dernière pastille et le reste repart de la pastille 1. Les extrémités coupées sont carrées.

Ici, la voix 2 joue à la cadence 1/8 sur un motif de 12 pastilles. Le pas 1 atteint les pastilles 1 à 8 : le pas 2 joue donc les pastilles 9 à 12, puis 1 à 4. Avec **Sync des voix** activé, chaque pas repart de la pastille 1.

![Le pas 2 de la même séquence. La bande de la voix 2 se divise entre les pastilles 9 à 12 et 1 à 4 ; les voix 3 et 4 sont passées aux pastilles 5 à 8 et 3 à 4.](/screenshots/pace-bands-wrap.png)

## Repérer les voix sur une même note {#collisions}

Une **icône de lien** en bas à droite marque les points de plusieurs voix jouant une même touche simultanément. Chaque collision a sa couleur ; rejouer sa propre touche n’en est pas une. Les marques décrivent le pas édité.

Sélectionnez un point marqué pour agrandir ses partenaires à 1,615 fois leur taille normale, sans cercle de sélection. Ils retrouvent leur taille normale lorsque la sélection change ou est effacée. Les liens restent immobiles et ont la même taille dans les motifs ouverts et repliés. L’infobulle nomme la touche et les autres voix.

Ici Do4–Mi4–Sol4 joue en pas d’une demi-mesure. Voix 1 monte en doubles croches, Voix 2 prend la note la plus basse en croches. Leurs premiers points jouent Do4 ensemble (rouge) ; le septième de Voix 1 revient sur Do4 avec le quatrième de Voix 2 (jaune).

![Deux collisions sur Do4 entre les voix 1 et 2, en rouge et jaune.](/screenshots/collision-dots.png)

## Collisions dans le piano roll {#collisions-piano-roll}

Sous les pistes, le roll montre les mêmes collisions : hauteurs identiques qui se chevauchent, dans les couleurs des voix. Réduisez le clavier aux touches jouées pour les rapprocher.

Survoler un point entoure ses notes. Ici **Vélocité** de Voix 2 est ouvert, son premier point survolé : son Do4 initial sonne avec celui de Voix 1. Au milieu du deuxième temps, son quatrième Do4 rencontre le septième point de Voix 1.

![Le premier point de Voix 2 entoure son Do4 là où celui de Voix 1 sonne aussi.](/screenshots/collisions.png)

## Réutiliser les voix {#reuse-patterns}

Les flèches du titre **Motifs** au-dessus des pistes importent ou exportent un fichier `.midiseqpat.json`, contenant réglages et motifs des quatre voix. L’import remplace les voix en une annulation sans toucher au séquenceur ni aux pas.
