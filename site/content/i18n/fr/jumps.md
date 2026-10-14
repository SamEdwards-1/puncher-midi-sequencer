---
title: Sauts conditionnels
group: Construire une séquence
description: Répétez une phrase, faites un détour ou laissez le hasard choisir le pas suivant.
order: 7
---

## Ajouter un saut {#add-a-jump}

Sélectionnez un pas, puis **+ Règle de saut** à côté de **+ Ajouter une note**. Réglez règle, probabilité et destination ; le viseur permet de choisir celle-ci dans la grille. Chaque pas peut porter un saut.

Quand la règle et le tirage de probabilité réussissent, la lecture saute à la destination. Sinon elle suit le parcours habituel ou le pas **normal** indiqué. **X** retire le saut.

![Ce pas saute au pas 1 une fois sur deux, sinon il continue normalement.](/screenshots/step-editor.png)

## Règles de saut {#rules}

Les cycles sont ceux des [conditions des pastilles](/docs/voices#dot-conditions). Le menu montre les huit premières visites : ● réussit, ○ échoue.

| Règle | Réussit quand… |
| --- | --- |
| Toujours | À chaque visite. |
| 2:2–8:8 | À la dernière visite d’un groupe de deux à huit. |
| 1x–7x | Le nombre choisi de visites réussit, puis une échoue ; le cycle recommence. |

## Probabilité {#probability}

La **Probabilité**, à côté de la règle, va de 10 % à 100 %. À chaque réussite de la règle, un nouveau tirage décide du saut : 2:2 à 50 % saute lors de la moitié des visites paires.

Pour varier une phrase, placez à sa fin un saut Toujours à **50 %** vers son début. Certains passages répètent la phrase, d’autres continuent.

Les anciens fichiers convertissent leurs règles en pourcentage en Toujours avec cette probabilité. Leurs règles Dernier et Pas dernier, qui suivaient le saut précédent n’importe où dans la séquence, deviennent Toujours.

## Lire les sauts dans la grille {#read-the-grid}

Un saut porte deux points de même couleur : en haut à droite de la source et en bas à droite de la destination. Suivez la paire pour lire le trajet. Plusieurs paires peuvent coexister.

![Les points de même couleur relient la source et la destination du saut.](/screenshots/grid.png)
