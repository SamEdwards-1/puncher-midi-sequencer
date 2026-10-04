import type { SiteStrings } from "./en"

// Simplified Chinese
const zhHans: SiteStrings = {
  meta: {
    title: "PUNCHER — 支持与文档",
    // "%s" is the guide's title
    titleTemplate: "%s · PUNCHER 支持",
    description:
      "学习使用浏览器 MIDI 步进音序器 PUNCHER。指南涵盖独立声部、条件跳转、调制、录制和导出。",
  },
  header: {
    skipToContent: "跳到正文",
    home: "PUNCHER 支持首页",
    fieldGuide: "使用指南",
    search: "搜索文档",
    support: "支持",
    launchApp: "打开应用",
    github: "GitHub 上的 PUNCHER",
    darkMode: "切换到深色模式",
    lightMode: "切换到浅色模式",
    openMenu: "打开文档菜单",
    language: "语言",
    searchPlaceholder: "搜索步、声部、MIDI…",
    closeSearch: "关闭搜索",
    matchingGuides: (count: number) => `${count} 篇匹配的指南`,
    popularGuides: "热门指南",
    noMatches: (query: string) =>
      `没有与“${query}”匹配的指南。试试“MIDI”“力度”或“导出”。`,
    moveThroughResults: "在结果间移动",
    close: "关闭",
    menu: "文档菜单",
    documentation: "文档",
    closeMenu: "关闭菜单",
    findSomething: "查找具体内容…",
  },
  navigation: {
    overview: "支持概览",
    backToMusic: "回到音乐创作",
  },
  footer: {
    tagline: "一款浏览器 MIDI 音序器。",
    shortcuts: "快捷键",
    reportIssue: "报告问题",
  },
  guide: {
    onThisPage: "本页内容",
    pageContents: "页面目录",
    referenceTable: (section: string) => `参考表：${section}`,
    somethingMissing: "有遗漏或不清楚的地方？",
    suggestImprovement: "提出改进建议",
    adjacentGuides: "相邻指南",
    previous: "上一篇",
    next: "下一篇",
    supportAndDocs: "支持与文档",
    needAHand: "需要帮助？",
    signalPath: "先从信号路径查起。",
    troubleshooting: "故障排除",
  },
  screenshot: {
    enlarge: (caption: string) => `放大截图：${caption}`,
    close: "关闭截图",
  },
  home: {
    eyebrow: "PUNCHER / 文档",
    // the headline's three lines: "A few notes." / "Four ways" / "to play."
    title: ["几个音符。", "四种", "玩法。"],
    description:
      "认识你的音序器。编排一段乐句，给每个声部各自的节奏，看看下一步会把你带向何方。",
    firstSequence: "制作你的第一个音序",
    startHere: "从这里开始",
    workspace: "工作区",
    steps: "01—64 步",
    frameTitle: "PUNCHER / MIDI 步进音序器",
    heroCaption:
      "PUNCHER 的 64 步网格、音序器设置、步编辑器和四个声部的节奏型。",
    // after the big "04" and "01"
    independentVoices: "独立声部",
    sharedSequence: "共享音序",
    startEyebrow: "从第一个音符到完成的工程",
    startTitle: "找到你的起点。",
    lookAround: "四处看看",
    cards: [
      {
        title: "连接设备",
        text: "用内置合成器试听，或把 MIDI 发送到你的 DAW 和硬件。",
        label: "设置声音",
      },
      {
        title: "构建音序",
        text: "把音符放进网格。设定步速，选择路线，再加一个跳转。",
        label: "了解步的用法",
      },
      {
        title: "塑造演奏",
        text: "绘制力度和控制器变化，让每一步都改变声音。",
        label: "探索包络",
      },
    ],
    deepEyebrow: "表层之下",
    deepTitle: "一种不一样的音序。",
    // two lines
    deepAside: ["步承载音符。", "接下来怎么演奏，由声部决定。"],
    voicesAlt: "四行彩色的声部节奏型，各有独立的节奏",
    voicesEyebrow: "节奏 / 音符选择",
    voicesTitle: "一个和弦，四种视角。",
    voicesText:
      "每个声部都按自己的步速读取当前步。把一个和弦变成低音线、琶音和旋律，它们时而交汇，时而分离。",
    voicesLink: "了解声部",
    modulationAlt: "一个 MIDI CC 包络正在调制声部 1 的音符时值",
    modulationEyebrow: "控制 / 变化",
    modulationTitle: "支持完整的 MIDI CC 自动化。",
    modulationText:
      "绘制和编辑包络来调制音序器的设置。也可以创建任意 CC 包络，随 MIDI 路由一起发送。",
    modulationLink: "使用调制",
    references: "实用参考",
    exportTitle: "带走你的作品",
    exportText: "导出 MIDI、WAV 或 MP3",
    jumpsTitle: "改变路线",
    jumpsText: "重复、绕道与随机",
    shortcutsTitle: "双手不停",
    shortcutsText: "键盘快捷键参考",
    helpEyebrow: "声音不对劲时",
    helpTitle: "让你马上玩起来。",
    helpText: "检查信号路径，找出遗漏的设置，或报告问题。",
    troubleshooting: "故障排除",
    githubIssues: "GitHub 议题",
  },
}

export default zhHans
