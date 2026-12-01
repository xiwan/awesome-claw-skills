# 定制：World 接口约定、加东西的位置、可调参数

## World 接口约定（render.js / main.js / player.js / fx.js 读这些）

两种模式都要提供：

| 字段 | 含义 |
|---|---|
| `W.build()` | 生成全部几何，返回并写入 `W.meshData = { terrain, props, caster, sprites }`（Float32Array；网格每顶点 9 个 float：pos3、nrm3、mat、aux、auxY；精灵每实例 14 个 float，见下） |
| `W.WATER_Y` | 水面高度。不要水就设很低，或者关掉 `opt.water` |
| `W.lights` | `[{ p:[x,y,z], c:[r,g,b], r:半径, fire?:true }]`，每帧最多用 8 个（side 模式只取焦点 ±30 以内的） |
| `W.fire` | 火焰精灵的位置（可选） |
| `W.spawn` | 出生点 |
| `W.fireflySpots` | `[[x, z, 半径], …]` 萤火虫聚集区（可选） |
| `W.N` | 地图尺寸：iso 是格子数，side 是关卡长度 |
| `W.MASK_SIZE`、`W.mask` | 地表材质遮罩（R8）；side 模式给一张 1×1 的占位即可 |
| `W.grassCount` | 统计用 |

只有 iso 模式需要：

- `W.levelAt(x, z)`：整数层级
- `W.groundY(x, z)`：走路用的地面高度，含台阶
- `W.walkable(x, z, fromY)`
- `W.colliders = [{ x, z, r }]`

只有 side 模式需要：

- `W.L`：关卡长度
- `W.groundAt(x)`：地面高度，含桥
- `W.WATER_Z`、`W.WATER_BACK`：水的前立面 z 和后边界
- `W.layers = [{ name, k, kY, baseY, fog, fg?, mesh }]`：最多 3 个背景层加 1 个前景层，顺序是远到近，前景放最后

## 材质

1. 在 `P3.MAT` 里加一个 id（`RAMPS` 最多 32 行）。
2. 在 `P3.RAMPS` 里加 5 级色：最暗、阴影、基色、亮、高光。规则：
   - 阴影偏冷（偏蓝紫），亮部偏暖（偏黄）。
   - 相邻两级的明度差大约 12–18%。
   - 高光那一级只在边缘高光和精灵尖端出现。
3. 要图案的话，在 `shaders.js meshFS` 的材质分支里加：
   - 先算 `g = floor(pq·8)/8`，图案按世界纹素量化；`pq` 在正面取 xy，在顶面取 xz。
   - 输出 `off`（色阶偏移，−2…+2），或者直接把 `m` 换成别的材质，比如青苔。
   - 不要直接改颜色。
4. 类别 `cls` 决定描边规则：0 地形、1 草、2 树叶（只要深度边）、3 道具、4 角色、5 发光（不描边）、6 遮挡剪影。

## 道具（`P3.Build`）

- `box(T(pos, ry, rx, rz, scale), sx, sy, sz, mat, { topMat, noBottom })`
- `frustum(m, w0, w1, h, mat, sides = 4, rot)`：棱锥或截锥。山、屋顶、灯笼顶都用它。
- `prism(m, r0, r1, h, sides, mat)`：多边棱柱，用来做树干。
- `sphere(c, r, mat, { sub, jag, seed, flat, squash, aux })`：
  - 岩石：`flat: true, jag: .22`
  - 树冠的阴影投射体：`jag: .2`
  - 树冠的填充球：`flat: false, aux: -1`
  - 远景树：`aux: .5`，会自动加叶团噪声
- `extrude(pts, z0, z1, yb, topMatFn, frontMatFn)`：只有 side 模式有，用剖面折线拉伸出地形。
- 发光材质 `M.EMISSIVE` 的颜色取时段色板里的 `emis`，夜里变亮。
- 树的写法照抄 `world.js` 里的 `trees()` 或 `tryTree`：
  - 锯齿球进 `CAST`（只投阴影）。
  - 填充球进主网格。
  - 叶子精灵在 `buildSprites()` 里沿球面撒。

## 精灵

- 实例数据是 14 个 float：`[x, y, z, nx, ny, nz, 起始格, 帧数, 材质, 种类, 相位, 额外, 0, 0]`。种类：0 草、1 花、2 树叶。
- 图集是 8×8 的格子，32 列 × 8 行。像素值含义：0 透明，1/2/3/4 是色阶偏移 −1/0/+1/+2，5 花瓣，6 花芯。
- 草：前 4 帧随风摆，第 5、6 帧是被踩向左、右。叶子有 2 帧。
- 新增一种精灵：在 `sprites.js` 里画新格子，在 `P3.SPR` 里登记起始格；需要新动画规则时，在 `spriteVS` 里按种类加帧选择逻辑。

## 时段色板（`sky.js`）

- day / golden / dusk / night 四套 key，字段有：`sunTint`、`shadowTint`、`cloud`、`sky`、`skyHi`、`shallow`、`deep`、`foam`、`refl`、`lamp`、`emis`。side 模式另有 `skyTop`、`skyHor`、`sunC`、`cloudC`。
- 按太阳高度插值，分段点在 26°、9°、−1°、−9°。想改某个时段的气氛，只动那一套 key。
- 下雨时 `main.js` 会把阳光压暗、去掉云影、压暗天空、点亮灯；闪电是两下。

## 可调参数

| 参数 | 位置 | 默认 |
|---|---|---|
| 每单位像素 `ppu` | `render.js R.ppu` | 16 |
| 内部行数 | `main.js baseScale`（devH/330） | 约 330 |
| 俯角 | iso `st.pitch` / side `?pitch=` | 30° / 0° |
| 深度描边阈值 | `outlineFS`（`dz > .34`） | 0.34 单位 |
| 法线边阈值 | `outlineFS`（`dot < .8`） | 约 37° |
| 光照档位 | `shade()`（`.5` / `.16`） | 3 档 |
| 点光源档数 | `shade()`（`floor(a*4+.3)/4`） | 4 档 |
| 阴影图 | `R.shadowSize`；覆盖范围在 `sunMatrix` 的 `half` | 2048；iso 覆盖整图，side 是焦点 ±30 |
| 草的密度 | iso `buildSprites` 每格 9 个点 / side `grassOn(dens)` | |
| 相机跟随 | `main.js` 里各个 `P3.SOD(f, ζ, r)` | |

## 加后处理

- iso：在 `render.js` 的“雨”那一步后面，加一个 B → A 的全屏 pass，最后放大时采样 A。
- side：直接写进 `compFS`，它在设备分辨率下运行。要锚定到像素网格的话，用 `floor(frag/uScale) + floor(uCamPx)`。
- 新 pass 读取的纹理不能同时挂在它正在写的 FBO 上（会形成反馈环）。
- 不同程序共用纹理单元，所以每次 `set` 采样器都会记下纹理，`use()` 时重新绑上；重新分配渲染目标时，要清掉这些记录。
