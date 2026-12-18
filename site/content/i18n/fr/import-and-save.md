---
title: Patchs et import MIDI
group: Fichiers et enregistrement
description: Gardez un patch modifiable ou servez-vous d’un fichier MIDI existant comme matière pour une séquence.
order: 13
---

## Enregistrer un patch modifiable {#patch-files}

**Fichier → Enregistrer** écrit un fichier `.midiseq.json`. Dans Chrome et Edge, l’enregistrement peut réécrire le fichier que vous avez ouvert ; les autres navigateurs téléchargent une copie. **Enregistrer sous** propose une copie dont le nom comporte un mot de plus, par exemple `Bitter Flare Prism.midiseq.json`. Le nom du patch ne change pas.

Le navigateur garde une copie de travail toutes les dix secondes. Nouveau, Ouvrir et la fermeture de l’onglet vous avertissent en cas de modifications non enregistrées. Enregistrez un fichier de patch pour tout ce que vous voulez garder en dehors de ce navigateur.

## Importer du MIDI dans les pas {#import-midi}

Choisissez **Fichier → Importer du MIDI…**. Sélectionnez les pistes et CC, le pas de départ et le nombre de notes par pas. Faites glisser la règle de prévisualisation pour zoomer ou défiler, ou utilisez les boutons de zoom au-dessus des touches. Les poignées de plage, ou les champs **Mesure de début** et **Mesure de fin** à côté de **Magnétisme**, délimitent le passage.

Les notes entrent par ordre de début. Les accords sont triés du grave à l’aigu ; une touche n’est stockée qu’une fois par pas. La longueur des notes ne détermine pas la lecture : le séquenceur et les voix le font.

![Le dialogue d’import MIDI prévisualise les pistes et la plage choisies.](/screenshots/import-midi.png)

## Filtrer et ajuster la matière {#filter-and-fit}

Choisissez les canaux, la plage de notes, la transposition, la vélocité minimale et les CC. Le filtre part de vos réglages d’entrée MIDI, mais les changements faits ici ne valent que pour cet import. Choisissez une gamme et Monter, Descendre, Exclure ou Ignorer pour les notes hors gamme.

Les notes grises sont écartées par le filtre. Les notes rouges ne tiendront pas dans la grille. **Boucler jusqu’à remplir la grille** répète le passage choisi. Vous pouvez aussi reprendre le tempo du fichier.

## Ce que remplace un import {#what-changes}

Les pas remplis remplacent leur contenu précédent. Le nombre choisi devient **Notes par pas**, et la gamme choisie devient celle du patch. La cadence du séquenceur reste inchangée. Les CC deviennent des enveloppes en paliers.

Une annulation restaure l’état précédent. Réglez les options par défaut dans **Réglages → Import MIDI**.

## Insérer une progression d’accords {#chord-progressions}

Choisissez **Barre d’outils de la séquence → Insérer une progression d'accords…** pour donner d’un coup une base harmonique à une séquence. Choisissez une progression, une **Tonalité** et la façon dont elle se place, écoutez si vous voulez, puis cliquez sur **Insérer**. Une seule annulation suffit ; **Annuler** ne change rien.

