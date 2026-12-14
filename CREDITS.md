# 开源鸣谢与第三方许可说明（Credits & Licenses）

**YakiQuiz Mobile（Android & iOS）** 是一个面向个人与日语学习者的完全离线开源项目。项目的实现离不开以下优秀的开源项目与开放语料社区，特此致谢：

| 项目 / 数据源 | 作者 / 组织 | 用途 | 许可协议 |
| :--- | :--- | :--- | :--- |
| **[YakiQuiz](https://github.com/H8x0n)** | `@H8x0n` | 原作灵感来源，语法做题机核心题库（904 语法点 / 2,432 题） | 请尊重原作许可与声明 |
| **[VOICEVOX Core](https://github.com/VOICEVOX/voicevox_core) & [VOICEVOX VVM](https://github.com/VOICEVOX/voicevox_vvm)** | VOICEVOX / Hiroshiba | 端侧完全离线日语神经语音合成引擎（v0.17.1）与官方声库 `0.vvm`（`vvm_format_version` 2，流式 vv-bin 模型）。音声：**VOICEVOX:四国めたん**（默认，ノーマル style 2）/ **VOICEVOX:九州そら**（备选，ノーマル style 16） | MIT / VOICEVOX 官方利用规约（各音声角色须标注 `VOICEVOX:<角色名>`） |
| **[OpenJTalk](https://open-jtalk.sourceforge.net/)** | 名古屋工业大学 HTS Working Group | 日语形态学分词、读音与高低音调（Accent）解析词典 | Modified BSD License |
| **[ONNX Runtime](https://github.com/VOICEVOX/onnxruntime-builder)** | Microsoft / VOICEVOX | 端侧神经网络推理运行时（Android `arm64-v8a` / iOS `xcframework`） | MIT License |
| **[JMdict](https://www.edrdg.org/wiki/index.php/JMdict-EDICT_Dictionary_Project)** | EDRDG | 8,564 个 N5–N1 日语词汇词条与释义 | CC BY-SA 4.0 |
| **[KANJIDIC2](https://www.edrdg.org/wiki/index.php/KANJIDIC_Project)** | EDRDG | 2,383 个常用汉字的音读、训读、笔画与组词 | CC BY-SA 4.0 |
| **[KanjiVG](https://kanjivg.tagaini.net/)** | Ulrich Apel | 平假名与片假名标准笔顺笔画矢量数据（184 字） | CC BY-SA 3.0 |
| **[kana-sounds](https://huggingface.co/datasets/arsalan-anwari/kana-sounds)** | arsalan-anwari / [FUN Japanese Learning](https://funjapaneselearning.com) | 日本母语者录制的 104 个假名（清音・浊音・半浊音・拗音）MP3，用于假名发音练习 | CC BY 4.0 |
| **[寒蝉圆黑体 (ChillRoundGothic)](https://github.com/Warren2060/ChillRoundGothic)** | Warren2060 / ChillRoundGothic Project Authors | 端侧内置中日双语高辨识度圆体阅读字体（Medium 与 Bold 双字重） | SIL Open Font License 1.1 |
| **Kotoba JLPT / OpenJLPT** | 开源日语社区 | JLPT N5–N1 词表分级参考 | 开放数据 |
| **jpnotes.dev** | jpnotes.dev | 部分语法模拟题语料 | CC BY-NC 4.0 |
| **[FSRS](https://github.com/open-spaced-repetition/fsrs4anki)** | Open Spaced Repetition | 每日遗忘曲线复习（FSRS-lite）调度思路 | MIT License |
| **[XcodeGen](https://github.com/yonaskolb/XcodeGen)** | Yonas Kolb | iOS 工程声明式生成与 CI 自动构建 | MIT License |

## 原创与视觉说明
- **应用图标（`や` 矢量图）** 与 **5 帧像素喇叭播放动画** 为作者本人原创手绘。
- **界面视觉规范** 致敬了鹰角网络（Hypergryph）官网的极简工业终端风格（直角网格、克制高对比配色、清晰信息层级），本项目与鹰角网络及原作者均无任何官方隶属关系。
- **制作辅助工具**：使用 **Google Antigravity（Gemini）** 协助完成了跨端架构设计、原声 TTS 桥接调试、前端交互重构与自动化回归测试，并借助 **GitHub Actions（`macos-26` / Xcode 26）** 完成 iOS 端全自动云端编译。

## 言の庭 · 日语交互式学习大典 V4（预览批次）

来源：[nangongyuyou / nihongo-study-atlas](https://github.com/nangongyuyou/nihongo-study-atlas/releases/tag/v4.0.0-preview)。经项目方确认可在授权范围内内置；非全库再许可。课程、词条、练习及插图保留各作者及原辞书、教材权利；条目来源见资料卡。原始 HTML SHA-256: `ec12ba6c818af8836b9e71b0f4b44a595608ba13c0177a559fff4c7541d2790f`。内置语音选用合成片段 VOICEVOX:四国めたん，未复制第三方真人录音、字体或运行脚本。分发前请核对授权范围与第三方署名要求。
