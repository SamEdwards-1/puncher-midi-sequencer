---
title: Enregistrer votre jeu
group: Fichiers et enregistrement
description: Remplissez les pas depuis un clavier MIDI et capturez les mouvements de contrôleurs sous forme d’enveloppes.
order: 12
---

## Enregistrer des notes {#record-notes}

1. Activez votre clavier dans **Réglages → MIDI → Entrées**.
2. Réglez **Notes/pas** sur le nombre de notes que chaque pas doit contenir.
3. Sélectionnez le pas de départ, puis armez **Enreg.** La prise commence au pas sélectionné ; sélectionnez un autre pas pour la déplacer.
4. Jouez un accord ou saisissez les notes une par une.

L’enregistrement ne passe au pas suivant qu’une fois la limite de notes du pas atteinte. Rejouer une touche déjà présente dans le pas n’en ajoute pas de copie. Si une gamme est sélectionnée, les notes enregistrées s’y ajustent selon le réglage **Ajust. enreg.** du séquenceur.

## Enregistrer les mouvements de contrôleurs {#record-controllers}

Tournez un bouton MIDI pendant l’enregistrement pour capturer une enveloppe de CC. Pendant la lecture, les messages sont calés sur le pas qui sonne. À l’arrêt, ils sont répartis sur le pas enregistré dans leur ordre d’arrivée.

Changer la cadence plus tard conserve le timing de l’enveloppe : les pas plus courts jouent la partie qui tient, et les pas plus longs prolongent la valeur finale. Les messages de mode de canal, la sélection de banque et la saisie de données RPN/NRPN sont exclus.

## Terminer une prise {#finish-a-take}

Désactivez **Enreg.** quand vous avez fini. Appuyer sur Lecture, commencer un nouveau patch, ouvrir ou enregistrer un patch, effacer le pas ou importer du MIDI met aussi fin à la prise. Une prise complète forme une seule entrée d’annulation.

Si rien n’arrive, vérifiez l’entrée activée et ses filtres de canal, de note et de CC avant de tenter une autre prise.
