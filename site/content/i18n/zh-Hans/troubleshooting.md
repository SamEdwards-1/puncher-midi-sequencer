---
title: 故障排除
group: 参考
description: 声音不对时，检查信号路径、录制过滤和播放规则。
order: 17
---

## 没有声音 {#no-sound}

1. 阅读左下提示，若为避开控件可能移到左上。
2. **设置 → MIDI → 输出**启用内置合成器或目标端口。
3. 等SoundFont加载后播放。
4. 检查声部启用、有活动圆点、步内有音符且力度不为零。

## 找不到我的 MIDI 设备 {#missing-midi}

先连接设备或启动虚拟端口工具，再检查「**设置 → MIDI**」。在浏览器的网站权限中允许 MIDI 访问。如果 PUNCHER 报告访问被阻止，请在更改该权限后点击**重试**。

请使用[支持 Web MIDI](/docs/introduction#browser-support) 的浏览器。Safari 需要安装[扩展](/docs/midi#safari)。浏览器无法为你创建虚拟 MIDI 端口：在 Windows 上请使用 [loopMIDI](/docs/midi#loopmidi)，在 Mac 上请使用 [IAC 驱动程序](/docs/midi#macos)。

## 在 Windows 上 MIDI 不再传到其他应用 {#midi-stopped-windows}

如果原本正常的端口没有了信号,而发送方应用仍在播放、loopMIDI 的计数也在增加,问题可能出在 Windows,而不是这两个应用。请重启 Windows MIDI 服务:

1. 关闭音乐应用。
2. 以管理员身份打开 PowerShell 并运行:

   ```powershell
   Restart-Service midisrv
   ```

3. 重新打开应用;如果端口丢失,请重新选择。

在没有加载 PUNCHER 时也出现过这种情况,原因尚不清楚。尝试时重启恢复了 MIDI,但这不是长久的解决办法:MIDI 后来再次中断,又自行恢复。在怀疑路由之前,请先用其他应用检查端口。

## 录音不前进 {#recording}

达到**每步音符数**才前进。重复同一键不增加位置。检查输入过滤与音阶是否拒绝或合并音符；要每步更少音，请降低此值。

## 节奏在步之间发生变化 {#unexpected-rhythm}

声部节奏型通常会跨越步的切换持续进行。启用**同步声部**可以让它们在每一步重新开始。播放出现变化时，请检查点的概率和条件、跳转规则以及调制。

如果音序停在一步上，请检查**保持**动作、「锁定」以及所有「保持」包络。在步结束时仍为「开」的「保持」包络会让该步不断重复。
