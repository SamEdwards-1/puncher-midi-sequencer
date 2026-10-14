---
title: Enregistrer votre jeu
group: Fichiers et enregistrement
description: Remplissez les pas depuis un clavier MIDI et capturez les mouvements de contrôleurs sous forme d’enveloppes.
order: 12
---

## Enregistrer des notes {#record-notes}

1. Activez votre clavier dans **Réglages → MIDI → Entrées**.
2. Réglez **Notes par pas** au nombre voulu.
3. Sélectionnez le pas de départ, puis armez **Enregistrement**. La prise commence sur ce pas ; en sélectionner un autre la déplace.
4. Jouez un accord ou des notes une à une.

La cible avance seulement une fois la limite atteinte. Répéter une touche déjà présente n’ajoute pas de doublon. Avec une gamme sélectionnée, les notes suivent l’**Ajustement d’enregistrement** du séquenceur.

## Enregistrer les mouvements de contrôleurs {#record-controllers}

Tournez un bouton MIDI pendant l’enregistrement pour capturer une enveloppe de CC. Pendant la lecture, les messages sont calés sur le pas qui sonne. À l’arrêt, ils sont répartis sur le pas enregistré dans leur ordre d’arrivée.

Changer la cadence plus tard conserve le timing de l’enveloppe : les pas plus courts jouent la partie qui tient, et les pas plus longs prolongent la valeur finale. Les messages de mode de canal, la sélection de banque et la saisie de données RPN/NRPN sont exclus.

## Terminer une prise {#finish-a-take}

Désactivez **Enreg.** quand vous avez fini. Appuyer sur Lecture, commencer un nouveau patch, ouvrir ou enregistrer un patch, effacer le pas ou importer du MIDI met aussi fin à la prise. Une prise complète forme une seule entrée d’annulation.

Si rien n’arrive, vérifiez l’entrée activée et ses filtres de canal, de note et de CC avant de tenter une autre prise.
