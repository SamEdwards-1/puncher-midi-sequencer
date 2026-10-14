---
title: MIDI 연결하기
group: 시작하기
description: 보이스를 악기로 보내고, 키보드로 녹음하거나, PUNCHER의 내장 사운드를 사용하세요.
order: 4
---

## 내장 신스 사용하기 {#built-in-synth}

**설정 → MIDI → 출력**에서 **내장 신스**를 체크하세요. 보이스를 선택하면 그 보이스의 General MIDI 악기를 고를 수 있습니다. 외부 MIDI 포트는 필요 없습니다.

**설정 → SoundFont**에서 **SF2, SF3, DLS** 파일을 추가할 수 있습니다. 선택한 SoundFont는 실시간 신스 재생과 오디오 렌더링 모두에 쓰입니다. SoundFont는 브라우저에 저장됩니다.

![내장 신스와 오디오 렌더러가 사용할 SoundFont를 고릅니다.](/screenshots/settings-soundfont.png)

## 다른 악기로 MIDI 보내기 {#external-output}

1. MIDI 하드웨어를 연결하거나, 다른 앱으로 보낼 가상 MIDI 포트를 만드세요. Windows에서는 [loopMIDI](#loopmidi)를, Mac에서는 [IAC 드라이버](#macos)를 사용합니다.
2. DAW나 악기에서 그 포트를 입력으로 켜세요. 필요하면 받는 트랙을 녹음 대기 상태로 두거나 모니터링을 켜세요.
3. PUNCHER의 **설정 → MIDI → 출력**에서 같은 포트를 체크하세요.
4. 받는 쪽 악기를 보이스의 MIDI 채널에 맞추세요. 보이스마다 채널이 다릅니다.

체크한 출력은 시퀀스 전체를 받습니다. **보이스 출력**을 사용하면 개별 보이스를 추가 포트로 보낼 수 있습니다. 보이스를 완전히 분리하려면 공용 출력은 체크하지 말고 보이스마다 포트를 지정하세요. 스텝 CC와 클럭은 체크한 공용 출력으로만 갑니다.

![공용 출력은 모든 보이스를 전달합니다. 보이스 출력은 개별 경로를 추가합니다.](/screenshots/settings-midi.png)

## Windows: loopMIDI로 가상 포트 만들기 {#loopmidi}

Windows에는 앱 사이에 MIDI를 주고받는 기본 기능이 없습니다. Tobias Erichsen이 만든 무료 유틸리티 [loopMIDI](https://www.tobias-erichsen.de/software/loopmidi.html)는 어떤 앱이든 보내고 받을 수 있는 가상 MIDI 포트를 만듭니다.

1. loopMIDI를 다운로드해 설치한 다음 실행하세요.
2. `PUNCHER out`처럼 포트 이름을 입력하고 **+** 버튼을 누르세요.
3. PUNCHER를 새로 고치거나 **설정 → MIDI**를 다시 여세요. 포트가 **출력**과 **입력** 아래에 나타납니다.
4. PUNCHER에서 **출력** 아래의 그 포트를 체크하고, DAW에서는 MIDI 입력으로 선택하세요.

loopMIDI가 실행 중이어야 포트가 존재합니다. 자주 사용한다면 Windows와 함께 시작하는 옵션을 켜 두세요.

## macOS: 오디오 MIDI 설정 {#macos}

Mac에서는 **응용 프로그램 → 유틸리티**에 있는 **오디오 MIDI 설정**에서 MIDI 장치를 관리합니다. **윈도우 → MIDI 스튜디오 보기**를 선택하면 연결된 장치를 볼 수 있습니다. Apple 가이드에서 [MIDI 장치를 설정하는 방법](https://support.apple.com/guide/audio-midi-setup/set-up-midi-devices-ams875bae1e0/mac)을 알아보세요.

같은 Mac의 다른 앱으로 MIDI를 보내려면 내장된 **IAC 드라이버**를 사용하세요.

1. MIDI 스튜디오에서 **IAC 드라이버**를 더블클릭하세요.
2. **장비가 온라인 상태임**을 체크하세요. 경로를 따로 나누고 싶으면 **+** 버튼으로 포트를 더 추가하세요.
3. PUNCHER를 새로 고치세요. **설정 → MIDI**의 **출력**과 **입력** 아래에 IAC 포트가 나타납니다.

## Safari {#safari}

Safari는 Web MIDI를 지원하지 않습니다. Safari에서 MIDI 장치를 사용하려면 서드파티 [Safari WebMIDI 확장 프로그램](https://triglavmodular.hu/mods/safari-webmidi/)을 설치하고 이 사이트에서 허용하세요. 확장 프로그램이 없으면 내장 신스만 사용할 수 있습니다. Edge, Chrome, Opera, Firefox는 Web MIDI를 직접 지원합니다. [브라우저 지원](/docs/introduction#browser-support)을 참고하세요.

## 노트와 컨트롤러 받기 {#midi-input}

**입력** 아래에서 키보드를 체크하세요. 입력은 여러 개 켤 수 있습니다. **입력 필터**에서 채널, 노트 범위, 조옮김, CC를 선택하세요. 그런 다음 [연주 녹음하기](/docs/recording)를 따라 하세요.

브라우저가 접근을 차단하면 브라우저의 사이트 권한에서 MIDI 장치를 허용한 다음 PUNCHER에서 **다시 시도**를 누르세요.

## MIDI 클럭 {#clock}

PUNCHER는 체크한 모든 출력으로 MIDI 클럭과 시작·정지 메시지를 보낼 수 있습니다. 일시 정지하면 정지 메시지를, 이어서 재생하면 계속(Continue) 메시지를 보냅니다. 클럭은 한 박에 24틱을 보냅니다. **설정 → MIDI**에서 끌 수 있습니다.

또한 켜 둔 입력으로 들어오는 클럭의 **템포**를 따를 수도 있습니다. 들어오는 시작·정지 메시지는 무시되므로, PUNCHER의 트랜스포트는 계속 직접 조작합니다.
