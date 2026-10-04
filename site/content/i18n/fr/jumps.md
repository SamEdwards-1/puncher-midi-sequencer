---
title: Sauts conditionnels
group: Construire une séquence
description: Répétez une phrase, faites un détour ou laissez le hasard choisir le pas suivant.
order: 7
---

## Ajouter un saut {#add-a-jump}

Sélectionnez un pas, puis choisissez **+ Règle de saut** à côté de **+ Ajouter une note**. Réglez une règle et une destination. Le viseur permet de choisir une destination directement dans la grille. Chaque pas peut avoir un saut.

Quand la règle réussit, la lecture passe à la destination. Quand elle échoue, elle suit le parcours normal ou va au pas que vous indiquez dans **Sinon**. Le bouton **X** supprime le saut.

![Ce pas saute au pas 1 une fois sur deux et continue normalement le reste du temps.](/screenshots/step-editor.png)

## Règles de saut {#rules}

| Règle | Réussit quand… |
| --- | --- |
| Toujours | À chaque visite. |
| 1x–7x | Le nombre de visites choisi réussit, puis une échoue. Le cycle se répète. |
| 2:2–8:8 | Arrive la dernière visite de chaque groupe de deux à huit. |
| 10%–90% | Un nouveau tirage au sort réussit, avec la probabilité choisie. |
| Précédent | Le dernier saut tenté a réussi. |
| Non précédent | Le dernier saut tenté a échoué. |

Pour une variation simple, donnez à la fin d’une phrase un saut à **50%** vers son début. Certains passages répètent la phrase ; d’autres continuent vers la section suivante.

## Lire les sauts dans la grille {#read-the-grid}

Un saut a deux points de la même couleur : un en haut à droite de la source et un en bas à gauche de la destination. Suivez la paire pour voir son parcours. Plusieurs paires peuvent coexister dans la grille.

![Les points de même couleur relient la source et la destination d’un saut.](/screenshots/grid.png)
