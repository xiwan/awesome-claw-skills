# pixel3d · t3ssel8r 风格像素渲染 skill

用真 3D 场景实时渲染出像素画：底层是 3D 几何和光照，画面看上去像手绘像素。纯 WebGL2、零依赖，`index.html` 直接双击用浏览器打开就能跑（`file://` 即可）。附带两套完整模板：

- **iso**：30° 俯视等距，可以转 45°；
- **side**：横版平视的 2D 效果，带视差层和倒影。

![iso 白天](docs/images/iso_day.png)

## 两种模式

| `iso` · 俯视等距 | `side` · 横版平视 |
|---|---|
| ![iso](docs/images/iso_lake.png) | ![side](docs/images/side_lake.png) |
| 小岛：台地、土路、池塘、神社遗迹、林子。主角“阿岚”能斩、蓄力回旋斩、翻滚、举盾、开宝箱，还能割草、打碎陶罐、捡晶石。WASD 走，Q/E 转 45° | 200 单位长的关卡：草地、山顶遗迹、湖上木桥、森林、沙滩。A/D 走、空格跳，有四个视差层和 Kingdom 式倒影 |
| 适合微缩场景、俯视 RPG、需要转视角的展示 | 适合横版、平台跳跃，或者用户说“2D / 平面” |

## 快速开始

依赖：

- 浏览器：Chrome 或 Firefox，需要支持 WebGL2；
- 截图工具：`playwright-core`（在项目里 `npm i -D playwright-core`，或者用环境变量 `PW_CORE` 指向任何装了它的目录）；
- 图片工具：Pillow（`pip install pillow`）。

```bash
# 新建项目：iso 或 side，加目标目录和可选标题
~/.claude/skills/pixel3d/scripts/new_project.sh side ~/work/my_scene "我的横版场景"
open ~/work/my_scene/index.html

# 无头 Chrome 截图（DPR 2）
cd ~/work/my_scene && node tools/shot.mjs shots/a.png "t=9.5" 1440 900 2 --steps 40
```

在 Claude Code 里直接说“用 pixel3d 做一个……”或者输入 `/pixel3d`，就会按 `SKILL.md` 的流程来：先复制模板，再改场景，然后截图验证，最后交付。

## 主角与冒险（iso）

| | |
|---|---|
| ![近景](docs/images/iso_action.png) | ![设定图](docs/images/hero_sheet.png) |
| 近景：主角阿岚走在土路上；散落的晶石、陶罐，右上角是心和晶石数 | 设定图：转面、各动作分解和色板，用 `node tools/hero_sheet.mjs && python tools/hero_sheet.py` 重新生成 |

| 键 | 动作 |
|---|---|
| J | 斩。连按是三段连斩；按住约 0.75 秒蓄力，松开放回旋斩 |
| K / 空格 | 翻滚 |
| L（按住） | 举盾慢走 |
| F | 身前有宝箱就开箱，否则把晶石高举过头 |

主角全身由截锥和低面球拼成，动作按 12 fps 跳帧播放。代码在 `js/player.js`（骨架和关键帧动作）和 `js/adventure.js`（宝箱、陶罐、割草、碎屑、HUD）。

## 画廊

| | |
|---|---|
| ![iso 黄昏前](docs/images/iso_golden.png) **iso**：傍晚，视角转到 −45°，低角度阳光拉出长影 | ![iso 夜](docs/images/iso_night.png) **iso**：夜晚，月光、火盆和石灯笼。灯光衰减分档，以 8 fps 抖动 |
| ![iso 雨](docs/images/iso_rain.png) **iso**：下雨，阴天调色、雨丝、水花、涟漪、雾 | ![side 遗迹](docs/images/side_ruins.png) **side**：山顶遗迹，有前、中、后三排纵深；远处是视差层 |
| ![side 夜](docs/images/side_night.png) **side**：夜晚，星空、月亮、火光、萤火虫 | ![side 海边](docs/images/side_beach.png) **side**：清晨的海边，海面映出整幅画面的倒影 |
| ![side 雨](docs/images/side_rain.png) **side**：雨天，调色和雨丝覆盖到天空 | ![面板](docs/images/iso_ui.png) 面板：每项技巧都能用数字键开关对比 |

## 风格靠这几件事成立

**1. 同一个场景，管线开和关的对比**（左半边关掉了描边、色阶、精灵草、云影）

