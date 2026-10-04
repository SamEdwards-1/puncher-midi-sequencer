---
title: Stupnice a transpozícia
group: Tvorba sekvencie
description: Zvoľte tonálne centrum a rozhodnite, čo sa stane s notami mimo neho.
order: 8
---

## Výber stupnice {#choose-a-scale}

Tóniku a stupnicu nastavíte v paneli Sekvencér. Štítky pod nimi ponúkajú až štyri stupnice, ktoré sedia na uložené noty, a navyše voľbu **Chromatická** bez obmedzenia stupnicou. Čarovný prútik vyberie najlepšiu zhodu.

Editor kroku označí noty mimo stupnice červenou, ale ručne zadané noty nemení; každý hlas ich prispôsobí pri hraní. Klaviatúra editora obálok tiež vyznačuje klávesy stupnice.

## Prispôsobenie nôt stupnici {#scale-fit}

O tom, čo sa stane s notami mimo stupnice, rozhodujú dve nastavenia prispôsobenia, každé v inom čase:

- **Pri nahrávaní** (panel Sekvencér) — platí iba pre noty, ktoré prichádzajú počas [nahrávania](/docs/recording#record-notes). Prehrávanie nikdy nemení.
- **Do stupnice** (každý hlas) — platí pre každú notu, ktorú hlas zahrá, a to po nastavení **Transpozícia** hlasu aj po transpozícii sekvencéra. Platí aj vtedy, keď notu ani jedna neposunie, takže sa prispôsobia aj ručne zadané kroky s notami mimo stupnice.

| Prispôsobenie | Výsledok |
| --- | --- |
| Nahor | Posunie notu na najbližšiu notu stupnice nad ňou. |
| Nadol | Posunie notu na najbližšiu notu stupnice pod ňou. |
| Vynechať | Nota mimo stupnice nezahrá. |
| Ignorovať | Nota zahrá nezmenená. |

Import MIDI má vlastnú voľbu prispôsobenia a ovplyvnené noty ukáže v náhľade skôr, než import použijete.

## Transpozícia hlasov alebo sekvencie {#transpose}

Každý hlas môže vlastným nastavením **Transpozícia** posunúť svoje noty až o **24 poltónov** oboma smermi. Hodnota **Transpozícia** sekvencéra platí pre nové noty, kým je akcia Transponovať podržaná alebo zaaretovaná.

Patch ponúka stupnice dur, mol, dórska, frygická, lýdická, mixolýdická, mol harmonická, dur pentatonika, mol pentatonika a mol blues. Import MIDI ponúka širšiu knižnicu stupníc.
