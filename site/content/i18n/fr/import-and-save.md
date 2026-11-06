---
title: Patchs et import MIDI
group: Fichiers et enregistrement
description: Gardez un patch modifiable ou servez-vous d’un fichier MIDI existant comme matière pour une séquence.
order: 13
---

## Enregistrer un patch modifiable {#patch-files}

**Fichier → Enregistrer** écrit un fichier `.midiseq.json`. Dans Chrome et Edge, l’enregistrement peut réécrire le fichier que vous avez ouvert ; les autres navigateurs téléchargent une copie. **Enregistrer sous** crée un fichier distinct.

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

Choisissez **Fichier → Insérer une progression d'accords…** pour donner d’un coup une base harmonique à une séquence. Choisissez une progression, une **Tonalité** et la façon dont elle se place, écoutez si vous voulez, puis cliquez sur **Insérer**. Une seule annulation suffit ; **Annuler** ne change rien.

Les notes vont sur les pas, pas sur une voix : chaque accord remplit un pas, et les voix choisissent parmi ses notes selon leur [règle](/docs/voices#note-rules). Tournez-vous ensuite vers les règles et les [presets de rythme](/docs/voices#rhythm-presets) pour en faire des arpèges ou une basse.

- **Tonalité** part de la tonique du patch, ou de do. Le caractère majeur ou mineur vient de la progression.
- **Pas de départ** part après le dernier pas contenant des notes. Il ne peut dépasser ni la fin de la séquence, ni le point où la progression ne tiendrait plus.
- **Notes par pas** donne à chaque accord ce nombre de notes différentes et devient la valeur du patch : 1 donne la fondamentale, 2 ajoute la tierce, 3 ajoute la quinte (un accord de septième prend plutôt sa septième), 4 ajoute la septième, ou pour une triade sa note la plus grave à l’octave.
- **Voicing** : **Fluide** prend chaque accord dans le renversement qui bouge le moins depuis le précédent. **État fondamental** garde la fondamentale en bas : les accords sautent, mais la voix 1 joue une basse.
- **Octave** règle l’octave de la tonique. Les notes les plus graves restent près d’elle, pour qu’une longue progression ne monte pas.
- **Durée de chaque accord** règle la vitesse du séquenceur, car à la croche les accords défilent trop vite. Elle vaut pour toute la séquence : s’il y a déjà des notes, elle part de la valeur actuelle, sinon d’une mesure.
- **Activer des voix pour tout l'accord** active les voix 1 jusqu’au nombre de notes, avec la règle Nth, pour que chacune joue sa note. Coché d’emblée seulement pour une séquence vide.

Les pas écrits perdent leurs notes et jouent, même s’ils étaient des silences ou sautés, mais gardent leurs sauts et enveloppes CC. Les autres ne changent pas. La séquence s’allonge si besoin et ne raccourcit jamais, et une boucle personnalisée finissant avant le dernier accord s’étend jusqu’à lui. La [gamme](/docs/scales#scale-fit) peut aussi changer ; la boîte de dialogue le dit d’abord.

Cliquez sur un accord de la bande pour l’entendre, ou sur **Lire** pour les parcourir tous, tels qu’ils sonneraient. Les deux sont inactifs pendant la lecture de la séquence.

Faites un clic droit sur un pas et choisissez **Insérer une progression d'accords…** pour la placer juste après, ou après le dernier de plusieurs pas sélectionnés. Les pas suivants se décalent, avec les sauts qui y mènent : aucune note n’est remplacée, et cela marche aussi après le dernier pas de la grille. La boîte de dialogue indique alors l’endroit à la place de **Pas de départ** et le nombre de pas ajoutés. S’il reste trop peu de pas au patch, elle le dit et **Insérer** reste inactif jusqu’au choix d’une progression plus courte. Depuis le menu **Fichier**, rien ne se décale : elle remplit les pas depuis **Pas de départ** en remplaçant les notes présentes.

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
