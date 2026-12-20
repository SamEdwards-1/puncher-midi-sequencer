---
title: Export MIDI alebo zvuku
group: Súbory a nahrávanie
description: Preneste prednes do DAW, exportujte jediný krok alebo vyrenderujte hotový zvukový súbor.
order: 14
---

## Export sekvencie ako MIDI {#export-midi}

Zvoľte **Súbor → Exportovať MIDI…**. Vyberte hlasy a CC, zvoľte samostatné stopy alebo jednu stopu a nastavte počet prechodov. Náhľad uvádza dĺžku v krokoch, taktoch a čase.

Každý hlas si zachová svoj MIDI kanál a nastavenie nástroja. Pri samostatných stopách má každý hlas vlastnú stopu a CC ďalšiu. Export sa vypočíta potichu, bez posielania nôt na vaše výstupy.

![Zvoľte hlasy, kontroléry, rozloženie stôp a počet prechodov.](/screenshots/export-midi.png)

## Export jedného kroku {#export-a-step}

**Súbor → Exportovať MIDI kroku…** alebo **Exportovať krok ako MIDI** v ponuke kroku exportuje vybraný krok v dĺžke jedného kroku tak, ako ho sekvencia prvýkrát dosiahne, vrátane jeho CC. Nastavenia sú spoločné s exportom sekvencie a s časťou **Nastavenia → Export MIDI**.

V Chrome alebo Edge môžete krok z mriežky aj pretiahnuť na plochu, do priečinka alebo do aplikácie, ktorá prijíma súbory MIDI. Použijú sa tie isté nastavenia exportu.

## Renderovanie zvuku {#render-audio}

Zvoľte **Súbor → Renderovať zvuk…** a získate WAV alebo MP3 vyrenderovaný cez SoundFont vybraný v časti **Nastavenia → SoundFont**. Použije sa vstavaný syntetizátor, aj keď je živé prehrávanie smerované inam.

Zvoľte 44,1 alebo 48 kHz, stereo alebo mono a počet prechodov. WAV podporuje 16-bit, 24-bit alebo 32-bit float; MP3 podporuje 128–320 kbps. Pridajte až desať sekúnd dozvuku na doznenie nôt a reverb. **Normalizovať** nastaví najhlasnejšie miesto na −1 dB.

Stlačte **Renderovať**, zvoľte cieľ a počkajte, kým sa dokončí načítanie, renderovanie a kódovanie. **Zrušiť** renderovanie zastaví.

![Nastavenia renderovania zvuku vrátane dozvuku a normalizácie.](/screenshots/render-audio.png)

## Každý export je nový prednes {#randomness}

Náhodné pravidlá a rozhodnutia šance sa pri každom exporte či renderovaní vyhodnotia nanovo. Dva exporty toho istého patchu sa môžu líšiť. Ak chcete zachovať konkrétny výsledok, ponechajte si export MIDI alebo zvuku; ak chcete ďalej upravovať jeho pravidlá, ponechajte si patch.
