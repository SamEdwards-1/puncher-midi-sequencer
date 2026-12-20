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
    skipToContent: "本文へスキップ",
    home: "PUNCHER サポートのホーム",
    fieldGuide: "ガイド",
    search: "ドキュメントを検索",
    support: "サポート",
    launchApp: "アプリを開く",
    github: "GitHub の PUNCHER",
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
    reportIssue: "問題を報告",
  },
  guide: {
    onThisPage: "このページの内容",
    pageContents: "ページの目次",
    referenceTable: (section: string) => `${section}の一覧表`,
    somethingMissing: "足りない点やわかりにくい点はありましたか？",
    suggestImprovement: "改善を提案する",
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
    // the headline's three lines: "A few notes." / "Four ways" / "to play."
    title: ["いくつかの音。", "鳴らし方は", "4 通り。"],
    description:
      "シーケンサーに慣れましょう。パターンを組み、ボイスごとにリズムを与えて、次のステップがどこへ向かうかを確かめてください。",
    firstSequence: "最初のシーケンスを作る",
    startHere: "ここから",
    workspace: "ワークスペース",
    steps: "01—64 ステップ",
    frameTitle: "PUNCHER / MIDI ステップシーケンサー",
    heroCaption:
      "16 ステップのグリッド、シーケンサーの設定、ステップエディター、ピアノロールの上の 4 つのボイスのレーンを表示した PUNCHER。ボイス 1 はドットの 1 つで開いています。",
    // after the big "04" and "01"
    independentVoices: "独立したボイス",
    sharedSequence: "共通のシーケンス",
    startEyebrow: "最初の音から完成したパッチまで",
    startTitle: "出発点を見つけましょう。",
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
    deepEyebrow: "その奥にあるもの",
    deepTitle: "ひと味違うシーケンス。",
    // two lines
    deepAside: ["ステップはノートを持つだけ。", "その先はボイス次第です。"],
    voicesAlt:
      "番号付きのドット 2 行として開いたボイス 1 と、その下の、それぞれ独自のリズムを持つほかの 3 つのボイスのパターンのレーン",
    voicesEyebrow: "リズム / ノートの選択",
    voicesTitle: "1 つのコード、4 つの視点。",
    voicesText:
      "各ボイスは、現在のステップを自分のレートで読み取ります。1 つのコードが、ベースライン、アルペジオ、メロディーになり、重なっては離れていきます。",
    voicesLink: "ボイスを理解する",
    modulationAlt:
      "ボイス 1 のゲートをモジュレーションする MIDI CC エンベロープ",
    modulationEyebrow: "コントロール / 動き",
    modulationTitle: "MIDI CC オートメーションに完全対応。",
    modulationText:
      "エンベロープを描いて編集し、シーケンサーの設定をモジュレーションできます。任意の CC エンベロープを作って、MIDI の送信先へ一緒に送ることもできます。",
    modulationLink: "モジュレーションを使う",
    references: "便利なリファレンス",
    exportTitle: "持ち出す",
    exportText: "MIDI、WAV、MP3 で書き出す",
    jumpsTitle: "ルートを変える",
    jumpsText: "繰り返し、寄り道、偶然",
    shortcutsTitle: "手を止めずに",
    shortcutsText: "キーボードのリファレンス",
    helpEyebrow: "音がおかしいときは",
    helpTitle: "演奏できるようにしましょう。",
    helpText:
      "信号の経路を確かめ、見落としている設定を探すか、問題を報告してください。",
    troubleshooting: "トラブルシューティング",
    githubIssues: "GitHub の Issues",
  },
}

export default ja
