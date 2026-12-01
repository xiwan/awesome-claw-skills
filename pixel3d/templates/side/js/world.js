'use strict';
// 侧视世界：x 向右、y 向上、z 朝向镜头（玩家在 z=0 平面上走）。
// 主层 = 可走的地面剖面 + 后面的山脊 + 道具/树/草；另有 4 个视差层（远山 / 丘陵 / 林线 / 前景），各自一套坐标。
P3.World = (() => {
  const M = P3.MAT;
  const L = 200;
  const W = {
    N: L, L, WATER_Y: 0.6, WATER_Z: 1.3, WATER_BACK: -3.1, Z_FRONT: 1.5, Z_BACK: -3.0,
    colliders: [], lights: [], trees: [], spawn: [8, 0, 0], fireflySpots: [], layers: [],
  };
  const R = P3.rng(20261202);
  const T = P3.m4.trs;

  // ---- 主地面剖面（只用平地、2:1 和 1:1 坡，像素线最干净） ----
  const MAIN = [
    [-30, 2], [8, 2], [10, 3], [14, 3], [16, 2], [28, 2], [34, 5], [36, 5], [36, 6], [66, 6], [66, 4.5], [72, 1.5],
    [78, 1.5], [80.5, -8], [109.5, -8], [112, 1.5], [120, 1.5], [124, 3.5], [140, 3.5], [142, 2.5], [152, 2.5], [155, 1],
    [172, 1], [178, -3], [240, -3],
  ];
  const RIDGE = [
    [-30, 4.5], [6, 4.5], [12, 7.5], [20, 7.5], [24, 5.5], [42, 5.5], [48, 8.5], [56, 8.5], [60, 7], [74, 7], [79, -1.5], [109, -1.5], [113, 5], [118, 5], [124, 8], [132, 8], [136, 6.5], [150, 6.5], [156, 3.5], [170, 3.5], [176, 0.5], [240, 0.5],
  ];
  function profY(pts, x) {
    let best = -1e9;
    for (let i = 0; i < pts.length - 1; i++) {
      const [xa, ya] = pts[i], [xb, yb] = pts[i + 1];
      if (x < xa - 1e-9 || x > xb + 1e-9) continue;
      const y = xb - xa < 1e-6 ? Math.max(ya, yb) : ya + ((yb - ya) * (x - xa)) / (xb - xa);
      best = Math.max(best, y);
    }
    return best;
  }
  const BRIDGE = { x0: 76.5, x1: 113.5, y: 1.5 };
  W.groundAt = (x) => {
    let y = profY(MAIN, x);
    if (x >= BRIDGE.x0 && x <= BRIDGE.x1) y = Math.max(y, BRIDGE.y);
    return y;
  };
  W.groundY = (x) => W.groundAt(x);
  W.levelAt = (x) => W.groundAt(x);
  const RUINS = [40, 66], BEACH = 153;
  const topMat = (x) => (x > RUINS[0] && x < RUINS[1] ? M.PAVING : x > BEACH || (x > 79 && x < 111) ? M.SAND : M.GRASS);
  const frontMat = (x) => (x > BEACH ? M.SAND : M.CLIFF);

  // ---- 主层道具 ----
  function trees(B, CAST, x0, x1, count, zr, yfn, opts = {}) {
    let n = 0;
    for (let k = 0; k < count * 12 && n < count; k++) {
      const x = x0 + R() * (x1 - x0);
      if (W.trees.some((t) => Math.abs(t.x - x) < (opts.gap || 3.2) && t.layer === (opts.layer || 0))) continue;
      const z = zr[0] + R() * (zr[1] - zr[0]);
      const y = yfn(x);
      if (y < W.WATER_Y + 0.3) continue;
      if (yfn(x - 0.8) !== y && yfn(x + 0.8) !== y) continue;
      const sp = R() < 0.5 ? M.LEAF : M.LEAF2;
      const th = (opts.h || 1.7) + R() * 1.0, tr = 0.17 + R() * 0.07;
      B.prism(T([x, y, z], R() * 3), tr * 1.25, tr * 0.85, th + 0.4, 6, M.BARK);
      const r0 = (opts.r || 1.3) + R() * 0.45;
      const balls = [[x, y + th + r0 * 0.55, z, r0]];
      const nb = 1 + Math.floor(R() * 2.2);
      for (let b = 0; b < nb; b++) {
        const a = R() * 6.28, rr = r0 * (0.55 + R() * 0.2);
        balls.push([x + Math.cos(a) * r0 * 0.8, y + th + r0 * (0.1 + R() * 0.6), z + Math.sin(a) * r0 * 0.5, rr]);
      }
      W.trees.push({ x, z, y, sp, balls, layer: opts.layer || 0 });
      for (const [bx, by, bz, br] of balls) {
        if (CAST) CAST.sphere([bx, by, bz], br * 1.02, M.LEAF, { sub: 2, jag: 0.2, seed: Math.floor(bx * 31 + bz * 7), flat: true });
        B.sphere([bx, by, bz], br * 0.9, sp, { sub: 2, jag: 0.06, seed: 3, flat: false, aux: -1 });
      }
      n++;
    }
  }
  function buildMain() {
    const B = new P3.Build(), CAST = new P3.Build();
    B.extrude(MAIN, W.Z_BACK, W.Z_FRONT, -9, topMat, frontMat);
    B.extrude(RIDGE, -9, -3.2, -9, (x) => M.GRASS, () => M.CLIFF);
    // 海底（远端）
    B.quad([-60, -3, -14], [-60, -3, 2], [300, -3, 2], [300, -3, -14], [0, 1, 0], M.SAND);
    // 桥：木板、桩、扶手
    for (let x = BRIDGE.x0; x < BRIDGE.x1 - 0.1; x += 0.55) B.box(T([x + 0.25, BRIDGE.y - 0.12, 0]), 0.5, 0.24, 2.0, M.WOOD);
    for (let x = BRIDGE.x0 + 0.5; x <= BRIDGE.x1; x += 4) {
      for (const z of [-0.95, 0.95]) B.box(T([x, (-8.2 + 2.1) / 2, z]), 0.22, 10.3, 0.22, M.WOOD);
    }
    for (const z of [-0.95, 0.95]) B.box(T([(BRIDGE.x0 + BRIDGE.x1) / 2, BRIDGE.y + 0.55, z]), BRIDGE.x1 - BRIDGE.x0, 0.1, 0.1, M.WOOD);
    // 遗迹（台地 x 40–66，y=6）
    const y6 = 6;
    const pillar = (x, z, h, broken) => {
      B.box(T([x, y6 + 0.12, z]), 0.8, 0.24, 0.8, M.RUIN);
      B.box(T([x, y6 + 0.24 + h / 2, z], R() * 0.2), 0.52, h, 0.52, M.RUIN);
      if (!broken) B.box(T([x, y6 + 0.24 + h + 0.12, z]), 0.78, 0.24, 0.78, M.RUIN);
    };
    pillar(43, -2.2, 2.4, false); pillar(46.5, -2.2, 1.1, true); pillar(50, -2.2, 2.4, false); pillar(61.5, -2.2, 0.8, true);
    B.box(T([47.5, y6 + 0.25, -1.0], 0.3, 0, 1.5708), 0.5, 1.2, 0.5, M.RUIN);
    // 牌坊（在玩家身后）
    for (const x of [54.2, 58.2]) { B.box(T([x, y6 + 0.15, -1.1]), 0.75, 0.3, 0.75, M.RUIN); B.box(T([x, y6 + 1.45, -1.1]), 0.5, 2.3, 0.5, M.RUIN); }
    B.box(T([56.2, y6 + 2.72, -1.1]), 5.0, 0.32, 0.62, M.RUIN);
    B.box(T([56.2, y6 + 2.98, -1.1]), 5.6, 0.18, 0.78, M.RUIN);
    B.box(T([56.2, y6 + 2.3, -1.1]), 3.6, 0.2, 0.4, M.RUIN);
    // 前排断柱（挡住玩家 → 抖动剪影）
    B.box(T([63.5, y6 + 0.12, 1.0]), 0.8, 0.24, 0.8, M.RUIN);
    B.box(T([63.5, y6 + 0.9, 1.0], 0.15), 0.55, 1.6, 0.55, M.RUIN);
    // 残墙
    for (let k = 0; k < 5; k++) { if (k === 2) continue; const x = 41.5 + k * 1.6, h = 0.5 + R() * 0.8; B.box(T([x, y6 + h / 2, -2.75]), 1.5, h, 0.45, M.RUIN, { topMat: M.MOSS }); }
    // 祭坛 + 火盆
    B.box(T([48.5, y6 + 0.3, -1.4]), 1.6, 0.6, 1.0, M.RUIN);
    B.box(T([48.5, y6 + 0.75, -1.4]), 0.7, 0.3, 0.7, M.LANTERN);
    W.fire = [48.5, y6 + 0.9, -1.4];
    W.lights.push({ p: [48.5, y6 + 1.4, -1.0], c: [1.0, 0.62, 0.3], r: 6, fire: true });
    // 台阶（36 处的崖）
    for (let k = 1; k <= 4; k++) B.box(T([36 - (k - 0.5) * 0.25, 5 + (k * 0.25) / 2, -0.8]), 0.25 * (5 - k) + 0.01, k * 0.25, 1.4, M.RUIN, { noBottom: true });
    // 石灯笼
    const lantern = (x, y, z) => {
      B.box(T([x, y + 0.12, z]), 0.62, 0.24, 0.62, M.LANTERN);
      B.box(T([x, y + 0.55, z]), 0.24, 0.65, 0.24, M.LANTERN);
      B.box(T([x, y + 0.92, z]), 0.5, 0.1, 0.5, M.LANTERN);
      B.box(T([x, y + 1.13, z]), 0.32, 0.32, 0.32, M.EMISSIVE);
      B.frustum(T([x, y + 1.29, z]), 0.78, 0.12, 0.3, M.LANTERN);
      W.lights.push({ p: [x, y + 1.15, z + 0.3], c: [1.0, 0.78, 0.45], r: 3.8 });
    };
    lantern(41.2, y6, -0.6); lantern(64.6, y6, -0.6); lantern(75.5, 1.5, -1.2); lantern(114.5, 1.5, -1.2); lantern(26, 2, -1.6);
    // 树
    const gy = (x) => profY(MAIN, x);
    trees(B, CAST, 1, 30, 6, [-2.6, 0.6], gy);
    trees(B, CAST, 115, 152, 9, [-2.6, 0.9], gy, { gap: 2.6 });
    trees(B, CAST, 60, 66, 1, [-2.6, -1.8], gy);
    trees(B, CAST, 0, 170, 18, [-7.2, -4.2], (x) => profY(RIDGE, x), { gap: 5, h: 1.4, r: 1.2, layer: 2 });
    // 石头
    for (let k = 0; k < 40; k++) {
      const x = R() * 175;
      if (x > 76 && x < 114) continue;
      const y = profY(MAIN, x); if (y < 0.8) continue;
      const r = 0.2 + R() * R() * 0.7, z = W.Z_BACK + 0.4 + R() * (W.Z_FRONT - W.Z_BACK - 0.6);
      B.sphere([x, y + r * 0.35, z], r, M.ROCK, { sub: r > 0.5 ? 1 : 0, jag: 0.22, seed: k + 5, squash: 0.75 });
    }
    W.fireflySpots = [[95, 0, 16], [130, 0, 14], [50, 0, 10]];
    return { main: B.data(), caster: CAST.data() };
  }

  function buildSprites() {
    const out = [];
    const SP = P3.SPR;
    const push = (p, n, cell, frames, mat, kind, phase) => out.push(p[0], p[1], p[2], n[0], n[1], n[2], cell, frames, mat, kind, phase, 0, 0, 0);
    const Rg = P3.rng(77);
    const grassOn = (pts, x0, x1, z0, z1, dens, okX) => {
      for (let x = x0; x < x1; x += 1 / dens) {
        const xx = x + Rg() / dens;
        if (!okX(xx)) continue;
        const y = profY(pts, xx);
        if (Math.abs(profY(pts, xx - 0.15) - y) > 0.3 || Math.abs(profY(pts, xx + 0.15) - y) > 0.3) continue;
        const bare = P3.fbm(xx * 0.25 + 11, 3, 3);
        if (bare < 0.33 || Rg() > 0.3 + bare) continue;
        const z = z0 + Rg() * (z1 - z0);
        const sl = (profY(pts, xx + 0.1) - profY(pts, xx - 0.1)) / 0.2;
        const n = P3.v3.norm([-sl, 1, 0]);
        if (Rg() < 0.05) push([xx, y, z], n, SP.FLOWER + Math.floor(Rg() * 3) * 6, 4, [M.F_PINK, M.F_WHITE, M.F_YELLOW][Math.floor(Rg() * 2.999)], 1, Rg());
        else push([xx, y, z], n, SP.GRASS + Math.floor(Rg() * 4) * 6, 4, Rg() < 0.08 ? M.MOSS : M.GRASS, 0, Rg());
      }
    };
    grassOn(MAIN, -20, 175, W.Z_BACK + 0.1, W.Z_FRONT - 0.05, 34, (x) => topMat(x) === M.GRASS);
    grassOn(RIDGE, -20, 175, -8.6, -3.3, 16, () => true);
    W.grassCount = out.length / 14;
    for (const t of W.trees) for (const [bx, by, bz, br] of t.balls) {
      const n = Math.round(4 * Math.PI * br * br * 7.5);
      for (let k = 0; k < n; k++) {
        const yy = 1 - (2 * (k + 0.5)) / n, rr = Math.sqrt(1 - yy * yy), a = k * 2.399963 + Rg() * 0.3;
        let d = P3.v3.norm([Math.cos(a) * rr + (Rg() - 0.5) * 0.12, yy + (Rg() - 0.5) * 0.12, Math.sin(a) * rr + (Rg() - 0.5) * 0.12]);
        if (d[1] < -0.55) continue;
        const rad = br * (0.98 + Rg() * 0.1);
        push([bx + d[0] * rad, by + d[1] * rad, bz + d[2] * rad], d, SP.LEAF + Math.floor(Rg() * 4) * 2, 2, t.sp, 2, Rg());
      }
    }
    return new Float32Array(out);
  }

  // ---- 视差层：k = 跟随主相机的比例（远 → 小），kY 竖直跟随比例，baseY 层相机的基准高度，fog 混向地平线色 ----
  function buildLayers() {
    const Rl = P3.rng(4242);
    // 远山
    {
      const B = new P3.Build();
      for (let x = -40; x < 90; x += 6 + Rl() * 6) {
        const w = 10 + Rl() * 7, h = 6 + Rl() * 7, z = -3 + Rl() * 3, rot = 0.25 + Rl() * 0.5;
        B.frustum(T([x, -2, z]), w, 0, h + 2, M.MOUNTAIN, 4, rot);
        if (h > 9) B.frustum(T([x, -2 + (h + 2) * 0.7, z]), w * 0.31, 0, (h + 2) * 0.3 + 0.02, M.SNOW, 4, rot);
      }
      W.layers.push({ name: '远山', k: 0.1, kY: 0.04, baseY: 6.5, fog: 0.3, mesh: B.data() });
    }
    // 丘陵 + 圆树
    {
      const B = new P3.Build();
      const pts = [[-40, 2]];
      let x = -40, y = 2;
      while (x < 140) {
        const r = Rl();
        const len = 2 + Math.floor(Rl() * 5);
        if (r < 0.4) { x += len; } else if (r < 0.7 && y < 6) { x += len; y += len / 2; } else if (y > 1) { x += len; y = Math.max(1, y - len / 2); } else x += len;
        pts.push([x, y]);
      }
      B.extrude(pts, -3, 0.5, -10, () => M.HILL, () => M.HILL);
      for (let k = 0; k < 40; k++) {
        const tx = -35 + Rl() * 170, ty = profY(pts, tx), z = -2.2 + Rl() * 2, r = 0.9 + Rl() * 0.8;
        B.prism(T([tx, ty, z]), 0.16, 0.12, 1 + r * 0.6, 5, M.BARK);
        B.sphere([tx, ty + 1 + r * 0.9, z], r, Rl() < 0.5 ? M.LEAF : M.LEAF2, { sub: 2, jag: 0.1, seed: k, flat: false, aux: 0.5 });
      }
      W.layers.push({ name: '丘陵', k: 0.3, kY: 0.12, baseY: 6.5, fog: 0.32, mesh: B.data() });
    }
    // 林线 + 一座旧塔
    {
      const B = new P3.Build();
      const pts = [[-40, 1.5], [240, 1.5]];
      B.extrude(pts, -3, 0.5, -10, () => M.GRASS, () => M.CLIFF);
      for (let k = 0; k < 70; k++) {
        const tx = -35 + Rl() * 200, z = -2.5 + Rl() * 2.4, r = 1.0 + Rl() * 0.9, th = 1.5 + Rl() * 1.6;
        B.prism(T([tx, 1.5, z]), 0.2, 0.14, th + 0.5, 6, M.BARK);
        B.sphere([tx, 1.5 + th + r * 0.6, z], r, Rl() < 0.5 ? M.LEAF : M.LEAF2, { sub: 2, jag: 0.1, seed: k + 50, flat: false, aux: 0.5 });
        if (Rl() < 0.5) B.sphere([tx + (Rl() - 0.5) * r, 1.5 + th + r * 1.2, z + 0.2], r * 0.65, M.LEAF2, { sub: 2, jag: 0.1, seed: k + 90, flat: false, aux: 0.5 });
      }
      B.box(T([62, 1.5 + 4.5, -1.5]), 2.6, 9, 2.6, M.RUIN);
      B.box(T([62, 1.5 + 9.2, -1.5]), 3.2, 0.4, 3.2, M.RUIN);
      B.frustum(T([62, 1.5 + 9.4, -1.5]), 3.4, 0.1, 2.6, M.ROOF);
      W.layers.push({ name: '林线', k: 0.58, kY: 0.3, baseY: 5.2, fog: 0.16, mesh: B.data() });
    }
    // 前景（比主层动得快，画成暗剪影）
    {
      const B = new P3.Build();
      for (let x = -20; x < 300; x += 9 + Rl() * 14) {
        const y = -4.5 + Rl() * 1.2;
        for (let f = 0; f < 7; f++) {
          const a = -1.2 + (f / 6) * 2.4 + (Rl() - 0.5) * 0.3, len = 1.6 + Rl() * 1.4;
          B.box(T([x + Math.sin(a) * len * 0.5, y + Math.cos(a) * len * 0.5, 0], 0, 0, -a), 0.22, len, 0.1, M.FERN);
        }
      }
      W.layers.push({ name: '前景', k: 1.45, kY: 1.2, baseY: 4, fog: 0, fg: true, mesh: B.data() });
    }
  }

  W.build = () => {
    const m = buildMain();
    buildLayers();
    W.meshData = { terrain: m.main, props: new Float32Array(0), caster: m.caster, sprites: buildSprites() };
    // 主层没有材质遮罩（侧视看不到顶面），给一张 1×1 的占位
    W.MASK_SIZE = 1; W.mask = new Uint8Array(1);
    return W.meshData;
  };
  W.profY = profY;
  W.MAIN = MAIN;
  return W;
})();
