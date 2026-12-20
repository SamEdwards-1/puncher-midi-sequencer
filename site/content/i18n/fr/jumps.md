---
title: Sauts conditionnels
group: Construire une séquence
description: Répétez une phrase, faites un détour ou laissez le hasard choisir le pas suivant.
order: 7
---

## Ajouter un saut {#add-a-jump}

Sélectionnez un pas, puis choisissez **+ Règle de saut** à côté de **+ Ajouter une note**. Réglez une règle, une probabilité et une destination. Le viseur permet de choisir une destination directement dans la grille. Chaque pas peut avoir un saut.

Quand la règle réussit et que le tirage de probabilité aboutit, la lecture passe à la destination. Quand elle échoue, elle suit le parcours normal ou va au pas que vous indiquez dans **Sinon**. Le bouton **X** supprime le saut.

![Ce pas saute au pas 1 une fois sur deux et continue normalement le reste du temps.](/screenshots/step-editor.png)

## Règles de saut {#rules}

Ces règles sont les mêmes cycles que les [conditions des pastilles](/docs/voices#dot-conditions) d’une voix, et le menu des règles dessine les huit premières visites de chacune : ● réussit, ○ échoue.

| Règle | Réussit quand… |
| --- | --- |
| Toujours | À chaque visite. |
| 2:2–8:8 | Arrive la dernière visite de chaque groupe de deux à huit. |
| 1x–7x | Le nombre de visites choisi réussit, puis une échoue. Le cycle se répète. |

## Probabilité {#probability}

La **Probabilité** se règle à côté de la règle, de 10% à 100%. Chaque fois que la règle réussit, un nouveau tirage décide si le saut est pris : une règle 2:2 à 50% saute donc à la moitié de ses visites une sur deux.

Pour une variation simple, donnez à la fin d’une phrase un saut Toujours à **50%** vers son début. Certains passages répètent la phrase ; d’autres continuent vers la section suivante.

Les fichiers enregistrés avant que les sauts aient une probabilité s’ouvrent avec chaque règle en pourcentage convertie en règle Toujours à cette probabilité. Leurs règles Précédent et Non précédent, qui suivaient le saut précédent où qu’il se trouve dans la séquence, s’ouvrent en Toujours.

## Lire les sauts dans la grille {#read-the-grid}

Un saut a deux points de la même couleur : un en haut à droite de la source et un en bas à droite de la destination. Suivez la paire pour voir son parcours. Plusieurs paires peuvent coexister dans la grille.

![Les points de même couleur relient la source et la destination d’un saut.](/screenshots/grid.png)
