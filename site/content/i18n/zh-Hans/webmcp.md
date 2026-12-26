---
title: AI代理（WebMCP）
group: 代理
description: 通过WebMCP让浏览器中的AI读取并编辑序列，修改实时可见。
order: 15
---

## 什么是WebMCP {#what-it-is}

[WebMCP](https://webmachinelearning.github.io/webmcp/)是拟议Web标准，让网页向浏览器内AI提供**工具**。每项有名称、说明、输入定义，代理发现并调用，类似[Model Context Protocol](https://modelcontextprotocol.io/)，但工具在页面内运行。

它操作当前会话打开的方案，不需账户、服务器或上传，改动立即出现在PUNCHER。

这是W3C Web Machine Learning Community Group的草案。API仍在变化，尚无浏览器为所有网站默认开启。

## 代理能做什么 {#tools}

修改前，先用 `get_sequence` 查看当前音色补丁的内容。

| 工具 | 功能 |
| --- | --- |
| `get_sequence` | 读取设置、声部、节奏、所有非空步、调制、播放状态和选择 |
| `set_steps` | 多步音符、移调、休止、跳过、[跳转](/docs/jumps)、[CC包络](/docs/envelopes) |
| `set_voices` | 声部设置、节奏和圆点选项 |
| `list_rhythm_presets` | 列出预设名称、分组、步速、圆点 |
| `apply_rhythm_preset` | 像面板一样应用命名节奏 |
| `set_euclidean` | 均匀分布击数并旋转，如击数／长度／旋转控件 |
| `transform_pattern` | 反向、反转、镜像、加倍、减半、随机、清空、填满 |
| `list_chord_progressions` | 列出和弦进行及其分组、音阶、和弦和长度 |
| `import_chord_progression` | 与「**序列工具栏 → 插入和弦进行…**」相同:把进行写入步,一次撤销 |
| `set_sequencer` | 速度、大小、步速、方向、循环、音阶等 |
| `set_modulations` | 像齿轮一样将设置绑定CC以[调制](/docs/modulation) |
| `step_menu` | 复制、粘贴、前后插入、清空、删除 |
| `play`, `pause`, `stop` | 播放控制 |
| `set_recording` | 录音开关及目标步 |
| `set_actions` | [Hold、Sync、Flip、Transpose](/docs/actions) |
| `select_step` | 显示、试听或安排下一步 |
| `undo`, `redo` | 撤销与重做 |
| `clear_sequence` | 清空步并重置声部 |

步、声部、圆点从1编号。使用音名，C4为中央C。匹配预设或欧几里得时，工具像面板一样返回其身份。

## 仍由您掌控的部分 {#limits}

文件保存、打开、导出需要您在文件对话框点击，代理不能做；也不能改**设置**中的MIDI端口、主题和SoundFont。它可启动录音，但只有您能演奏输入。

浏览器音频需要页面点击或按键，代理调用不算。合成器无声时点一下页面。`play`和`get_sequence`会告诉代理何时无法听到声音。

## 撤销与安全 {#undo}

- **每次请求一次撤销。** 编辑→撤销（Ctrl + Z）撤回整个调用，无改动不记历史。
- **全部成功或全不执行。** 任一部分无效则不改任何内容，并返回原因。
- **修改可见。** 首个被编辑的步或声部自动选中。
- **方案留在浏览器。** 工具作用于当前方案，代理只见调用返回，主要是`get_sequence`。使用统计只记录工具名。方案名、文件名可能来自任意打开文件，代理被要求视其为不可信内容。

## 开启 {#turn-on}

在[punchermidi.app](https://www.punchermidi.app/edit/)使用**Chrome 149或更新版**。PUNCHER参与Chrome的[来源试用](https://developer.chrome.com/docs/web-platform/origin-trials)，本站无需设置，试用持续至2027年3月。

本地或其他地址：
1. 打开`chrome://flags/#enable-webmcp-testing`。
2. 将**WebMCP for testing**设为Enabled，重启Chrome。

浏览器支持仍在变化：[Microsoft Edge也列出了WebMCP源试用](https://developer.microsoft.com/en-us/microsoft-edge/origin-trials/trials/0b76fe60-b266-458e-a285-04e375c0c31a)。上述设置针对Chrome。只有页面启用了WebMCP API，PUNCHER才会提供工具；浏览器名称本身不能保证可用。没有该API时，音序器仍可正常使用。

## 试用 {#try-it}

最方便的是Chrome扩展**Model Context Tool Inspector**：
1. 从[Chrome Web Store](https://chromewebstore.google.com/detail/gbpdfapgefenggkahomfgkhfehlcenpd)安装。
2. 打开[编辑器](https://www.punchermidi.app/edit/)，点扩展图标打开列有工具与输入的侧栏。
3. 用`{}`运行`get_sequence`，返回当前方案。
4. 用`{ "tempo": 96, "scale": "A minor" }`运行`set_sequencer`，设置立即改变；编辑→撤销可恢复。

然后可要求：“创建A小调四和弦循环，声部1低音，声部2琶音，然后播放。”好的代理先读取，再少量调用，最后播放。

## 没有工具时 {#troubleshooting}

- 确认Google Chrome 149或更高版本。
- Ctrl + Shift + R重新加载。
- DevTools中Application → Frames → top → Origin Trials查看令牌是否接受及拒绝原因。
- 非本站地址启用[开启](/docs/webmcp#turn-on)中的标志。

## 更多资料 {#learn-more}

- [WebMCP规范](https://webmachinelearning.github.io/webmcp/)：W3C草案
- [GitHub](https://github.com/webmachinelearning/webmcp)：解释、问题与提案
- [早期预览](https://developer.chrome.com/blog/webmcp-epp)：Chrome公告与演示
- [来源试用](https://developer.chrome.com/docs/web-platform/origin-trials)：在实际网站测试新功能
- [工具检查器](https://github.com/beaufortfrancois/model-context-tool-inspector)：源码与说明
