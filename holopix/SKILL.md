---
name: holopix
description: >
  用用户自己的 Holopix AI（holopix.cn，游戏美术 AI 出图站）账号从命令行出图：一键成稿（选风格模型 + 提示词）、
  复用历史参数重出（任何模型）、超分放大、一键抠图、查积分/历史/风格模型、下载结果。
  复用 Firefox 里的 holopix 登录态，不用另外登录。
  触发词：holopix、holopix.cn、霍洛皮克斯、用 holopix 出图、一键成稿、风格模型出图、游戏美术出图、
  批量出素材图、抠图、超分、holopix 积分。
---

# Holopix 出图

脚本：`scripts/holopix.py`（相对本 skill 目录；uv 单文件脚本，直接执行，首次运行会自动装依赖）。

**前置条件**：装了 [uv](https://docs.astral.sh/uv/)；本机 Firefox 已登录 holopix.cn（macOS / Linux 的 Firefox profile 会自动查找）。

> ⚠ 非官方工具：调用的是 holopix 网页版自己用的内部接口，不是公开 API，网站升级随时可能失效。只能操作你自己的账号，自动化调用是否符合 holopix 用户协议请自行判断，风险自负。

每个命令把进度写到 stderr，最后在 stdout 输出一个 JSON（`ok`、`images[].file`、`clientId`、`pointsUsed`…），
用 JSON 判断结果，不要靠解析进度文字。

## 命令速查

```bash
H=scripts/holopix.py   # 在本 skill 目录下执行，或换成绝对路径
$H whoami                                # 会员、积分、积分清零时间
$H styles -q "水墨 等距" [--base SDXL|Flux|A1|Pony]   # 搜风格模型，拿 id（本地缓存 7 天，--refresh 刷新）
$H gen "英文提示词" -s 62 [-n 2] [-r 3:4] [--simple-bg] [--negative "..."] [--name 前缀] [-o 目录]
$H gen --like <clientId> "新提示词" [-n 1]  # 复用某次历史生成的全部参数，只换提示词
$H history [--artworks 5 --versions 5]   # 最近生成记录：clientId、模型、提示词、图片 URL
$H upscale --client <clientId> [--index 1] [--factor 2|4] [--kind cartoon|person]
$H cutout  --client <clientId> [--index 1]        # 输出带透明通道的 PNG
$H download --client <clientId>
```

- 默认存到 `~/Pictures/holopix/YYYY-MM-DD/`，`-o` 改目录，`--name` 改文件名前缀。
- `gen` 的结果统一归到作品「holopix-cli」，`--artwork 名字` 可改，作品不存在会自动新建。网页「我的作品」里能看到这些结果。
- `--set KEY=JSON` 能直接覆盖任意生成参数（如 `--set hdFix=true`、`--set faceDetail=true`）。这些参数都会多花积分，不要主动加。

## 积分规则（必须遵守）

- 出图前先跑 `whoami`，看积分余额和清零时间。
- 单次超过 4 张时，脚本要求加 `--yes`。加之前先问用户。
- 批量任务（多个提示词、多次 `gen`）开始前，把预计张数和积分告诉用户，等他确认。
- 结束时汇报实际消耗：每个命令的 JSON 里有 `pointsUsed`。

2026-11-29 实测消耗（Plus 会员）：

| 操作 | 积分 | 耗时 |
|---|---|---|
| 一键成稿，SDXL 风格，1 张 1024² | 1 | 100–200 s（大部分时间在排队） |
| 一键成稿，Flux / HOLO-V1 风格，1 张 | 3 | 约 150 s |
| 超分 2x（1024 → 2048） | 1 | 几秒 |
| 一键抠图 | 2 | 几秒 |

排队时间波动很大。`gen` 默认等 600 s（`--timeout` 可改）。WebSocket 断开后，脚本会自动改成按 clientId 轮询结果。超时并不代表任务失败，图片之后仍可能出现在 `history` 里，再用 `download --client` 取回。

## 工作流建议

1. **选风格**：先 `styles -q 关键词`。名称带 `HOLO-V1` 的是 Flux 底模，效果更好但更贵。SDXL / Pony 的便宜。
   例：`62 国风水墨45°单体建筑`（SDXL）、`1155 国风水墨等距场景 | HOLO-V1`（Flux）。
2. **写提示词**：用英文，一句话说清主体、视角、构图，例如 "single isolated object centered, plain background, no text"。
   要做精灵或素材时，加 `--simple-bg`，再跑 `cutout` 去背景。
3. **先试 1 张**：确认风格对了再加 `-n`。看图时用 `sips -Z 512 -s format jpeg x.png --out x.jpg` 缩小后再读，原图超过 1 MB。
4. **其他模型**（Midjourney、全能编辑 V2/V3/V3.6、Seedream、Banana 等）：脚本只把一键成稿（module 1）做成了一等命令。
   用其他模型时，让用户先在网页里用该模型出一张，然后 `history` 拿到 clientId，再 `gen --like <clientId> "新提示词"`。
   这样复用的是网页发出的真实参数。走的是同一个 WebSocket 通道，但除一键成稿外的模型**还没实测过**，第一次跑时盯一下结果。

## 还不支持

- 上传本地参考图、垫图、局部重绘（需要阿里云 OSS 上传流程，还没做）。
  `--like` 复用的历史参数里如果已经带了参考图 URL，会照原样带上。
- 视频、3D 模块。

## 原理与排错

- 登录态：从所有 Firefox profile 的 `cookies.sqlite` 里，取 holopix.cn 最近使用的 `token_prod`（JWT，有效期约 15 天）。
  报「登录已过期」时，让用户在 Firefox 打开 holopix.cn 刷新一下。也可以设置环境变量 `HOLOPIX_TOKEN` 指定 token。**不要把 token 打印出来。**
- REST 接口：`https://holopix.cn/pino_service_api/...`，请求体是 `{"data": {...}}` 经 AES-128-CBC 加密（key=iv=`igC9gJ5tXyxS76Ne`，
  写在前端 bundle 里），再作为 JSON 字符串 POST；响应也是加密字符串；请求头带 `token`。
- 出图：连 `wss://holopix.cn/pino_service_api/websocket/{clientId}`（Cookie 带 token_prod），发送加密后的参数 JSON。
  服务端依次回 `conn_success` → `{"status":1}` 排队 → `2` 生成中 → `3` 带 `images[]`。负数状态是错误码，脚本里有对照表。
- 超分：`/aiApi/superImg`，同一个请求反复 POST 来轮询，直到 status=3。
  抠图：`/aiApi/remBg` 提交后，用 `/api/artwork/versionInfoByClientId` 轮询结果。
- 依据的前端版本是 pino 6.16.2（2026-11）。网站升级后如果报「解密失败」或参数错误，重新下载
  `https://holopix.cn/home` 引用的 `index-*.js`、`public-*.js`，搜索 `lJ=`（密钥）、`pino_service_api/websocket`、`I$e=`（一键成稿默认参数）对照修改。
- 缓存：`~/.cache/holopix/`，里面是 `styles.json` 和 `artworks.json`（作品名 → id）。
