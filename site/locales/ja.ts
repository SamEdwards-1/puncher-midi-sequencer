import type { SiteStrings } from "./en"

// Japanese
const ja: SiteStrings = {
  meta: {
    title: "PUNCHER — サポートとドキュメント",
    // "%s" is the guide's title
    titleTemplate: "%s · PUNCHER サポート",
    description:
      "ブラウザーで動く MIDI ステップシーケンサー、PUNCHER の使い方。独立したボイス、条件付きジャンプ、モジュレーション、録音、書き出しのガイドです。",
  },
  header: {
    mainNavigation: "メインナビゲーション",
    skipToContent: "本文へスキップ",
    home: "PUNCHER サポートのホーム",
    fieldGuide: "ガイド",
    search: "ドキュメントを検索",
    support: "サポート",
    launchApp: "アプリを開く",
    darkMode: "ダークモードに切り替え",
    lightMode: "ライトモードに切り替え",
    openMenu: "ドキュメントのメニューを開く",
    language: "言語",
    searchPlaceholder: "ステップ、ボイス、MIDI を検索…",
    closeSearch: "検索を閉じる",
    matchingGuides: (count: number) => `${count} 件のガイドが該当`,
    popularGuides: "よく読まれているガイド",
    noMatches: (query: string) =>
      `「${query}」に一致するガイドはありません。「MIDI」「ベロシティ」「書き出し」などで探してみてください。`,
    moveThroughResults: "結果を移動",
    close: "閉じる",
    menu: "ドキュメントのメニュー",
    documentation: "ドキュメント",
    closeMenu: "メニューを閉じる",
    findSomething: "キーワードで探す…",
  },
  navigation: {
    overview: "サポートの概要",
    backToMusic: "音楽づくりに戻る",
  },
  footer: {
    tagline: "ブラウザーで動く MIDI シーケンサー。",
    shortcuts: "ショートカット",
  },
  guide: {
    onThisPage: "このページの内容",
    pageContents: "ページの目次",
    referenceTable: (section: string) => `${section}の一覧表`,
    adjacentGuides: "前後のガイド",
    previous: "前へ",
    next: "次へ",
    supportAndDocs: "サポートとドキュメント",
    needAHand: "お困りですか？",
    signalPath: "まずは信号の経路から確かめましょう。",
    troubleshooting: "トラブルシューティング",
  },
  screenshot: {
    enlarge: (caption: string) => `スクリーンショットを拡大: ${caption}`,
    close: "スクリーンショットを閉じる",
  },
  home: {
    eyebrow: "PUNCHER / ドキュメント",
    title: ["はじめての", "MIDI", "シーケンス"],
    description:
      "コードを入力し、内蔵シンセで聴いてみましょう。同じステップで、ベースとアルペジオを別々のボイスに割り当てられます。",
    firstSequence: "最初のシーケンスを作る",
    startHere: "ここから",
    workspace: "ワークスペース",
    steps: "01—64 ステップ",
    frameTitle: "PUNCHER / MIDI ステップシーケンサー",
    heroCaption:
      "16ステップのグリッド、シーケンサー設定、ステップエディター、ピアノロール上の4つのボイスレーン。ボイス1のドットを開いた状態。",
    // after the big "04" and "01"
    independentVoices: "独立したボイス",
    sharedSequence: "共通のシーケンス",
    startEyebrow: "基本操作",
    startTitle: "音を出すには",
    lookAround: "ひととおり見てみる",
    cards: [
      {
        title: "接続する",
        text: "内蔵シンセで鳴らすか、DAW やハードウェアに MIDI を送ります。",
        label: "サウンドを設定する",
      },
      {
        title: "シーケンスを作る",
        text: "グリッドにノートを置きます。レートを決め、ルートを選び、ジャンプを加えましょう。",
        label: "ステップを使う",
      },
      {
        title: "演奏を形づくる",
        text: "ベロシティとコントローラーの変化を描きます。ステップごとにサウンドを動かしましょう。",
        label: "エンベロープを見る",
      },
    ],
    deepEyebrow: "パターンと変調",
    deepTitle: "コードの音をボイスに割り当てる",
    // two lines
    deepAside: [
      "1ステップに最大4音を入力できます。",
      "各ボイスはその中から1音ずつ鳴らします。",
    ],
    voicesAlt:
      "ボイス1をピアノロール全幅に展開し、パターンのドット、ボイス設定、ドットのオプションを表示",
    voicesEyebrow: "リズム / ノートの選択",
    voicesTitle: "ベースとアルペジオを重ねる",
    voicesText:
      "ボイス1で最低音を繰り返し、ボイス2でコードの音を低い順に鳴らします。",
    voicesLink: "ボイスを理解する",
    modulationAlt:
      "ボイス1のゲートを16種類の値で変化させるステップ型MIDI CCエンベロープ",
    modulationEyebrow: "コントロール / 動き",
    modulationTitle: "音の長さを変える",
    modulationText:
      "ゲートの歯車を開いてエンベロープを描きます。線が高いほど音が長く続きます。",
    modulationLink: "モジュレーションを使う",
    references: "便利なリファレンス",
    exportTitle: "シーケンスの書き出し",
    exportText: "MIDI、WAV、MP3 で書き出す",
    jumpsTitle: "ルートを変える",
    jumpsText: "繰り返し、寄り道、偶然",
    shortcutsTitle: "キーボードショートカット",
    shortcutsText: "キーボードのリファレンス",
    helpEyebrow: "音がおかしいときは",
    helpTitle: "音が出ないときは",
    helpText: "有効なボイスとMIDIの出力先を確認してください。",
    troubleshooting: "トラブルシューティング",
  },
}

export default ja
