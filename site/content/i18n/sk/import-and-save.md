---
title: Patche a import MIDI
group: Súbory a nahrávanie
description: Uchovajte si upraviteľný patch alebo použite existujúci súbor MIDI ako materiál pre sekvenciu.
order: 13
---

## Uloženie upraviteľného patchu {#patch-files}

**Súbor → Uložiť** zapíše súbor `.midiseq.json`. V Chrome a Edge môže uloženie zapísať späť do súboru, ktorý ste otvorili; ostatné prehliadače stiahnu kópiu. **Uložiť ako** navrhne kópiu s jedným slovom navyše, napríklad `Bitter Flare Prism.midiseq.json`. Názov patchu sa nezmení.

Prehliadač každých desať sekúnd uloží pracovnú kópiu. Nový, Otvoriť aj zatvorenie karty upozornia na neuložené zmeny. Čokoľvek si chcete ponechať mimo tohto prehliadača, uložte do súboru patchu.

## Import MIDI do krokov {#import-midi}

Vyberte **Súbor → Importovať MIDI…**, stopy, CC, počiatočný krok a počet nôt na krok. Pravítko náhľadu ťahajte pre priblíženie či posun alebo použite tlačidlá nad klávesmi. Rozsah vyberte úchytmi alebo políčkami **Začiatočný takt / Koncový takt** vedľa **Prichytávania**.

Noty vstupujú podľa začiatku, akordy od najnižšej a každá klávesa len raz na krok. Pôvodná dĺžka neurčuje prehrávanie; to robia sekvencer a hlasy.

![Náhľad MIDI importu s vybranými stopami a rozsahom.](/screenshots/import-midi.png)

## Filtrovanie a prispôsobenie materiálu {#filter-and-fit}

Zvoľte kanály, rozsah nôt, transpozíciu, minimálnu velocity a CC. Filter vychádza z nastavení vášho MIDI vstupu, no zmeny tu platia iba pre tento import. Zvoľte stupnicu a pre noty mimo stupnice možnosť Nahor, Nadol, Vynechať alebo Ignorovať.

Sivé noty sú odfiltrované. Červené noty sa do mriežky nezmestia. **Opakovať, kým sa mriežka nezaplní** zopakuje zvolený úsek. Môžete tiež prevziať tempo súboru.

## Čo import nahradí {#what-changes}

Vyplnené kroky nahradia pôvodný obsah. Počet nôt sa stane **Noty na krok**, stupnica stupnicou patchu. Tempo krokov zostáva. CC sa zmenia na stupňovité obálky.

Jedno Späť obnoví stav. Predvoľby sú v **Nastavenia → MIDI import**.

## Vloženie akordického postupu {#chord-progressions}

Cez **Panel nástrojov sekvencie → Vložiť akordický postup…** dáte sekvencii harmonický základ jedným krokom. Vyberte postup, **Tóninu** a spôsob vloženia, prípadne si ho vypočujte, a stlačte **Vložiť**. Vráti sa jedným späť; zrušenie nič nezmení.

