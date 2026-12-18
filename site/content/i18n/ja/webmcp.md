---
title: AIエージェント（WebMCP）
group: エージェント
description: WebMCPでブラウザー内のAIがシーケンスを読み、見える場所で編集します。
order: 15
---

## WebMCPとは {#what-it-is}

[WebMCP](https://webmachinelearning.github.io/webmcp/)は、ページがブラウザー内のAIへ**ツール**を提供する提案中のWeb標準です。各ツールに名前、説明、入力定義があり、エージェントが発見して呼び出します。[Model Context Protocol](https://modelcontextprotocol.io/)に似ていますが、ページ内で実行します。

開いているパッチを自分のセッション内で操作し、アカウント、サーバー、アップロードは不要。変更は即PUNCHERに現れます。

W3C Web Machine Learning Community Groupの草案で、APIは変化中。全サイトで既定有効なブラウザーはまだありません。

## できること {#tools}

PUNCHERは19ツールを提供し、全体の読み取りと手操作のほぼすべてを行えます。
| ツール | 動作 |
| --- | --- |
| `get_sequence` | 設定、ボイス、パターン、空でない全ステップ、変調、トランスポート、選択を読む |
| `set_steps` | 任意のステップの音、移調、休符、スキップ、[ジャンプ](/docs/jumps)、[CC包絡線](/docs/envelopes) |
| `set_voices` | ボイス設定、パターン、点のオプション |
| `list_rhythm_presets` | プリセットの名前、グループ、ペース、点を一覧 |
| `apply_rhythm_preset` | 名前付きリズムをパネル同様に適用 |
| `set_euclidean` | ヒットを均等配置して回転 |
| `transform_pattern` | 逆順、反転、ミラー、倍化、半分、ランダム、クリア、全埋め |
| `list_chord_progressions` | コード進行を、グループ、スケール、コード、長さとともに一覧します |
| `import_chord_progression` | **シーケンスツールバー → コード進行を挿入…** と同じく、進行をステップに書き込みます。取り消しは 1 回です |
| `set_sequencer` | テンポ、サイズ、ペース、方向、ループ、音階など |
| `set_modulations` | 歯車同様、設定をCCに結び[変調](/docs/modulation) |
| `step_menu` | コピー、貼り付け、前後挿入、クリア、削除 |
| `play`, `pause`, `stop` | 再生制御 |
| `set_recording` | 録音と録音先 |
| `set_actions` | [Hold、Sync、Flip、Transpose](/docs/actions) |
| `select_step` | 表示、試聴、次に再生 |
| `undo`, `redo` | 元に戻す／やり直し |
| `clear_sequence` | ステップを空にしボイスを初期化 |

ステップ、ボイス、点は1始まり。音名は中央ドをC4とします。プリセットやユークリッドに一致するとパネル同様に名前も返します。

## 自分だけが行えること {#limits}

ファイルの保存、読み込み、書き出しには自分のダイアログ操作が必要です。MIDI入出力、テーマ、SoundFontなどの**設定**も変えられません。録音を準備できますが、入力を演奏できるのは自分です。

音声開始にはページでクリックかキーが必要で、エージェント呼び出しは該当しません。無音なら一度クリック。`play`と`get_sequence`は聞こえない状態を伝えます。

## 取り消しと安全性 {#undo}

- **1呼び出しは1取り消し。** 編集→元に戻す（Ctrl + Z）で全部戻し、変更なしなら履歴を作りません。
- **全部かゼロ。** 一部でも実行不可なら何も変えず、修正点を返します。
- **変更が見える。** 最初に編集したステップかボイスを選択します。
- **パッチはブラウザー内。** 開いたパッチに作用し、AIは主に`get_sequence`などの返値だけを見ます。利用統計はツール名のみ。ファイル由来のパッチ名やファイル名は信頼しない内容として扱うよう指示されます。

## 有効にする {#turn-on}

[punchermidi.app](https://www.punchermidi.app/edit/)では**Chrome 149以降**を使用します。Chromeの[オリジントライアル](https://developer.chrome.com/docs/web-platform/origin-trials)に参加しており設定不要、試験は2027年3月までです。

ローカルや別アドレスでは：
1. `chrome://flags/#enable-webmcp-testing`を開く。
2. **WebMCP for testing**をEnabledにして再起動。

対応状況は変化しています。[Microsoft EdgeにもWebMCPのオリジントライアルがあります](https://developer.microsoft.com/en-us/microsoft-edge/origin-trials/trials/0b76fe60-b266-458e-a285-04e375c0c31a)。この手順はChrome向けです。PUNCHERはページでWebMCP APIが有効な場合のみツールを公開します。ブラウザー名だけでは利用を保証できません。APIがなくてもシーケンサーは通常どおり使えます。

## 試す {#try-it}

Chromeの**Model Context Tool Inspector**が手軽です。
1. [Chrome Web Store](https://chromewebstore.google.com/detail/gbpdfapgefenggkahomfgkhfehlcenpd)から入れる。
2. [エディター](https://www.punchermidi.app/edit/)で拡張アイコンを押し、ツールと入力のパネルを開く。
3. `get_sequence`に`{}`を渡して実行し現在のパッチを読む。
4. `set_sequencer`に`{ "tempo": 96, "scale": "A minor" }`を渡す。即変更され、編集→元に戻すで復帰。

次に「イ短調の4和音ループ、ボイス1にベース、2にアルペジオを作り再生して」と依頼します。よいエージェントは先に読み、少数の呼び出し後に再生します。

## ツールが表示されない {#troubleshooting}

- Google Chrome 149以降か確認。
- Ctrl + Shift + Rで再読み込み。
- DevToolsのApplication → Frames → top → Origin Trialsでトークンの受理と拒否理由を確認。
- 別アドレスでは[有効化](/docs/webmcp#turn-on)のフラグを設定。

## 詳しく {#learn-more}

- [WebMCP仕様](https://webmachinelearning.github.io/webmcp/)：W3C草案
- [GitHub](https://github.com/webmachinelearning/webmcp)：解説、課題、提案
- [早期プレビュー](https://developer.chrome.com/blog/webmcp-epp)：Chromeの案内とデモ
- [オリジントライアル](https://developer.chrome.com/docs/web-platform/origin-trials)：実サイトでの試験
- [Inspector](https://github.com/beaufortfrancois/model-context-tool-inspector)：ソースと手順
