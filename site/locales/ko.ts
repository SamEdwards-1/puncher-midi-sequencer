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
    mainNavigation: "주 탐색",
    skipToContent: "본문으로 건너뛰기",
    home: "PUNCHER 지원 홈",
    fieldGuide: "사용 가이드",
    search: "문서 검색",
    support: "지원",
    launchApp: "앱 실행",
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
  },
  guide: {
    onThisPage: "이 페이지의 내용",
    pageContents: "페이지 목차",
    referenceTable: (section: string) => `${section} 참조 표`,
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
    title: ["첫 MIDI", "시퀀스", "만들기"],
    description:
      "코드를 입력하고 내장 신스로 들어 보세요. 한 스텝에서 베이스와 아르페지오를 함께 연주할 수 있습니다.",
    firstSequence: "첫 시퀀스 만들기",
    startHere: "여기서 시작",
    workspace: "작업 공간",
    steps: "01—64 스텝",
    frameTitle: "PUNCHER / MIDI 스텝 시퀀서",
    heroCaption:
      "16스텝 그리드, 시퀀서 설정, 스텝 편집기, 피아노 롤 위의 보이스 레인 네 개가 보이고 보이스 1이 도트에서 열려 있는 PUNCHER 화면.",
    // after the big "04" and "01"
    independentVoices: "독립된 보이스",
    sharedSequence: "공유 시퀀스",
    startEyebrow: "시작하기",
    startTitle: "PUNCHER 기본 사용법",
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
    deepEyebrow: "패턴과 모듈레이션",
    deepTitle: "보이스로 코드 연주하기",
    // two lines
    deepAside: [
      "한 스텝에 최대 네 음을 넣을 수 있습니다.",
      "각 보이스는 한 번에 한 음씩 연주합니다.",
    ],
    voicesAlt:
      "보이스 1이 피아노 롤 전체 너비로 펼쳐져 패턴 도트, 보이스 설정, 도트 옵션이 표시됩니다",
    voicesEyebrow: "리듬 / 노트 선택",
    voicesTitle: "베이스와 아르페지오 겹치기",
    voicesText:
      "보이스 1은 가장 낮은 음을 반복하고 보이스 2는 코드의 음을 낮은 음부터 차례로 연주하도록 설정하세요.",
    voicesLink: "보이스 이해하기",
    modulationAlt:
      "보이스 1의 게이트를 16가지 값으로 변화시키는 계단형 MIDI CC 엔벨로프",
    modulationEyebrow: "컨트롤 / 움직임",
    modulationTitle: "음 길이 바꾸기",
    modulationText:
      "게이트 옆의 톱니바퀴를 열고 엔벌로프를 그리세요. 선이 높을수록 음이 길게 이어집니다.",
    modulationLink: "모듈레이션 다루기",
    references: "유용한 참고 자료",
    exportTitle: "시퀀스 내보내기",
    exportText: "MIDI, WAV, MP3 내보내기",
    jumpsTitle: "경로 바꾸기",
    jumpsText: "반복, 우회, 그리고 확률",
    shortcutsTitle: "키보드 단축키",
    shortcutsText: "키보드 단축키 모음",
    helpEyebrow: "소리가 이상할 때",
    helpTitle: "소리가 들리지 않나요?",
    helpText: "켜진 보이스와 MIDI 출력 경로를 확인하세요.",
    troubleshooting: "문제 해결",
  },
}

export default ko
