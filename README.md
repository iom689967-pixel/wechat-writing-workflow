# wechat-writing-workflow

一套面向 **微信公众号长文创作** 的 7 步 AI 协同写作 Agent Skill（兼容 Antigravity、Claude Code、Cursor、Codex 等支持 `SKILL.md` 规范的 AI 编程/写作助手）。

它试图解决两个现实问题：
1. **文章写出来像 AI**：靠「人机明确分工 + 本地素材门槛 + 正负双轨文风（正面风格档案起草，负面审校手册收尾）」，把真实经历留给人，把整理、追问、排雷交给 AI。
2. **发出去怕被算法误判，为了压分又把好文章改废**：内置本地 **腾讯朱雀 AI 文本检测自动化闭环脚本**，只改高危片段（默认阈值 `≥ 0.7`）、最多跑 2 轮、分数回升即回退，严守文风护栏不洗稿。

---

## 核心工作流一览

```mermaid
flowchart LR
    S1["01 选题与采访反问<br/>挖真实经历与立场"] --> S2["02 素材采集与门槛核验<br/>≥5件可核验材料"]
    S2 --> S3["03 正向起草与定纲<br/>加载 style-profile.md"]
    S3 --> S4["04 留空占位防幻觉<br/>【待实测】/【截图】"]
    S4 --> S5["05 样稿先行批量配图<br/>先审 1-3 张再批产"]
    S5 --> S6A["06A 逆向去 AI 味审校<br/>加载 anti-ai-rules.md"]
    S6A --> S6B["06B 朱雀自动检测闭环<br/>只改 ≥0.7 高危段 ≤2轮"]
    S6B --> S7["07 排版、草稿推送与复盘<br/>规则沉淀进手册"]
```

### 设计原则

- **人机边界清晰**：人负责选题立场、回答采访、真机实测、审定视觉样稿和手搓开头 3–5 行；AI 负责抓素材、反问追细节、写大纲、留空占位、去 AI 味审校和调用脚本复测。
- **正负双轨分离**：起草阶段只加载正面参考（`samples/style-profile.md`，通过三遍法从你的历史文章提炼，且只管表达层不锁死结构）；初稿完成后再集中加载 [references/anti-ai-rules.md](references/anti-ai-rules.md) 清扫 AI 味，避免一边写一边束手束脚。
- **规则持续复利**：每篇文章写完后主动提示复盘，把你新发现的雷区与习惯追加回 `references/anti-ai-rules.md`，越用越贴合你的真实语感。
- **检测护栏防改废**：朱雀最高片段压到 `< 0.7` 立刻收手，不死磕 0%；绝不用油腻装熟口头禅或电报体短句去硬凑低分。

---

## 仓库结构

```text
wechat-writing-workflow/
├── SKILL.md                              # Skill 主指令（7 步全流程与快捷指令）
├── package.json                          # 朱雀检测脚本依赖（playwright-core）
├── references/
│   ├── anti-ai-rules.md                  # 6 类禁用表达 + 6 大审校原则 + 朱雀精修护栏
│   ├── directory-structure.md            # 单篇文章目录结构与公众号 Markdown 约定
│   └── style-profile-template.md         # 三遍法个人写作风格档案提炼模板
└── scripts/
    └── zhuque-detect.js                  # 腾讯朱雀网页版分段检测脚本（跨平台 Chrome）
```

---

## 快速安装

### 方式一：使用 `skills` CLI 一键安装（推荐）

```bash
npx skills add iom689967-pixel/wechat-writing-workflow
```

### 方式二：手动克隆到对应 Agent 的 Skills 目录

```bash
# Antigravity / 通用 ~/.agents 规范
git clone https://github.com/iom689967-pixel/wechat-writing-workflow.git ~/.agents/skills/wechat-writing-workflow

# Claude Code
git clone https://github.com/iom689967-pixel/wechat-writing-workflow.git ~/.claude/skills/wechat-writing-workflow
```

### 安装腾讯朱雀检测脚本依赖（可选，启用步骤 06B 所需）

需要 **Node.js >= 18** 以及本机已安装 **Chrome / Chromium / Edge** 浏览器：

```bash
cd ~/.agents/skills/wechat-writing-workflow   # 或你的实际安装目录
npm install
```

---

## 腾讯朱雀检测脚本用法

脚本 [scripts/zhuque-detect.js](scripts/zhuque-detect.js) 既可以在步骤 06B 由 AI 自动调用，也可以直接在终端单独运行。

