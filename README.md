<div align="center">

# 🎓 AI 英语精读助手

**在 YouTube 上看懂每一句英文 — AI 帮你拆解语法、翻译讲解**

[![License: MIT](https://img.shields.io/badge/License-MIT-7c5cfc.svg)](LICENSE)
[![Chrome Extension](https://img.shields.io/badge/Chrome-Extension-4285F4?logo=googlechrome&logoColor=white)](https://github.com/checkcctvwo-star/AI-)
[![Platform](https://img.shields.io/badge/Platform-YouTube-FF0000?logo=youtube&logoColor=white)](https://youtube.com)

[演示视频](#) · [Issues](https://github.com/checkcctvwo-star/AI-/issues) · [讨论](https://github.com/checkcctvwo-star/AI-/discussions)

</div>

---

## ✨ 项目灵感

身处应试教育体系，刷到优质的英文 YouTube 视频时，常常卡在复杂句型上——市面上没有一款工具能在看视频的同时，把字幕里的英语句子直接拆给你看。

受 **豆包爱学 AI 老师** 的启发，我动手做了这个浏览器插件，把英语语法讲解、翻译和词汇注释，无缝嵌入到 YouTube 观看体验中。专为想在看视频时**深入了解英语语法、提升应试技能**的学习者打造。

---

## 🎯 核心功能

| 功能 | 说明 |
|---|---|
| **AI 语法逐句讲解** | 抓取当前字幕，AI 输出翻译、句式结构、语法亮点、核心词汇 |
| **彩色行内批注** | `[[词\|注释\|颜色]]` 格式标注句子成分，主语/谓语/状语一目了然 |
| **静默捕获队列** | `Alt+Shift+G` 静默入队，不打断观看；稍后批量查看 |
| **追问 AI** | 在侧边栏随时追问，保留对话上下文 |
| **TTS 朗读** | 浏览器内置或自定义 TTS API，手动触发朗读 |
| **多厂商模型支持** | DeepSeek / OpenAI / Gemini / Moonshot / Groq / 自定义端点 |
| **配色 & 主题** | 5 套批注颜色主题，白天 / 夜间 / 跟随系统三种 UI 主题 |

---

## 📦 安装方式

> 目前通过 GitHub Release 提供 `.crx` 文件下载，**无需 Chrome 应用商店**。

### 方式一：下载 CRX（推荐）

1. 前往 [Releases 页面](https://github.com/checkcctvwo-star/AI-/releases)，下载最新的 `ai-english-tutor.crx`
2. 打开 Chrome，进入 `chrome://extensions`
3. 开启右上角 **开发者模式**
4. 将 `.crx` 文件拖入页面完成安装

### 方式二：从源码安装

```bash
git clone https://github.com/checkcctvwo-star/AI-.git
```

1. 打开 Chrome → `chrome://extensions`
2. 开启 **开发者模式**
3. 点击"**加载已解压的扩展程序**"→ 选择项目文件夹

---

## 🚀 使用说明

### 初次配置

1. 安装后会自动打开引导页，按提示填入 API Key
2. 推荐使用**硅基流动**（国内可访问，有免费额度）：  
   → [注册链接](https://cloud.siliconflow.cn/i/Pr2IU6mA)（邀请码：`Pr2IU6mA`，新用户领免费额度）

### 快捷键

| 快捷键 | 功能 |
|---|---|
| `Alt` + `G` | 打开 / 关闭 AI 老师侧边栏 |
| `Alt` + `Shift` + `G` | 静默捕获当前字幕并加入分析队列 |

### 工作流

```
打开 YouTube 视频（需有英文字幕）
    ↓
Alt+G 打开侧边栏
    ↓
遇到不懂的句子 → Alt+Shift+G 静默捕获
    ↓
AI 自动分析：翻译 · 句式标注 · 语法解析 · 词汇
    ↓
在侧边栏点开卡片查看详情，可继续追问 AI
```

---

## ⚙️ API Key 配置

点击扩展图标右上角的 ⚙️ 设置按钮，进入配置页面：

| 厂商 | 获取 Key | 备注 |
|---|---|---|
| 硅基流动 ⭐ | [cloud.siliconflow.cn](https://cloud.siliconflow.cn/i/Pr2IU6mA) | 国内可用，免费额度 |
| DeepSeek | [platform.deepseek.com](https://platform.deepseek.com) | 价格低廉 |
| OpenAI | [platform.openai.com](https://platform.openai.com) | 需梯子 |
| Gemini | [aistudio.google.com](https://aistudio.google.com) | 免费配额 |
| Moonshot (Kimi) | [platform.moonshot.cn](https://platform.moonshot.cn) | 国内可用 |
| Groq | [console.groq.com](https://console.groq.com) | 极速推理，有免费额度 |

---

## 🗂️ 项目结构

```
AI-/
├── manifest.json          # 扩展清单
├── background.js          # Service Worker（快捷键、消息路由）
├── content.js             # 注入 YouTube 页面（字幕捕获）
├── sidepanel.html/js/css  # 侧边栏 UI
├── options.html/js/css    # 设置页面
├── welcome.html/js        # 首次安装引导页
├── modules/
│   ├── ai-api.js          # AI API 调用封装
│   └── tts.js             # TTS 语音合成封装
└── styles/
    └── shared.css         # 设计系统变量
```

---

## 🤝 欢迎贡献 & 讨论

这是我的第一个开源项目，欢迎：

- 🐛 [提 Bug](https://github.com/checkcctvwo-star/AI-/issues/new)
- 💡 [提功能建议](https://github.com/checkcctvwo-star/AI-/discussions)
- 🔀 提交 Pull Request

如果觉得有用，请给个 ⭐ Star 支持一下！

---

## 📄 License

[MIT](LICENSE) © 2025 checkcctvwo-star
