import type { SiteStrings } from "./en"

// Korean
const ko: SiteStrings = {
  meta: {
    title: "PUNCHER — 지원 및 문서",
    // "%s" is the guide's title
    titleTemplate: "%s · PUNCHER 지원",
    description:
      "브라우저 MIDI 스텝 시퀀서 PUNCHER를 알아보세요. 독립된 보이스, 조건부 점프, 모듈레이션, 녹음, 내보내기 가이드를 제공합니다.",
  },
  header: {
    skipToContent: "본문으로 건너뛰기",
    home: "PUNCHER 지원 홈",
    fieldGuide: "사용 가이드",
    search: "문서 검색",
    support: "지원",
    launchApp: "앱 실행",
    github: "GitHub의 PUNCHER",
    darkMode: "다크 모드로 전환",
    lightMode: "라이트 모드로 전환",
    openMenu: "문서 메뉴 열기",
    language: "언어",
    searchPlaceholder: "스텝, 보이스, MIDI 검색…",
    closeSearch: "검색 닫기",
    // no particle after the number: the counter carries the sentence
    matchingGuides: (count: number) => `일치하는 가이드 ${count}개`,
    popularGuides: "인기 가이드",
    // the particle follows "검색어", not the query, whose last sound varies
    noMatches: (query: string) =>
      `“${query}” 검색어와 일치하는 가이드가 없습니다. “MIDI”, “벨로시티”, “내보내기”를 검색해 보세요.`,
    moveThroughResults: "결과 간 이동",
    close: "닫기",
    menu: "문서 메뉴",
    documentation: "문서",
    closeMenu: "메뉴 닫기",
    findSomething: "원하는 내용 찾기…",
  },
  navigation: {
    overview: "지원 개요",
    backToMusic: "음악 만들기로 돌아가기",
  },
  footer: {
    tagline: "브라우저 MIDI 시퀀서.",
    shortcuts: "단축키",
    reportIssue: "문제 신고",
  },
  guide: {
    onThisPage: "이 페이지의 내용",
    pageContents: "페이지 목차",
    referenceTable: (section: string) => `${section} 참조 표`,
    somethingMissing: "빠진 내용이나 불분명한 부분이 있나요?",
    suggestImprovement: "개선 제안하기",
    adjacentGuides: "이전 및 다음 가이드",
    previous: "이전",
    next: "다음",
    supportAndDocs: "지원 및 문서",
    needAHand: "도움이 필요하신가요?",
    signalPath: "신호 경로부터 확인하세요.",
    troubleshooting: "문제 해결",
  },
  screenshot: {
    enlarge: (caption: string) => `스크린샷 확대: ${caption}`,
    close: "스크린샷 닫기",
  },
  home: {
    eyebrow: "PUNCHER / 문서",
    // the headline's three lines: "A few notes." / "Four ways" / "to play."
    title: ["노트 몇 개.", "연주법은", "네 가지."],
    description:
      "시퀀서와 친해져 보세요. 패턴을 만들고, 보이스마다 고유한 리듬을 주고, 다음 스텝이 어디로 이어지는지 확인해 보세요.",
    firstSequence: "첫 시퀀스 만들기",
    startHere: "여기서 시작",
    workspace: "작업 공간",
    steps: "01—64 스텝",
    frameTitle: "PUNCHER / MIDI 스텝 시퀀서",
    heroCaption:
      "64스텝 그리드, 시퀀서 설정, 스텝 편집기, 보이스 패턴 네 개가 보이는 PUNCHER 화면.",
    // after the big "04" and "01"
    independentVoices: "독립된 보이스",
    sharedSequence: "공유 시퀀스",
    startEyebrow: "첫 노트부터 완성된 패치까지",
    startTitle: "시작점을 찾아보세요.",
    lookAround: "둘러보기",
    cards: [
      {
        title: "연결하기",
        text: "내장 신스로 듣거나 DAW와 하드웨어로 MIDI를 보내세요.",
        label: "사운드 설정하기",
      },
      {
        title: "시퀀스 만들기",
        text: "그리드에 노트를 넣으세요. 레이트를 정하고, 경로를 고르고, 점프를 추가하세요.",
        label: "스텝 다루기",
      },
      {
        title: "연주 다듬기",
        text: "벨로시티와 컨트롤러 변화를 그려 보세요. 스텝마다 사운드가 움직입니다.",
        label: "엔벨로프 살펴보기",
      },
    ],
    deepEyebrow: "한 꺼풀 아래",
    deepTitle: "조금 다른 시퀀스.",
    // two lines
    deepAside: ["노트는 스텝이 담습니다.", "그다음은 보이스의 몫입니다."],
    voicesAlt: "저마다 다른 리듬을 가진 색색의 보이스 패턴 네 줄",
    voicesEyebrow: "리듬 / 노트 선택",
    voicesTitle: "코드 하나, 네 가지 시선.",
    voicesText:
      "각 보이스는 현재 스텝을 저마다의 레이트로 읽습니다. 코드 하나를 서로 만났다 멀어지는 베이스 라인, 아르페지오, 멜로디로 바꿔 보세요.",
    voicesLink: "보이스 이해하기",
    modulationAlt: "보이스 1의 노트 길이를 모듈레이션하는 MIDI CC 엔벨로프",
    modulationEyebrow: "컨트롤 / 움직임",
    modulationTitle: "MIDI CC 오토메이션을 완벽하게 지원합니다.",
    modulationText:
      "엔벨로프를 그리고 편집해 시퀀서 설정을 모듈레이션하세요. MIDI 라우팅으로 함께 보낼 임의의 CC 엔벨로프를 만들 수도 있습니다.",
    modulationLink: "모듈레이션 다루기",
    references: "유용한 참고 자료",
    exportTitle: "결과물 가져가기",
    exportText: "MIDI, WAV, MP3 내보내기",
    jumpsTitle: "경로 바꾸기",
    jumpsText: "반복, 우회, 그리고 확률",
    shortcutsTitle: "손을 멈추지 마세요",
    shortcutsText: "키보드 단축키 모음",
    helpEyebrow: "소리가 이상할 때",
    helpTitle: "다시 연주할 수 있도록 도와드리겠습니다.",
    helpText: "신호 경로를 확인하고, 빠진 설정을 찾거나, 문제를 신고하세요.",
    troubleshooting: "문제 해결",
    githubIssues: "GitHub 이슈",
  },
}

export default ko
