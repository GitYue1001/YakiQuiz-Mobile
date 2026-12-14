# YakiQuiz Mobile · 日语学习（Android 与 iOS）

YakiQuiz Mobile 是一个开源日语学习应用。从五十音入门，按 S0 零基础及 JLPT N5–N1 阶段学习单词、汉字和语法。课程、题库、复习和日语朗读均可离线使用。

## 下载与安装

[下载页源码](./docs/index.html) 从 GitHub 公开正式版汇总 APK 与 IPA 下载次数，包含重复下载，不等于使用人数。应用不收集活跃数据。

在 [GitHub Releases](https://github.com/Rensama808/YakiQuiz-Mobile/releases) 选择对应平台的安装包。

- **Android** 下载已签名的 `YakiQuiz-Android-<版本>.apk`。支持 Android 8.0 及以上的 `arm64-v8a` 设备。
- **iOS** 下载 `YakiQuiz-iOS-<版本>.ipa`。发布包为未签名 IPA，可通过 AltStore、SideStore 或 Sideloadly 等工具自行签名安装。

新版使用 0.x 版本号。4.x 用户请先备份，手动下载安装新版本，不要卸载清除进度。Android 以内部版本号及签名判断是否能覆盖安装。0.1.0 起在设置检查 GitHub 最新正式版，Android 仍需手动确认安装，iOS 需要重新签名。

## 学习功能

- **五十音** 提供假名原声、笔顺与书写练习。
- **单词与汉字** 支持分级查阅、例句点读、看义默写、听音辨义和拼写练习。
- **课程与语法** 从 S0 到 N1 分阶段学习。小练习以课内选择题为主，大练习包含单词排序。
- **课后复习** 根据学习记录安排到期复习，支持错题重练。汉字振假名可在设置中切换。
- **七日打卡** 每天学一个新词，学完盖章，连续 7 天。第 7 天要先通过覆盖这 7 个词的复习测试，才能盖最后一个章；中断一天从第 1 天重来。
- **离线朗读** 使用 VOICEVOX Core 0.17.1、VOICEVOX Nemo 与角色声库、OpenJTalk 词典，并内置 104 个假名录音。

## 目录结构

| 路径 | 内容 |
| --- | --- |
| `android/` | Java、WebView、VOICEVOX JNI、Web 资源及 Android 构建脚本 |
| `ios/` | Swift、WKWebView、VOICEVOX XCFramework、XcodeGen 配置及 Web 资源 |
| `.github/workflows/` | GitHub Actions 的 iOS 构建流程 |
| `docs/` | 项目图标等设计资源 |

## 从源码构建

### 教学素材

[言の庭 V4](https://github.com/nangongyuyou/nihongo-study-atlas/releases/tag/v4.0.0-preview) 的素材不随源码提供，不适用本项目的 MIT 许可。仅在获授权范围内使用 Python 3.11+ 执行 `python android/tools/import_atlas.py <Taizen-V4-illustrated.html 路径>`；工具核对原件 SHA-256 后生成 `android/app/assets/atlas/`。手工构建 iOS 时还要将该目录复制到 `ios/Resources/assets/atlas/`。官方 iOS 构建在临时环境内完成导入。

### Android

1. 准备 JDK 17、Android SDK Build-Tools 34 和 Platform 34。
2. 准备 [VOICEVOX Core 0.17.1 Android 运行库](https://github.com/VOICEVOX/voicevox_core/releases/tag/0.17.1)和 [VOICEVOX ONNX Runtime](https://github.com/VOICEVOX/onnxruntime-builder/releases) 的 Android `arm64-v8a` 构建。按照构建脚本将 JNI 库和 Java 依赖置于 `android/app/jniLibs/arm64-v8a/` 和 `android/app/libs/`，将 `n0.vvm`、`0.vvm` 和 `open_jtalk_dic.zip` 置于 `android/app/assets/tts/`。较大的第三方二进制和声库独立获取。
3. 通过本机环境变量 `YQ_KEYSTORE_PATH` 和 `YQ_KEYSTORE_PASS` 配置已有签名，不要提交密钥和口令。在 Windows PowerShell 运行 `powershell -File android/build.ps1`。构建脚本读取本地 Android 工具链和签名配置，生成 APK。

### iOS

在 GitHub 仓库的 **Actions** 页面运行 **Build Unsigned iOS IPA (VOICEVOX 0.vvm + n0.vvm)**。工作流使用 macOS 和 Xcode，拉取语音运行库、声库及词典，构建完成后可从该次运行的 Artifacts 下载未签名 IPA。

## 许可与鸣谢

项目代码采用 [MIT 许可](./LICENSE)。原作、词库、语料和语音引擎的来源及各自许可见 [CREDITS.md](./CREDITS.md)。
