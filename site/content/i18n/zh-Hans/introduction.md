---
title: 简介
group: 入门
description: PUNCHER 是什么、如何演奏，以及哪些浏览器可以运行它。
order: 1
---

## PUNCHER 是什么 {#what-it-is}

PUNCHER 是一款在浏览器中运行的 MIDI 步进音序器。无需安装：打开网页就能开始输入音符。在你保存工程或导出 MIDI 文件之前，你的作品会一直留在浏览器中。

音序器在最多 64 步的网格中行进，每一步可容纳一个最多四个音符的和弦。四个**声部**读取当前步，并以各自的方式演奏它：每个声部都有自己的节奏型、步速、音符规则和乐器。同一个和弦可以同时变成低音线、琶音和铺底长音。

条件跳转会在播放时改变穿过网格的路线。力度和 CC 包络塑造每一步，而调制让某一步的包络可以改变声部和音序器的设置。

## 可以用什么来演奏 {#sound}

PUNCHER 有一个**内置合成器**，可以用 SoundFont 播放 General MIDI 乐器，所以不需要任何 MIDI 硬件就能听到音序。它也可以把 MIDI 发送到 DAW、硬件合成器或其他应用，并从 MIDI 键盘录制。参见[连接 MIDI](/docs/midi)。

## 浏览器支持 {#browser-support}

PUNCHER 通过 **Web MIDI** 访问 MIDI 设备。以下浏览器支持它：

| 浏览器 | 版本 |
| --- | --- |
| Microsoft Edge | 79 或更高 |
| Google Chrome | 43 或更高 |
| Opera | 30 或更高 |
| Mozilla Firefox | 108 或更高 |

PUNCHER 首次请求使用 MIDI 时，浏览器会征求你的许可。Firefox 会要求你添加一个网站权限附加组件。

Safari 本身没有 Web MIDI，需要安装[第三方扩展](https://triglavmodular.hu/mods/safari-webmidi/)。参见 [Safari](/docs/midi#safari)。

在不支持 Web MIDI 的浏览器中，PUNCHER 打开时会显示警告。内置合成器仍可播放，但无法访问 MIDI 端口和键盘。
