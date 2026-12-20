---
title: 连接 MIDI
group: 入门
description: 把声部路由到乐器、录制键盘，或使用 PUNCHER 的内置音源。
order: 4
---

## 使用内置合成器 {#built-in-synth}

在「**设置 → MIDI → 输出**」中勾选**内置合成器**。选择一个声部即可为它选择 General MIDI 乐器。不需要外部 MIDI 端口。

在「**设置 → SoundFont**」中，你可以添加 **SF2、SF3 或 DLS** 文件。选定的 SoundFont 同时用于实时合成器播放和音频渲染。SoundFont 保存在浏览器中。

![选择内置合成器和音频渲染器使用的 SoundFont。](/screenshots/settings-soundfont.png)

## 向其他乐器发送 MIDI {#external-output}

1. 连接你的 MIDI 硬件，或为其他应用创建一个虚拟 MIDI 端口：在 Windows 上用 [loopMIDI](#loopmidi)，在 Mac 上用 [IAC 驱动程序](#macos)。
2. 在你的 DAW 或乐器中，将该端口启用为输入。根据需要让接收轨道进入录音待命或监听状态。
3. 在 PUNCHER 中，在「**设置 → MIDI → 输出**」下勾选同一个端口。
4. 让接收端的乐器与各声部的 MIDI 通道对应。每个声部使用不同的通道。

勾选的输出会接收整个音序。**声部输出**可以把单个声部发送到额外的端口。要把声部完全分开，请不要勾选共享输出，并为每个声部分配一个端口。步 CC 和时钟只会发送到共享的、已勾选的输出。

![共享输出承载所有声部。声部输出添加单独的路由。](/screenshots/settings-midi.png)

## Windows：使用 loopMIDI 创建虚拟端口 {#loopmidi}

Windows 没有内置在应用之间传递 MIDI 的方式。[loopMIDI](https://www.tobias-erichsen.de/software/loopmidi.html) 是 Tobias Erichsen 开发的免费工具，可以创建虚拟 MIDI 端口，任何应用都可以向其发送或从中接收。

1. 下载并安装 loopMIDI，然后打开它。
2. 为端口输入一个名称，例如 `PUNCHER out`，然后按 **+**。
3. 重新加载 PUNCHER，或重新打开「**设置 → MIDI**」。该端口会出现在**输出**和**输入**下。
4. 在 PUNCHER 的**输出**下勾选它，并在 DAW 中把它选为 MIDI 输入。

loopMIDI 必须保持运行，它的端口才会存在。如果经常使用，可以打开它随 Windows 启动的选项。

## macOS：音频 MIDI 设置 {#macos}

Mac 在「**音频 MIDI 设置**」中管理 MIDI 设备，它位于「**应用程序 → 实用工具**」中。选择「**窗口 → 显示 MIDI 工作室**」即可查看已连接的设备。Apple 的指南介绍了如何[设置 MIDI 设备](https://support.apple.com/guide/audio-midi-setup/set-up-midi-devices-ams875bae1e0/mac)。

要把 MIDI 发送到同一台 Mac 上的其他应用，请使用内置的 **IAC 驱动程序**：

1. 在 MIDI 工作室中，双击 **IAC 驱动程序**。
2. 勾选**设备在线**。如果需要单独的路由，可以用 **+** 添加更多端口。
3. 重新加载 PUNCHER。IAC 端口会出现在「**设置 → MIDI**」的**输出**和**输入**下。

## Safari {#safari}

Safari 不支持 Web MIDI。要在 Safari 中使用 MIDI 设备，请安装第三方的 [Safari WebMIDI 扩展](https://triglavmodular.hu/mods/safari-webmidi/)，并允许它在本网站上运行。没有它，就只能使用内置合成器。Edge、Chrome、Opera 和 Firefox 直接支持 Web MIDI；参见[浏览器支持](/docs/introduction#browser-support)。

## 接收音符和控制器 {#midi-input}

在**输入**下勾选你的键盘。你可以启用多个输入。使用**输入过滤**选择通道、音符范围、移调和 CC。然后按照[录制演奏](/docs/recording)操作。

如果浏览器阻止了访问，请在该网站的浏览器权限中允许 MIDI 设备，然后在 PUNCHER 中按**重试**。

## MIDI 时钟 {#clock}

PUNCHER 可以向每个已勾选的输出发送 MIDI 时钟、开始和停止消息。暂停时发送停止，继续播放时发送继续。时钟每拍发送 24 个脉冲。你可以在「**设置 → MIDI**」中关闭此功能。

它还可以跟随已启用输入上收到的时钟的**速度**。传入的开始和停止消息会被忽略：PUNCHER 的走带仍由你控制。