Noty idú na kroky, nie na hlas: každý akord vyplní jeden krok a hlasy si z jeho nôt vyberajú podľa svojho [pravidla](/docs/voices#note-rules). Potom siahnite po pravidlách a [rytmických predvoľbách](/docs/voices#rhythm-presets), ktoré z akordov urobia arpeggiá alebo basovú linku.

Vloženie nechá tempo krokov sekvencéra a hlasy tak, ako sú, takže ony určujú, ako dlho každý akord trvá a ktoré jeho noty počujete. Nový patch má zapnutý len hlas 1, takže hrá najnižšiu notu každého akordu, kým nezapnete ďalšie hlasy.

- **Tónina** začína na tonike patchu alebo na C. Či sú akordy durové alebo molové, určuje postup.
- **Noty na krok** dá každému akordu toľko rôznych nôt a stane sa hodnotou patchu: 1 je základ, 2 pridá terciu, 3 pridá kvintu (septakord namiesto nej septimu), 4 pridá septimu alebo pri trojzvuku jeho najnižšiu notu o oktávu vyššie.
- **Voicing**: **Plynulý** berie každý akord v obrate, ktorý sa najmenej pohne od predchádzajúceho. **Základný tvar** drží základ dole, takže akordy skáču, ale hlas 1 hrá basovú linku.
- **Oktáva** nastaví oktávu toniky. Najnižšie noty zostávajú blízko nej, takže dlhý postup nestúpa.

**Vložiť akordický postup…** je na paneli nástrojov sekvencie aj v kontextovej ponuke kroku a obe sa riadia výberom. Pri jednom vybranom kroku pôjde hneď zaň a ďalšie kroky sa posunú aj so skokmi, ktoré k nim vedú, takže sa žiadne noty nenahradia. Pri viacerých ich nahradí: pôjde na miesto prvého a ďalšie sa posunú, takže kratší postup sekvenciu skráti. Funguje to aj za posledným krokom mriežky a sekvencia sa môže predĺžiť v každom prípade, aj prázdna. Prázdna sekvencia sa vyplní od kroku 1. Akordy, ktoré pripadnú na prázdne kroky, ich vyplnia na mieste; posunú sa len kroky, na ktorých niečo je, a len vtedy sa sekvencia predĺži. Prázdny vybraný krok dostane prvý akord sám. Dialóg povie, kam pôjde a čo sa stane s dĺžkou. Ak by výsledok mal priveľa krokov, povie to a **Vložiť** je vypnuté, kým nezvolíte kratší postup. Nový krok s akordom hrá a nemá skok ani CC obálky.

Kliknutím na akord v páse ho začujete a **Prehrať** prejde všetky tak, ako by zneli. Počas prehrávania sekvencie sú oba vypnuté.

![Dialóg na Popovej osi v C s pásom akordov a tým, čo vloženie urobí.](/screenshots/chord-progression.png)

## Akordické postupy {#progression-list}

| Postup | Skupina | Akordy | Stupnica | V C |
| --- | --- | --- | --- | --- |
| Popová os | Pop a rock | I V vi IV | durová | C G Am F |
| Os od vi | Pop a rock | vi IV I V | durová | Am F C G |
| Päťdesiate roky | Pop a rock | I vi IV V | durová | C Am F G |
| Rock na tri akordy | Pop a rock | I IV V IV | durová | C F G F |
| Country | Pop a rock | I IV I V | durová | C F C G |
| Royal road | Pop a rock | IVmaj7 V7 iii7 vi7 | durová | Fmaj7 G7 Em7 Am7 |
| Stupňovitý výstup | Pop a rock | I ii iii IV | durová | C Dm Em F |
| Klesajúca osmička | Pop a rock | I V vi iii IV I IV V | durová | C G Am Em F C F G |
| Rocková kadencia | Pop a rock | I ♭VI ♭VII I | žiadna | C Ab Bb C |
| Mixolydický rock | Pop a rock | I ♭VII IV I | mixolýdická | C Bb F C |
| Molová os | Mol | i ♭VI ♭III ♭VII | molová | Cm Ab Eb Bb |
| Aeolský výstup | Mol | i ♭VII ♭VI ♭VII | molová | Cm Bb Ab Bb |
| Andalúzska kadencia | Mol | i ♭VII ♭VI V | žiadna | Cm Bb Ab G |
| Prirodzený mol | Mol | i iv v i | molová | Cm Fm Gm Cm |
| Harmonická molová kadencia | Mol | i iv V i | harmonická molová | Cm Fm G Cm |
| Molový vzlet | Mol | i ♭VI ♭VII i | molová | Cm Ab Bb Cm |
| Molové blúdenie | Mol | i ♭III ♭VII iv | molová | Cm Eb Bb Fm |
| Molový posun | Mol | i v ♭VI ♭III | molová | Cm Gm Ab Eb |
| Klesajúce kvinty v mole | Mol | i iv ♭VII ♭III ♭VI ii° V i | žiadna | Cm Fm Bb Eb Ab Ddim G Cm |
| Dva-päť-jedna | Jazz a soul | ii7 V7 Imaj7 Imaj7 | durová | Dm7 G7 Cmaj7 Cmaj7 |
| Molové dva-päť-jedna | Jazz a soul | iiø7 V7 i7 i7 | žiadna | Dm7b5 G7 Cm7 Cm7 |
| Turnaround | Jazz a soul | Imaj7 vi7 ii7 V7 | durová | Cmaj7 Am7 Dm7 G7 |
| Dlhý turnaround | Jazz a soul | iii7 vi7 ii7 V7 | durová | Em7 Am7 Dm7 G7 |
| Kvintový kruh | Jazz a soul | Imaj7 IVmaj7 viiø7 iii7 vi7 ii7 V7 Imaj7 | durová | Cmaj7 Fmaj7 Bm7b5 Em7 Am7 Dm7 G7 Cmaj7 |
| Tritonová substitúcia | Jazz a soul | ii7 ♭II7 Imaj7 Imaj7 | žiadna | Dm7 Db7 Cmaj7 Cmaj7 |
| Soulový zostup | Jazz a soul | IVmaj7 iii7 ii7 Imaj7 | durová | Fmaj7 Em7 Dm7 Cmaj7 |
| 12-taktové blues | Blues | I7 I7 I7 I7 IV7 IV7 I7 I7 V7 IV7 I7 V7 | žiadna | C7 C7 C7 C7 F7 F7 C7 C7 G7 F7 C7 G7 |
| Quick-change blues | Blues | I7 IV7 I7 I7 IV7 IV7 I7 I7 V7 IV7 I7 V7 | žiadna | C7 F7 C7 C7 F7 F7 C7 C7 G7 F7 C7 G7 |
| 8-taktové blues | Blues | I7 V7 IV7 IV7 I7 V7 I7 V7 | žiadna | C7 G7 F7 F7 C7 G7 C7 G7 |
| Molové blues | Blues | i7 i7 i7 i7 iv7 iv7 i7 i7 ♭VI7 V7 i7 V7 | žiadna | Cm7 Cm7 Cm7 Cm7 Fm7 Fm7 Cm7 Cm7 Ab7 G7 Cm7 G7 |
| Dórsky vamp | Modálne vampy | i7 IV7 | dórska | Cm7 F7 |
| Frygický vamp | Modálne vampy | i ♭II | frygická | Cm Db |
| Lýdický vamp | Modálne vampy | I II | lýdická | C D |
| Mixolydický vamp | Modálne vampy | I ♭VII | mixolýdická | C Bb |
| Molový vamp | Modálne vampy | i ♭VI | molová | Cm Ab |
| Suspendovaný vamp | Modálne vampy | Isus4 I | durová | Csus4 C |

Akordy sú zapísané rímskymi číslicami počítanými od durovej stupnice bez ohľadu na mód, takže ♭VI je 8 poltónov nad tonikou v dure aj v mole.
