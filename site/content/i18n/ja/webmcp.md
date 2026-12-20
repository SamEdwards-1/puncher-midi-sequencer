---
title: AI エージェント（WebMCP）
group: エージェント
description: WebMCP を通じて、ブラウザー内の AI エージェントに、あなたが見ている前でシーケンスを読み取らせたり編集させたりします。
order: 15
---

## WebMCP とは {#what-it-is}

[WebMCP](https://webmachinelearning.github.io/webmcp/) は、ページがブラウザー内で動く AI エージェントに**ツール**を提供できるようにする、提案段階の Web 標準です。ツールにはそれぞれ名前、説明、受け取る入力の説明があります。エージェントはページのツールを見つけて呼び出します。[Model Context Protocol](https://modelcontextprotocol.io/) のツール呼び出しとよく似ていますが、ツールがページ自体の中で動く点が異なります。

つまり、エージェントはあなたが見ているものそのものに対して作業します。あなたのセッションで開いているパッチが対象で、アカウントもサーバーもアップロードも関わりません。エージェントが変更したことは、反映されるそばから PUNCHER に現れます。

WebMCP は、W3C の Web Machine Learning Community Group による草案です。API はまだ変わり続けていて、すべてのサイトで有効にしているブラウザーはまだありません。

## エージェントにできること {#tools}

PUNCHER は 19 個のツールを提供します。これらを使うと、エージェントはシーケンス全体を読み取り、手でできることのほとんどを変更できます。

| ツール | 内容 |
| --- | --- |
| `get_sequence` | すべてを読み取ります。設定、ボイスとパターン、何かが入っているすべてのステップ、モジュレーション、トランスポート、選択状態です |
| `set_steps` | 任意の数のステップのノート、移調、休符とスキップ、[ジャンプ](/docs/jumps)、[CC エンベロープ](/docs/envelopes) |
| `set_voices` | ボイスの設定、パターン、ドットのオプション |
| `list_rhythm_presets` | ボイスの**プリセット**パネルにある名前付きのリズムを、グループ、レート、ドットとともに一覧表示します |
| `apply_rhythm_preset` | **プリセット**パネルで選んだときと同じように、名前付きのリズムをボイスに設定します |
| `set_euclidean` | パネルの**ヒット数**、**長さ**、**回転**と同じように、指定した数のヒットをパターン上にできるだけ均等に並べ、回転させます |
| `transform_pattern` | パネルの**編集**バーと同じ操作です。逆順、反転、ミラー、倍に、半分に、ランダム、クリア、埋める |
| `set_sequencer` | テンポ、サイズ、レート、再生方向、ループ、スケールなど、シーケンサーの設定 |
| `set_modulations` | 歯車と同じように、設定を CC に割り当て、ステップのエンベロープで[モジュレーション](/docs/modulation)できるようにします |
| `step_menu` | ステップを右クリックしたときの操作です。コピー、貼り付け、前後への挿入、クリア、削除 |
| `play`、`pause`、`stop` | トランスポート |
| `set_recording` | **録音**ボタンと、録音先のステップ |
| `set_actions` | [ホールド、同期、フリップ、移調](/docs/actions) |
| `select_step` | ステップをクリックしたときの動作です。表示する、鳴らす、次に再生する |
| `undo`、`redo` | **編集 → 元に戻す**と**やり直す** |
| `clear_sequence` | ステップを空にして、ボイスをリセットします |

ステップ、ボイス、ドットには、PUNCHER の表示と同じく 1 から番号が付きます。ノートには名前が付き、C4 が中央のドです。ボイスのドットがプリセットまたはユークリッドリズムである場合は、**プリセット**パネルと同じように、ツールがその横に何であるかを示します。

## あなたに残されること {#limits}

エージェントは、ファイルの保存、読み込み、書き出しはできません。ファイルダイアログでのあなたのクリックが必要だからです。**設定**（MIDI の出力と入力、テーマ、SoundFont）も変更できません。録音を始めることはできますが、録音に演奏を入力できるのはあなただけです。

また、ブラウザーは、ページをクリックするかキーを押すまでオーディオを開始しません。エージェントの呼び出しは、これに数えられません。内蔵シンセが無音のときは、PUNCHER のどこかを一度クリックしてください。`play` と `get_sequence` は、何も聞こえない状態であることをエージェントに伝えます。

## 元に戻す操作と安全性 {#undo}

- **リクエストごとに、元に戻す操作は 1 回分です。**1 回の呼び出しでどれだけ変更されても、**編集 → 元に戻す**（Ctrl + Z）で一度に戻せます。何も変更しない呼び出しは、履歴に残りません。
- **すべて行うか、何も行わないか。**リクエストの一部でも実行できない場合は、何も変更されず、エージェントには直すべき点が伝えられます。
- **反映される様子が見えます。**エージェントが最初に編集したステップやボイスが選択されるので、変更が目に入ります。
- **パッチはブラウザーの中に残ります。**ツールは、ページで開いているパッチに対して動きます。エージェントが見るのは呼び出しの戻り値だけで、多くは `get_sequence` を通して得られます。PUNCHER の使用統計に記録されるのは、どのツールが呼ばれたかだけです。パッチ名やファイル名は開いたファイルに由来することがあるので、エージェントには、それを信頼できない内容として扱うよう伝えています。

## 有効にする {#turn-on}

[punchermidi.app](https://www.punchermidi.app/edit/) では、**Chrome 149 以降**を使ってください。PUNCHER は Chrome の WebMCP の[オリジントライアル](https://developer.chrome.com/docs/web-platform/origin-trials)に参加していて、このサイトでは設定なしで API が有効になります。トライアルは 2027 年 3 月まで続きます。

自分のコンピューターや別のアドレスで PUNCHER を動かす場合は、代わりに Chrome のテスト用フラグが必要です。

1. `chrome://flags/#enable-webmcp-testing` を開きます。
2. **WebMCP for testing** を **Enabled** にして、Chrome を再起動します。

ほかのブラウザーや、Chromium ベースのほかのアプリは、まだ WebMCP に対応していません。それらでは PUNCHER はツールを提供せず、ほかには何も変わりません。

## 試してみる {#try-it}

ツールを手早く確かめるには、Chrome の拡張機能 **Model Context Tool Inspector** を使うのが近道です。

1. [Chrome ウェブストア](https://chromewebstore.google.com/detail/gbpdfapgefenggkahomfgkhfehlcenpd)からインストールします。
2. [エディター](https://www.punchermidi.app/edit/)を開き、拡張機能のアイコンをクリックしてサイドパネルを開きます。PUNCHER のツールが、それぞれの入力とともに一覧表示されます。
3. `get_sequence` を選び、`{}` を入力して実行します。現在のパッチが返ってきます。
4. `set_sequencer` を選び、`{ "tempo": 96, "scale": "A minor" }` を実行します。グリッドの上のシーケンサーの設定がすぐに追従し、**編集 → 元に戻す**で元に戻せます。

そのうえで、エージェントに音楽的なお願いをしてみましょう。たとえば *「A マイナーで 4 コードのループを作って、ボイス 1 にベース、ボイス 2 にアルペジオを入れて、再生して。」* のような依頼です。優れたエージェントは、まずシーケンスを読み取り、いくつか呼び出しを行ってから、結果を再生します。

## ツールが表示されないとき {#troubleshooting}

- Google Chrome 149 以降を使っていて、ほかのブラウザーではないことを確認します。
- **Ctrl + Shift + R** でエディターを再読み込みします。
- DevTools で **Application → Frames → top** を開きます。**Origin Trials** の下に、Chrome が PUNCHER の WebMCP 用トークンを受け付けたかどうかと、受け付けなかった場合はその理由が表示されます。
- punchermidi.app 以外（自分のコンピューターを含む）では、[有効にする](/docs/webmcp#turn-on)で説明したフラグをオンにします。

## さらに詳しく {#learn-more}

- [WebMCP 仕様](https://webmachinelearning.github.io/webmcp/)、W3C Web Machine Learning Community Group の草案
- [GitHub の WebMCP](https://github.com/webmachinelearning/webmcp)、解説、issue、提案
- [WebMCP early preview](https://developer.chrome.com/blog/webmcp-epp)、Chrome による発表と、ドキュメントやデモの登録案内
- [オリジントライアル](https://developer.chrome.com/docs/web-platform/origin-trials)、Chrome が新機能を実際のサイトで試す仕組み
- [Model Context Tool Inspector](https://github.com/beaufortfrancois/model-context-tool-inspector)、拡張機能のソースと手順
- [Model Context Protocol](https://modelcontextprotocol.io/)、WebMCP のモデルになったプロトコル
