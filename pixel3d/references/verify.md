# 验证与踩坑

## 命令（在项目目录里）

```bash
# 截图（无头 Chrome，DPR 2，和 Retina 屏一致）；--steps 先按固定步长推进几帧，--eval 可以多次
# 需要 playwright-core：项目里 npm i -D playwright-core，或 PW_CORE=<装了它的目录>；Chrome 路径可用 CHROME_PATH 覆盖
node tools/shot.mjs shots/a.png "t=9.5&px=56" 1440 900 2 --steps 60 --eval "document.getElementById('ui').classList.add('hide')"
# 放大看局部像素（需要 Pillow：pip install pillow）
python tools/crop.py shots/a.png shots/c.png 1600 700 600 400 1.5
# 子像素稳定性：吸附时 changedPct 应 <0.1%；不吸附时应明显变大（iso 约 16%，side 约 2%）
node tools/shot.mjs /tmp/x.png "t=9.5" 1440 900 2 --steps 5 --eval "$(cat tools/stability.js)"
# Firefox 帧时间（无头 Firefox 走 WebDriver BiDi，DPR 2）
node tools/ff_bench.mjs "t=20.5" "P3.debug.st.auto=[1,0]" 5
```

页面调试入口：

- `P3.debug.st`：全部状态，包括 `opt.*` 开关、`dbg` 视图编号、`hour`、`rain`、`zoomT`、`auto`。
- `P3.debug.step(n, dt)`：按固定步长同步推进 n 帧并渲染，适合可复现的测试。

## 每轮检查清单

- [ ] 白天、黄金时刻、夜晚、雨天四张截图；iso 再加一张转 45° 的，side 再加湖边、遗迹、海边几处。
- [ ] 放大局部检查：
  - 描边是 1 像素宽；
  - 精灵像素没有被拉伸；
  - 地表没有脏斑和噪点；
  - 材质边界不是方格锯齿。
- [ ] 跑 stability.js。
- [ ] 遍历所有开关：`for (const k in st.opt)` 逐个关掉，`dbg` 0–4 都看一遍，`zoomT` 0.55 → 2.6 → 1；控制台不能有 GL 报错。
- [ ] 跑 ff_bench：要 ≥ 60 fps，且没有超过 33 ms 的尖峰。
- [ ] side 模式：自动行走 `st.auto=[1,0]`，卡住就跳，能走到关卡末端。
- [ ] iso 模式：WASD 走一圈，碰撞合理，浅水能蹚。

## 踩过的坑

- **“Mismatch between texture format and sampler type”**：XRAY / SHADOW 变体编译时把采样器优化掉了，后面的程序还沿用着上一个程序绑在同一纹理单元上的纹理。解决：`use()` 时重新绑定这个程序上次设置过的纹理。
- **缩小时报“use a deleted object”**：重新分配渲染目标后，程序里还记着旧纹理。`alloc()` 里要把这些记录清空。
- **黑色的花**：用 `vnoise * 3.99` 当数组下标会取到 undefined，变成 NaN 材质。下标乘 2.999，或者先 clamp。
- **测试里比较平移的方向搞反**：相机往右移 k 像素时，画面内容是往左移的。比较时要用 `B[x − k]`，不是 `B[x + k]`。
- **按格子分配材质，45° 看过去像楼梯**：用每单位 8 纹素的遮罩纹理，着色器和草的布置读同一张。
- **水面看着像游泳池**：岸边一圈沙、八边形轮廓、四周全是崖壁，三样凑在一起就像泳池。解决：降低水位让岸墙变薄；池子周围做成一圈同层的草沙混合缓坡；形状加噪声。
- **side：正面大片闪动**：正面的 N·L 刚好落在 0.5 的档位阈值附近，云影一过就整片跳档。要么把太阳 z 分量拉大，要么把阈值移开。
- **side：倒影里只看到泥墙**：水面后面是山脊。把湖后面的山脊压到水面以下。
- **side：前景树干竖贯整个屏幕**：很抢眼。前景只放矮的蕨类和草丛，而且要压成暗剪影。
- **自动测试走进了海里**：`st.auto` 在后面的步骤里一直开着。测完要设 `st.auto = null`。
- **`$var（` 让 bash 报 unbound variable**：全角括号会被当成变量名的一部分，要写成 `${var}`。
