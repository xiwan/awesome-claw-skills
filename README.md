# Awesome Claw Skills

为 [Clawdbot](https://github.com/clawdbot/clawdbot) Agent 打造的实用技能合集。

> 💡 **声明**：这些 skill 都是我个人觉得好用的，但不代表对所有人都适用。欢迎 fork 后根据自己的需求修改！

## ⚠️ 安全建议

**在使用任何 skill 之前，建议先用 `skill-security-audit` 扫描生成安全报告。** 这能帮你发现潜在的凭据泄露、危险命令、网络外传等风险。

## 技能列表

| 技能 | 描述 |
|------|------|
| [host-monitor](./host-monitor/) | 监控宿主机 CPU、内存、磁盘使用率，资源紧张时主动告警。适合 heartbeat 定期检查 |
| [pptx-translator](./pptx-translator/) | 翻译 PPT 文件。支持 Amazon Translate（传统机器翻译）和 Bedrock LLM（大语言模型翻译） |
| [skill-security-audit](./skill-security-audit/) | 审计 skill 的安全风险。扫描凭据泄露、危险命令、网络外传、文件越界等问题 |
| [zip-compress](./zip-compress/) | 压缩文件和目录为 ZIP 归档。支持排除 .git、node_modules 等模式 |
| [aidlc](./aidlc/) | AI Development Lifecycle — AI agent 标准化开发流程。涵盖代码阅读、设计、验证、实现、测试、文档、提交 7 个阶段 |
| [jike](./jike/) | 即刻社交网络客户端 — QR 扫码登录、刷 Feed、发帖评论搜索、Token 自动刷新 |
| [xiaoyuzhou-monitor](./xiaoyuzhou-monitor/) | 小宇宙播客数据监控 — 播放量、订阅者、评论，Token 自动刷新 |
| [skill-slimmer](./skill-slimmer/) | SKILL.md 瘦身工具 — 用四问法将臃肿的 SKILL.md 重构为三层架构（必读/按需/示例），最小化 context window 开销 |
| [game-design-coach](./game-design-coach/) | 游戏设计教练 — 引导用户从一句话想法逐步完善为高质量的 OpenGame prompt |
| [game-script](./game-script/) | 游戏剧本创作 — 主题→故事→角色定位→世界→结构→选项→台词的完整流程，产出程序美术可直接执行的开发向剧本，附零依赖剧本体检脚本（10 条规则） |
| [image-gen](./image-gen/) | AI 图片生成 — 支持豆包 Seedream（火山方舟）和 Pollinations（免费备选），文生图、图生图、组图 |
| [comfyui](./comfyui/) | 自建 ComfyUI 文生图 — 走 HTTP API 不开 Web 界面，自动探测服务端模型，支持 Z-Image Turbo / FLUX.1 / 通用 SD，可一键唤醒 EC2 后端 |
| [taste-scorer](./taste-scorer/) | 万物品味评分 — 基于 Rubrics+ 从设计、原创性、工艺、功能性四维打分（1-4），支持按品类动态调权 |
| [writing-deai](./writing-deai/) | 写作去 AI 味自检 — 基于 claudisms 禁词表扫描 AI 味词汇/结构/语气，支持中英文，正式输出前的最后一道防线 |
| [yue2-music](./yue2-music/) | YuE2 音乐生成 — 歌词+风格生成整曲，先出可编辑的 ABC 旋律和弦谱再渲染音频；支持零样本翻唱、改和声/换词并机器校验旋律不变量；可驱动远端 GPU 后端 |
| [pixel-art-style-guide](./pixel-art-style-guide/) | 像素游戏美术风格方法论 — 定义风格圣经（分辨率/调色板/光照）、角色/场景/UI/特效设计规范、AI 辅助美术后处理流程、外包验收清单；含 The Last Night 2.5D 电影感风格的参考图实测数据与量化验收脚本 |
| [holopix](./holopix/) | Holopix AI（holopix.cn）命令行出图 — 复用 Firefox 登录态，一键成稿（风格模型 + 提示词）、复用历史参数重出、超分、抠图、查积分与历史，自动下载结果（非官方，走网页内部接口） |
| [pixel3d](./pixel3d/) | 3D 场景实时渲染成 t3ssel8r 风格像素画 — 纯 WebGL2、零依赖、file:// 直接打开；两套验证过的模板：side 横版（视差层、镜像倒影、平台跳跃）和 iso 等距（可转 45°、平面反射水面、主角阿岚的连斩/蓄力/翻滚/举盾与宝箱陶罐玩法）；子像素相机、法线深度描边、色阶光照、像素草、昼夜与雨；附带图 README、截图 / 稳定性 / 帧时间检查脚本 |

## 安装

```bash
# 克隆仓库
git clone https://github.com/xiwan/awesome-claw-skills.git

# 复制需要的 skill 到你的 skills 目录
cp -r awesome-claw-skills/<skill-name> ~/clawd/skills/
```

## 贡献

欢迎 PR！每个 skill 应包含：
- `SKILL.md` — 使用说明和触发词
- `scripts/` — 可执行脚本（如有）
- `references/` — 文档和规则（如有）

---

# English

A collection of useful skills for [Clawdbot](https://github.com/clawdbot/clawdbot) agents.

> 💡 **Disclaimer**: These skills are what I personally find useful, but they may not suit everyone. Feel free to fork and modify them to fit your own needs!

## ⚠️ Security Recommendation

**Before using any skill, it's recommended to scan it with `skill-security-audit` to generate a security report.** This helps identify potential credential leaks, dangerous commands, data exfiltration, and other risks.

## Skills

| Skill | Description |
|-------|-------------|
| [host-monitor](./host-monitor/) | Monitor host CPU, memory, and disk usage. Alerts when resources are strained. Great for heartbeat checks |
| [pptx-translator](./pptx-translator/) | Translate PPT files. Supports Amazon Translate (traditional MT) and Bedrock LLM (context-aware translation) |
| [skill-security-audit](./skill-security-audit/) | Audit skill security risks. Scans for credential leaks, dangerous commands, data exfiltration, and file boundary violations |
| [zip-compress](./zip-compress/) | Compress files and directories into ZIP archives. Supports excluding patterns like .git, node_modules |
| [aidlc](./aidlc/) | AI Development Lifecycle — standardized dev workflow for AI agents. Covers orientation, design, scratch validation, implementation, testing, docs, and commit |
| [jike](./jike/) | Jike social network client — QR login, feed reading, posting, commenting, searching, auto token refresh |
| [xiaoyuzhou-monitor](./xiaoyuzhou-monitor/) | Xiaoyuzhou podcast monitoring — play counts, subscribers, comments, auto token refresh |
| [skill-slimmer](./skill-slimmer/) | SKILL.md slimming tool — restructure bloated SKILL.md into lean three-layer architecture (must-read / on-demand / examples) to minimize context window cost |
| [game-design-coach](./game-design-coach/) | Game design coach — guide users from a one-line idea to a high-quality OpenGame prompt step by step |
| [game-script](./game-script/) | Game script writing — full pipeline from theme to story, character roles, world, structure, choices and dialogue; outputs dev-ready scripts and ships a zero-dependency script linter (10 rules) |
| [yue2-music](./yue2-music/) | YuE2 music generation — lyrics + style to a full song via an editable ABC melody/chord score; zero-shot covers, reharmonization and lyric changes with machine-checked melody invariants; can drive a remote GPU backend |
| [image-gen](./image-gen/) | AI image generation — supports Doubao Seedream (Volcengine) and Pollinations (free fallback), text-to-image, image-to-image, sequential generation |
| [comfyui](./comfyui/) | Self-hosted ComfyUI text-to-image — HTTP API only, no web UI. Auto-detects server-side models, supports Z-Image Turbo / FLUX.1 / generic SD, can wake an EC2 backend |
| [taste-scorer](./taste-scorer/) | Taste scoring for anything — rate across Design, Originality, Craft, and Functionality (1-4) using a Rubrics+ system, with per-category dynamic weighting |
| [writing-deai](./writing-deai/) | Writing de-AI self-check — scan for AI-flavored words, structures, and tone based on the claudisms banlist. Supports Chinese and English, the last line of defense before publishing |
| [pixel-art-style-guide](./pixel-art-style-guide/) | Pixel art style guide & methodology — define a style bible (resolution, palette, lighting), design specs for characters/scenes/UI/VFX, AI-assisted art post-processing pipeline, outsource QA checklist; includes measured reference data and a quantitative QA script for The Last Night's 2.5D filmic style |
| [holopix](./holopix/) | Holopix AI (holopix.cn) from the command line — reuses your Firefox login; style-model generation, replay past parameters, upscale, background removal, credits and history, auto-download (unofficial, uses the web app's internal API) |
| [pixel3d](./pixel3d/) | Real-time 3D rendered as t3ssel8r-style pixel art — pure WebGL2, zero dependencies, opens from file://; two tested templates: side-scroller (parallax layers, mirrored reflections, platforming) and isometric (45° rotation, planar water reflections, a hero with combo slashes / charge spin / roll / shield plus chests and pots); sub-pixel camera, normal/depth outlines, banded lighting, pixel grass, day/night and rain; ships an illustrated README plus screenshot, stability and frame-time check scripts |

## Installation

```bash
# Clone the repository
git clone https://github.com/xiwan/awesome-claw-skills.git

# Copy the skill you need to your skills directory
cp -r awesome-claw-skills/<skill-name> ~/clawd/skills/
```

## Contributing

PRs welcome! Each skill should include:
- `SKILL.md` — Usage instructions and trigger words
- `scripts/` — Executable scripts (if any)
- `references/` — Documentation and rules (if any)

## License

MIT