### 1. 首次登录（保存本地 Chrome 会话）

```bash
npm run login
# 等价于：node scripts/zhuque-detect.js --login
```

命令会打开一个可见 Chrome 窗口访问 [腾讯朱雀 AI 检测](https://matrix.tencent.com/ai-detect/)，请你手动扫码登录腾讯账号（登录后可享每日免费额度）。登录态保存在本地 `~/.zhuque-chrome-profile`（目录权限 `700`）。

### 2. 检测 Markdown 或纯文本文章

```bash
# 推荐：以可见窗口运行，遇腾讯安全验证时手动点过，脚本自动捕获精准分段 JSON
node scripts/zhuque-detect.js ./draft.md --headed --threshold 0.7

# 保存结构化报告到本地 JSON
node scripts/zhuque-detect.js ./draft.md --headed --out ./report.json

# 仅测试 Markdown 清洗效果（不打开浏览器）
node scripts/zhuque-detect.js ./draft.md --dry-run-clean
```

### 常用参数与环境变量

| 参数 / 环境变量 | 说明 |
| :--- | :--- |
| `--threshold <0.0-1.0>` | 高危片段置信度阈值，默认 `0.7` |
| `--headed` / `--headless` | 前台可见窗口（推荐）/ 后台无头运行 |
| `--require-login` | 强制要求已登录状态，避免退回游客额度 |
| `--keep-code` | 保留 Markdown 围栏代码块（默认跳过以免误判） |
| `--out <path>` | 输出完整分段检测结果 JSON 文件 |
| `--chrome <path>` / `ZHUQUE_CHROME_PATH` | 自定义 Chrome / Chromium / Edge 路径（已内置 macOS / Windows / Linux 自动探测） |
| `--profile <dir>` / `ZHUQUE_CHROME_PROFILE_DIR` | 自定义 Chrome 持久化配置目录（默认 `~/.zhuque-chrome-profile`） |

> **安全与合规说明**：本脚本**绝不绕过**登录鉴权或腾讯人机验证码。无头模式下遇到验证会立即中止并提示切换 `--headed`；前台模式下会暂停等待用户在浏览器窗口中手动完成验证，完成后再读取页面返回的分段结果。

---

## 常用对话指令

安装完成后，在对话中直接用自然语言触发即可：

| 想要做的事 | 可以直接这样说 |
| :--- | :--- |
| 走完整 7 步写新文章 | 「用公众号写作流写一篇关于 XXX 的文章」 |
| 提炼个人风格档案 | 「帮我从 `samples/` 提炼风格档案」 |
| 局部润色不跑偏 | 「这一段读着有点别扭，参考 `samples/` 给我 3 个改写版本」 |
| 只做去 AI 味 + 朱雀精修 | 「对这篇 `draft.md` 跑一遍去 AI 味审校和朱雀检测」 |
| 只测分数不改稿 | 「只跑一遍朱雀检测看看每段分数」 |
| 沉淀个人规则 | 「记住以后写公众号别用 XX，帮我记进写作规则库」 |

---

## 可选联动生态

步骤 05 与步骤 07 支持按需衔接社区其他 Skill；即使未安装，本工作流也能完整产出定稿 `draft.md` 与标准目录结构：

- **公众号排版**：可搭配 `gzh-design` 等 Markdown 转公众号 HTML Skill，直接将 `draft.md` 渲染至 `publish/`。
- **推送草稿箱**：可搭配 `baoyu-post-to-wechat` 等发布 Skill，确认后自动推入微信公众号草稿箱（绝不自动群发）。
- **多平台分发**：可搭配 `x-article-publisher` 等工具同步发布长文。

---

## 灵感与致谢

本工作流及 [references/anti-ai-rules.md](references/anti-ai-rules.md) 在实践迭代过程中吸收了多位创作者与开源社区的方法论精华，在此一并致谢：

- 龙海：7 步 AI 协同写作流程框架
- Addy Osmani：《Good writing, with or without an agent》（Useful / Clear / Yours、复制粘贴测试、连接词测试）
- Su (`@Sukiea1008`)：`samples/` 语料磨合与局部修改防覆盖思路
- xilo (`@xilo2991`) & 数字生命卡兹克 (`@Khazix0918` / `human-writing`)：材料门槛、采访式反问、正向表达层风格档案与中文留白
- 草木沛沛 (`@waterkk0720` / `de-ai-writing`)：先诊断后修改两步审校、翻案腔密度阈值与二次 AI 味自检

---

## License

[MIT](./LICENSE)