Les notes vont sur les pas, pas sur une voix : chaque accord remplit un pas, et les voix choisissent parmi ses notes selon leur [règle](/docs/voices#note-rules). Tournez-vous ensuite vers les règles et les [presets de rythme](/docs/voices#rhythm-presets) pour en faire des arpèges ou une basse.

L’insertion laisse la vitesse du séquenceur et les voix telles quelles : ce sont elles qui décident de la durée de chaque accord et des notes que vous entendez. Un nouveau patch n’a que la voix 1 active : il joue donc la note la plus grave de chaque accord tant que vous n’activez pas d’autres voix.

- **Tonalité** part de la tonique du patch, ou de do. Le caractère majeur ou mineur vient de la progression.
- **Notes par pas** donne à chaque accord ce nombre de notes différentes et devient la valeur du patch : 1 donne la fondamentale, 2 ajoute la tierce, 3 ajoute la quinte (un accord de septième prend plutôt sa septième), 4 ajoute la septième, ou pour une triade sa note la plus grave à l’octave.
- **Voicing** : **Fluide** prend chaque accord dans le renversement qui bouge le moins depuis le précédent. **État fondamental** garde la fondamentale en bas : les accords sautent, mais la voix 1 joue une basse.
- **Octave** règle l’octave de la tonique. Les notes les plus graves restent près d’elle, pour qu’une longue progression ne monte pas.

**Insérer une progression d'accords…** se trouve dans la barre d’outils de la séquence et dans le menu contextuel d’un pas, et les deux suivent la sélection. Avec un pas sélectionné, elle se place juste après, et les pas suivants se décalent avec les sauts qui y mènent : aucune note n’est remplacée. Avec plusieurs pas, elle les remplace : elle prend la place du premier et les suivants se décalent, donc la séquence raccourcit si la progression est plus courte. Cela marche aussi après le dernier pas de la grille, et une séquence peut s’allonger dans tous ces cas, même vide. Une séquence vide se remplit à partir du pas 1. Les accords qui tombent sur des pas vides les remplissent sur place ; seuls les pas qui contiennent quelque chose sont décalés, et la séquence ne s’allonge qu’alors. Un pas vide sélectionné reçoit lui-même le premier accord. La boîte de dialogue indique l’endroit et ce qu’il advient de la longueur. Si le résultat a trop de pas, elle le dit et **Insérer** reste inactif jusqu’au choix d’une progression plus courte. Un nouveau pas d’accord joue et n’a ni saut ni enveloppe CC.

Cliquez sur un accord de la bande pour l’entendre, ou sur **Lire** pour les parcourir tous, tels qu’ils sonneraient. Les deux sont inactifs pendant la lecture de la séquence.

![La boîte de dialogue sur Axe pop en do, avec la bande d’accords et ce que fera l’insertion.](/screenshots/chord-progression.png)

## Les progressions d’accords {#progression-list}

| Progression | Groupe | Accords | Gamme | En do |
| --- | --- | --- | --- | --- |
| Axe pop | Pop et rock | I V vi IV | majeur | C G Am F |
| Axe depuis vi | Pop et rock | vi IV I V | majeur | Am F C G |
| Années 50 | Pop et rock | I vi IV V | majeur | C Am F G |
| Rock à trois accords | Pop et rock | I IV V IV | majeur | C F G F |
| Country | Pop et rock | I IV I V | majeur | C F C G |
| Royal road | Pop et rock | IVmaj7 V7 iii7 vi7 | majeur | Fmaj7 G7 Em7 Am7 |
| Montée par degrés | Pop et rock | I ii iii IV | majeur | C Dm Em F |
| Descente en huit | Pop et rock | I V vi iii IV I IV V | majeur | C G Am Em F C F G |
| Cadence rock | Pop et rock | I ♭VI ♭VII I | aucune | C Ab Bb C |
| Rock mixolydien | Pop et rock | I ♭VII IV I | mixolydien | C Bb F C |
| Axe mineur | Mineur | i ♭VI ♭III ♭VII | mineur | Cm Ab Eb Bb |
| Montée éolienne | Mineur | i ♭VII ♭VI ♭VII | mineur | Cm Bb Ab Bb |
| Cadence andalouse | Mineur | i ♭VII ♭VI V | aucune | Cm Bb Ab G |
| Mineur naturel | Mineur | i iv v i | mineur | Cm Fm Gm Cm |
| Cadence mineure harmonique | Mineur | i iv V i | mineur harmonique | Cm Fm G Cm |
| Élan mineur | Mineur | i ♭VI ♭VII i | mineur | Cm Ab Bb Cm |
| Errance mineure | Mineur | i ♭III ♭VII iv | mineur | Cm Eb Bb Fm |
| Dérive mineure | Mineur | i v ♭VI ♭III | mineur | Cm Gm Ab Eb |
| Quintes descendantes en mineur | Mineur | i iv ♭VII ♭III ♭VI ii° V i | aucune | Cm Fm Bb Eb Ab Ddim G Cm |
| Deux-cinq-un | Jazz et soul | ii7 V7 Imaj7 Imaj7 | majeur | Dm7 G7 Cmaj7 Cmaj7 |
| Deux-cinq-un mineur | Jazz et soul | iiø7 V7 i7 i7 | aucune | Dm7b5 G7 Cm7 Cm7 |
| Turnaround | Jazz et soul | Imaj7 vi7 ii7 V7 | majeur | Cmaj7 Am7 Dm7 G7 |
| Turnaround long | Jazz et soul | iii7 vi7 ii7 V7 | majeur | Em7 Am7 Dm7 G7 |
| Cycle des quintes | Jazz et soul | Imaj7 IVmaj7 viiø7 iii7 vi7 ii7 V7 Imaj7 | majeur | Cmaj7 Fmaj7 Bm7b5 Em7 Am7 Dm7 G7 Cmaj7 |
| Substitution tritonique | Jazz et soul | ii7 ♭II7 Imaj7 Imaj7 | aucune | Dm7 Db7 Cmaj7 Cmaj7 |
| Descente soul | Jazz et soul | IVmaj7 iii7 ii7 Imaj7 | majeur | Fmaj7 Em7 Dm7 Cmaj7 |
| Blues 12 mesures | Blues | I7 I7 I7 I7 IV7 IV7 I7 I7 V7 IV7 I7 V7 | aucune | C7 C7 C7 C7 F7 F7 C7 C7 G7 F7 C7 G7 |
| Blues quick-change | Blues | I7 IV7 I7 I7 IV7 IV7 I7 I7 V7 IV7 I7 V7 | aucune | C7 F7 C7 C7 F7 F7 C7 C7 G7 F7 C7 G7 |
| Blues 8 mesures | Blues | I7 V7 IV7 IV7 I7 V7 I7 V7 | aucune | C7 G7 F7 F7 C7 G7 C7 G7 |
| Blues mineur | Blues | i7 i7 i7 i7 iv7 iv7 i7 i7 ♭VI7 V7 i7 V7 | aucune | Cm7 Cm7 Cm7 Cm7 Fm7 Fm7 Cm7 Cm7 Ab7 G7 Cm7 G7 |
| Vamp dorien | Vamps modaux | i7 IV7 | dorien | Cm7 F7 |
| Vamp phrygien | Vamps modaux | i ♭II | phrygien | Cm Db |
| Vamp lydien | Vamps modaux | I II | lydien | C D |
| Vamp mixolydien | Vamps modaux | I ♭VII | mixolydien | C Bb |
| Vamp mineur | Vamps modaux | i ♭VI | mineur | Cm Ab |
| Vamp suspendu | Vamps modaux | Isus4 I | majeur | Csus4 C |

Les accords sont écrits en chiffres romains comptés depuis la gamme majeure, quel que soit le mode : ♭VI est à 8 demi-tons au-dessus de la tonique, en majeur comme en mineur.
