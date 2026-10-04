---
title: 소개
group: 시작하기
description: PUNCHER가 무엇인지, 어떻게 연주하는지, 어떤 브라우저에서 실행되는지 알아봅니다.
order: 1
---

## PUNCHER란 {#what-it-is}

PUNCHER는 브라우저에서 실행되는 MIDI 스텝 시퀀서입니다. 따로 설치할 것이 없습니다. 페이지를 열고 바로 노트를 입력하세요. 작업 내용은 패치를 저장하거나 MIDI 파일로 내보내기 전까지 브라우저에 남아 있습니다.

시퀀서는 최대 64개 스텝으로 된 그리드를 따라 진행하며, 각 스텝에는 최대 네 음으로 된 코드가 하나씩 들어갑니다. 네 개의 **보이스**가 현재 스텝을 읽고 저마다의 방식으로 연주합니다. 보이스마다 리듬 패턴, 레이트, 노트 규칙, 악기가 따로 있습니다. 코드 하나가 동시에 베이스 라인, 아르페지오, 패드가 될 수 있습니다.

조건부 점프는 재생 중에 그리드를 지나는 경로를 바꿉니다. 벨로시티와 CC 엔벨로프는 각 스텝을 다듬고, 모듈레이션을 사용하면 스텝의 엔벨로프로 보이스와 시퀀서의 설정을 바꿀 수 있습니다.

## 무엇으로 소리를 내나요 {#sound}

PUNCHER에는 SoundFont로 General MIDI 악기를 연주하는 **내장 신스**가 있어서, MIDI 하드웨어 없이도 시퀀스를 들을 수 있습니다. DAW, 하드웨어 신스, 다른 앱으로 MIDI를 보낼 수도 있고, MIDI 키보드로 녹음할 수도 있습니다. [MIDI 연결하기](/docs/midi)를 참고하세요.

## 브라우저 지원 {#browser-support}

PUNCHER는 **Web MIDI**를 통해 MIDI 장치에 접근합니다. 다음 브라우저가 Web MIDI를 지원합니다.

| 브라우저 | 버전 |
| --- | --- |
| Microsoft Edge | 79 이상 |
| Google Chrome | 43 이상 |
| Opera | 30 이상 |
| Mozilla Firefox | 108 이상 |

PUNCHER가 처음 MIDI를 요청하면 브라우저가 권한을 묻습니다. Firefox에서는 사이트 권한 부가 기능을 추가하라는 안내가 나옵니다.

Safari에는 자체 Web MIDI가 없어서 [서드파티 확장 프로그램](https://triglavmodular.hu/mods/safari-webmidi/)이 필요합니다. [Safari](/docs/midi#safari)를 참고하세요.

Web MIDI가 없는 브라우저에서는 PUNCHER를 열 때 경고가 표시됩니다. 내장 신스는 그대로 소리를 내지만, MIDI 포트와 키보드에는 연결할 수 없습니다.
