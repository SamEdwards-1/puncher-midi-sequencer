---
title: AI 智能体（WebMCP）
group: AI 智能体
description: 通过 WebMCP，让浏览器中的 AI 智能体在你眼前读取并编辑音序。
order: 15
---

## 什么是 WebMCP {#what-it-is}

[WebMCP](https://webmachinelearning.github.io/webmcp/) 是一项拟议中的网络标准，让网页可以向浏览器中运行的 AI 智能体提供**工具**。每个工具都有名称、说明，以及对其所需输入的说明。智能体会找到页面的工具并调用它们，很像通过[模型上下文协议](https://modelcontextprotocol.io/)（Model Context Protocol）调用工具，只不过这些工具就运行在页面本身之中。

这意味着智能体处理的就是你眼前所见的内容：你打开的工程，在你自己的会话里，不涉及账号、服务器或上传。它所做的一切更改，都会随即出现在 PUNCHER 中。

WebMCP 是 W3C Web Machine Learning 社区组的一份草案。API 仍在变化，目前还没有浏览器对所有网站默认开启它。

## 智能体能做什么 {#tools}

PUNCHER 提供十九个工具。有了它们，智能体可以读取整个音序，并更改几乎所有你能手动更改的内容。

| 工具 | 作用 |
| --- | --- |
| `get_sequence` | 读取一切：设置、声部和节奏型、每个有内容的步、调制、走带状态和当前选择 |
| `set_steps` | 在任意数量的步上设置音符、移调、休止和跳过、[跳转](/docs/jumps)以及 [CC 包络](/docs/envelopes) |
| `set_voices` | 声部的设置、节奏型，以及各点的选项 |
| `list_rhythm_presets` | 列出声部**预设**面板中的命名节奏，附带每个节奏的分组、步速和点 |
| `apply_rhythm_preset` | 把一个命名节奏放到声部上，与在**预设**面板中选中它的效果相同 |
| `set_euclidean` | 把若干次击打尽可能均匀地分布在节奏型上，然后旋转，与面板的**击数**、**长度**和**旋转**相同 |
| `transform_pattern` | **编辑**栏的功能：倒序、反相、镜像、加倍、减半、随机、清空或填满 |
| `set_sequencer` | 速度、步数、步速、方向、循环、音阶，以及音序器的其余设置 |
| `set_modulations` | 像齿轮那样把设置绑定到 CC，让步的包络对它进行[调制](/docs/modulation) |
| `step_menu` | 右键单击一步提供的操作：复制、粘贴、在前或在后插入、清除、删除 |
| `play`、`pause`、`stop` | 走带控制 |
| `set_recording` | **录制**按钮，以及录制写入的步 |
| `set_actions` | [保持、同步、翻转和移调](/docs/actions) |
| `select_step` | 点击一步的效果：显示它、让它发声，或让它接下来播放 |
| `undo`、`redo` | **编辑 → 撤销**和**重做** |
| `clear_sequence` | 清空各步并重置声部 |

步、声部和点都从 1 开始编号，与 PUNCHER 的显示一致。音符用音名表示，C4 是中央 C。当声部的点是某个预设或欧几里得节奏时，工具会像**预设**面板那样，在旁边注明是哪一个。

## 哪些仍由你掌控 {#limits}

智能体不能保存、打开或导出文件，因为这些操作需要你在文件对话框中点击。它也不能更改**设置**：MIDI 输出和输入、主题以及 SoundFont。它可以开始录制，但只有你才能向其中弹奏。

浏览器也只会在你点击页面或按键之后才启动音频，智能体的调用不算数。如果内置合成器没有声音，请在 PUNCHER 的任意位置点击一次。`play` 和 `get_sequence` 会告诉智能体什么时候不会有声音。

## 撤销与安全 {#undo}

- **每个请求只占一条撤销记录。**无论一次调用改了多少内容，「**编辑 → 撤销**」（Ctrl + Z）都能一次全部撤回。没有改动任何东西的调用不会留下记录。
- **要么全做，要么不做。**如果请求的任何一部分无法完成，就不会改动任何内容，并告诉智能体该修正什么。
- **你能看到改动落地。**智能体编辑的第一个步或声部会被选中，所以改动就在视野之内。
- **工程留在你的浏览器里。**这些工具作用于页面中打开的工程。智能体只能看到它的调用所返回的内容，主要是通过 `get_sequence`，而 PUNCHER 的使用统计只记录调用了哪个工具。工程名和文件名可能来自你打开的任何文件，所以会告知智能体把它们当作不可信的内容。

## 开启它 {#turn-on}

在 [punchermidi.app](https://www.punchermidi.app/edit/) 上，请使用 **Chrome 149 或更高版本**。PUNCHER 参与了 Chrome 的 WebMCP [源试用（Origin Trial）](https://developer.chrome.com/docs/web-platform/origin-trials)，它会为本网站开启该 API，你不需要设置任何东西。试用期持续到 2027 年 3 月。

在你自己的电脑上或其他地址运行 PUNCHER 时，则需要 Chrome 的测试标志：

1. 打开 `chrome://flags/#enable-webmcp-testing`。
2. 把 **WebMCP for testing** 设为 **Enabled**，然后重启 Chrome。

其他浏览器，以及其他基于 Chromium 的应用，目前还不提供 WebMCP。在它们中，PUNCHER 不提供任何工具，其他一切照常。

## 试一试 {#try-it}

查看这些工具最快的方法，是使用 Chrome 的 **Model Context Tool Inspector** 扩展：

1. 从 [Chrome 应用商店](https://chromewebstore.google.com/detail/gbpdfapgefenggkahomfgkhfehlcenpd)安装它。
2. 打开[编辑器](https://www.punchermidi.app/edit/)，然后点击扩展图标打开它的侧边栏。侧边栏会列出 PUNCHER 的工具，以及每个工具所需的输入。
3. 选择 `get_sequence`，输入 `{}`，然后运行。当前的工程就会返回。
4. 选择 `set_sequencer`，运行 `{ "tempo": 96, "scale": "A minor" }`。网格上方音序器的设置会随即跟着变化，而「**编辑 → 撤销**」可以把它改回去。

然后可以让智能体做点音乐方面的事，比如：*“用 A 小调做一段四和弦的循环，声部 1 弹低音，声部 2 弹琶音，然后播放。”*一个好的智能体会先读取音序，再发出几次调用，最后播放结果。

## 如果没有出现工具 {#troubleshooting}

- 确认你用的是 Google Chrome 149 或更高版本，而不是其他浏览器。
- 用 **Ctrl + Shift + R** 重新加载编辑器。
- 在开发者工具中打开 **Application → Frames → top**。Chrome 会在 **Origin Trials** 下显示它是否接受了 PUNCHER 用于 WebMCP 的令牌，没有接受则会说明原因。
- 如果不是在 punchermidi.app 上，包括在你自己的电脑上，请开启[开启它](/docs/webmcp#turn-on)中所述的标志。

## 了解更多 {#learn-more}

- [WebMCP 规范](https://webmachinelearning.github.io/webmcp/)，W3C Web Machine Learning 社区组的草案
- [GitHub 上的 WebMCP](https://github.com/webmachinelearning/webmcp)，包括说明文档、议题和提案
- [WebMCP 早期预览](https://developer.chrome.com/blog/webmcp-epp)，Chrome 的公告，以及文档和演示的申请入口
- [源试用](https://developer.chrome.com/docs/web-platform/origin-trials)，Chrome 如何在真实网站上试用新功能
- [Model Context Tool Inspector](https://github.com/beaufortfrancois/model-context-tool-inspector)，该扩展的源代码和说明
- [模型上下文协议](https://modelcontextprotocol.io/)，WebMCP 所借鉴的协议