![对比](docs/images/iso_compare.png)

**2. 像素是真像素**：内部大约 330 行，每个美术像素在 DPR 2 的屏幕上正好是 5×5 个设备像素。描边永远只有 1 像素宽；草和叶子精灵的像素和屏幕像素 1:1 对齐。

![局部](docs/images/iso_detail.png)

**3. 描边来自 G-buffer 的边缘检测**（按 G 键可以看到这张图）：
- 深度跳变：只把**近的**那一侧压暗；
- 法线折角：凸边提亮、凹边压暗，而且只画在朝光的那一侧。

![边缘](docs/images/iso_edges.png)

其余技巧：

- **子像素相机**：每帧把相机对齐像素网格，吸掉的残差在最后放大时补回去。静止物体完全不闪，镜头照样顺滑。
- **色阶光照**：太阳光分 3 档，阴影单次采样，点光源的衰减也分档。
- **云影**：硬边，同时考虑真实投影和平面假设。
- **精灵草**：存的是色阶偏移而不是颜色，所以和地面永远同一套色板。
- **树**：锯齿球负责投影，表面撒叶子精灵。
- **水**：解析求交，有反射、按像素的折射摆动、岸边 1 像素亮线。
- **昼夜**：四套时段色板按太阳高度插值。
- **火焰**：火芯、火舌、火星用不同帧率。
- **雨**：多层后处理。
- **跳帧角色动画和二阶动力学**：相机、转身、围巾都用它跟随。
- **抗锯齿像素放大**：出自 2023 年那期视频。

每一项的原理、公式和参数见 [references/techniques.md](references/techniques.md)。

## 常用操作（两套模板相同的部分）

| 键 | 作用 |
|---|---|
| 1–0（side 另有 L） | 逐项开关：子像素相机、描边、色阶、阴影、云影、精灵、水、反射、抗锯齿放大、遮挡剪影（side 的 L 是视差层） |
| G | 中间缓冲视图：法线、深度、边缘检测、类别 |
| T、`[` `]` | 时间流逝开关；每次 ±30 分钟 |
| R | 下雨 |
| 滚轮 / Z | 缩放 / 复位（停下后吸到整数倍） |
| H | 隐藏面板 |

URL 参数：`t=9.5`（几点）、`px=…`（出生位置）、`rain=1`、`dbg=3`、`off=outline,grass`；iso 另有 `yaw=45`，side 另有 `pitch=0`。

## 目录

```
pixel3d/
├── SKILL.md                    # 给 Claude 看的：何时用、流程、不能破坏的规则
├── README.md                   # 本文件
├── scripts/new_project.sh      # 从模板新建项目
├── templates/
│   ├── iso/                    # 俯视等距引擎 + 小岛示例
│   └── side/                   # 横版引擎 + 关卡示例
│       ├── index.html
│       ├── js/                 # core gl meshes sprites world shaders render player fx sky main
│       └── tools/              # shot.mjs ff_bench.mjs stability.js crop.py（iso 另有 hero_sheet.*）
├── references/
│   ├── techniques.md           # t3ssel8r 原始技巧 → 实现、公式、参数
│   ├── customize.md            # World 接口约定、加材质/道具/精灵/视差层/后处理
│   └── verify.md               # 验证命令、检查清单、踩过的坑
└── docs/images/                # README 截图
```

## 验证与性能（M4 Mac）

| | iso | side |
|---|---|---|
| 无头 Firefox，DPR 2 | 120 fps 封顶，每帧 CPU 约 0.3 ms | 120 fps 封顶，每帧 CPU 约 0.23 ms |
| 子像素稳定性（平移 3.4 像素）：吸附 / 不吸附 | 0.01% / 16.5% 的像素变化 | 0.01% / 2.19% 的像素变化 |
| 其他 | 所有开关和调试视图遍历一遍，没有 GL 报错 | 自动行走能走完全程 |

具体怎么跑这些检查，见 [references/verify.md](references/verify.md)。

## 来源

技巧整理自独立开发者 **t3ssel8r** 的 YouTube 开发日志（2020–2023，共 28 个视频）里他自己写的说明，比如 *Subpixel Camera*、*Pixel Art Block Shader*、*3D Pixel Art Water Shader*、*Cloud Shader*、*Giving Personality to Procedural Animations using Math*、*Crafting a Better Shader for Pixel Art Upscaling*。场景、角色、模型和代码全部是原创实现。
