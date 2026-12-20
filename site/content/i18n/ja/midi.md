---
title: MIDI を接続する
group: はじめに
description: ボイスを楽器へ送る、キーボードから録音する、PUNCHER の内蔵サウンドを使う。
order: 4
---

## 内蔵シンセを使う {#built-in-synth}

**設定 → MIDI → 出力**で**内蔵シンセ**にチェックを入れます。ボイスを選ぶと、その General MIDI 音色を選べます。外部の MIDI ポートは必要ありません。

**設定 → SoundFont** では、**SF2、SF3、DLS** ファイルを追加できます。選択した SoundFont が、シンセのライブ再生とオーディオのレンダリングの両方に使われます。SoundFont はブラウザーに保存されます。

![内蔵シンセとオーディオのレンダリングで使う SoundFont を選びます。](/screenshots/settings-soundfont.png)

## ほかの楽器に MIDI を送る {#external-output}

1. MIDI ハードウェアを接続するか、ほかのアプリ用の仮想 MIDI ポートを作ります。Windows では [loopMIDI](#loopmidi)、Mac では [IAC ドライバ](#macos)を使います。
2. DAW や楽器で、そのポートを入力として有効にします。必要に応じて、受信するトラックを録音待機にするか、モニターをオンにします。
3. PUNCHER の**設定 → MIDI → 出力**で、同じポートにチェックを入れます。
4. 受信側の楽器を、各ボイスの MIDI チャンネルに合わせます。ボイスごとにチャンネルが異なります。

チェックを入れた出力には、シーケンス全体が送られます。**ボイス出力**を使うと、個々のボイスを追加のポートへ送れます。ボイスを完全に分けるには、共通の出力にはチェックを入れずに、各ボイスにポートを割り当てます。ステップの CC とクロックは、チェックを入れた共通の出力にだけ送られます。

![共通の出力はすべてのボイスを送ります。ボイス出力は個別のルートを追加します。](/screenshots/settings-midi.png)

## Windows: loopMIDI で仮想ポートを作る {#loopmidi}

Windows には、アプリ間で MIDI を受け渡す仕組みが標準では用意されていません。Tobias Erichsen による無料のユーティリティ [loopMIDI](https://www.tobias-erichsen.de/software/loopmidi.html) を使うと、どのアプリからも送受信できる仮想 MIDI ポートを作れます。

1. loopMIDI をダウンロードしてインストールし、起動します。
2. `PUNCHER out` などのポート名を入力し、**+** を押します。
3. PUNCHER を再読み込みするか、**設定 → MIDI** を開き直します。**出力**と**入力**の下にポートが表示されます。
4. PUNCHER で**出力**の下のそのポートにチェックを入れ、DAW ではそのポートを MIDI 入力として選びます。

loopMIDI のポートは、loopMIDI が起動している間だけ存在します。よく使う場合は、Windows と一緒に起動するオプションをオンにしておきましょう。

## macOS: Audio MIDI設定 {#macos}

Mac では、**アプリケーション → ユーティリティ**にある **Audio MIDI設定**で MIDI デバイスを管理します。**ウインドウ → MIDIスタジオを表示**を選ぶと、接続されているデバイスが表示されます。[MIDI デバイスの設定方法](https://support.apple.com/guide/audio-midi-setup/set-up-midi-devices-ams875bae1e0/mac)は Apple のガイドで説明されています。

同じ Mac 上のほかのアプリに MIDI を送るには、内蔵の **IAC ドライバ**を使います。

1. MIDIスタジオで **IAC ドライバ**をダブルクリックします。
2. **装置はオンライン**にチェックを入れます。ルートを分けたい場合は、**+** でポートを追加します。
3. PUNCHER を再読み込みします。**設定 → MIDI** の**出力**と**入力**の下に、IAC のポートが表示されます。

## Safari {#safari}

Safari は Web MIDI に対応していません。Safari で MIDI デバイスを使うには、サードパーティ製の [Safari WebMIDI 拡張機能](https://triglavmodular.hu/mods/safari-webmidi/)をインストールし、このサイトでの使用を許可してください。拡張機能がない場合は、内蔵シンセしか使えません。Edge、Chrome、Opera、Firefox は Web MIDI に直接対応しています。[対応ブラウザー](/docs/introduction#browser-support)を参照してください。

## ノートとコントローラーを受信する {#midi-input}

**入力**の下で、キーボードにチェックを入れます。複数の入力を有効にできます。**入力フィルター**で、チャンネル、音域、移調、CC を選びます。続いて[演奏を録音する](/docs/recording)の手順に従ってください。

ブラウザーがアクセスをブロックした場合は、ブラウザーのサイト権限で MIDI デバイスを許可し、PUNCHER で**再試行**を押します。

## MIDI クロック {#clock}

PUNCHER は、チェックを入れたすべての出力に MIDI クロック、スタート、ストップを送信できます。一時停止するとストップが、そこから再生を続けるとコンティニューが送られます。クロックは 1 拍あたり 24 ティックです。この送信は**設定 → MIDI** で無効にできます。

有効にした入力で受信したクロックの**テンポ**に従うこともできます。受信したスタートとストップのメッセージは無視されるので、PUNCHER のトランスポートは引き続き自分で操作します。
