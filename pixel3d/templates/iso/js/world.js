'use strict';
// 世界：整数高度图（角点）→ marching squares 台地网格；小路、池塘、神社台地；树、石头、遗迹、草的布置
P3.World = (() => {
  const N = 64;
  const M = P3.MAT;
  const W = { N, WATER_Y: -0.12, colliders: [], lights: [], trees: [], spawn: [33.5, 0, 52.5], fireflySpots: [[40, 41, 9], [24, 21, 10]] };
  const H = new Int8Array((N + 1) * (N + 1));
  const hc = (i, j) => (i < 0 || j < 0 || i > N || j > N ? -2 : H[j * (N + 1) + i]);

  const PATH = [[33.5, 60], [33.2, 51], [30.5, 43], [27.5, 35.5], [24, 28.5]];
  const SHRINE = [24, 21];
  function distPath(x, z) {
    let best = 1e9;
    for (let k = 0; k < PATH.length - 1; k++) {
      const [ax, az] = PATH[k], [bx, bz] = PATH[k + 1];
      const vx = bx - ax, vz = bz - az;
      const t = P3.clamp(((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz), 0, 1);
      best = Math.min(best, Math.hypot(x - ax - vx * t, z - az - vz * t));
    }
    return best;
  }
  const shrineO = (x, z) => { const sx = Math.abs(x - SHRINE[0]), sz = Math.abs(z - SHRINE[1]); return Math.max(Math.max(sx, sz), (sx + sz) / 1.38); };
  const pondD = (x, z) => Math.hypot((x - 40) / 4.6, (z - 41) / 3.3) + (P3.fbm(x * 0.45 + 4, z * 0.45 - 2, 3) - 0.5) * 1.1;

  function designHeight(x, z) {
    const dx = x - 32, dz = (z - 32) * 1.06;
    const ang = Math.atan2(dz, dx);
    const d = Math.hypot(dx, dz) + (P3.fbm(Math.cos(ang) * 1.4 + 5, Math.sin(ang) * 1.4 + 5, 3) - 0.5) * 10 + (P3.fbm(x * 0.09, z * 0.09, 3) - 0.5) * 3;
    let h = d > 27.5 ? -2 : d > 25.6 ? -1 : d > 23.2 ? 0 : 1;
    if (h === 1) {
      const n = P3.fbm(x * 0.075 + 3.1, z * 0.075 + 7.7, 4);
      const ne = (x - 32 - (z - 32)) / 24;
      const v = (n - 0.45) * 6 + ne * 2.4 - Math.max(0, d - 16) * 0.45;
      h += Math.max(0, Math.min(3, Math.floor(v)));
    }
    const o = shrineO(x, z);
    if (o <= 5.0) h = 2;
    else if (o <= 7.2) h = 1;
    const pd = pondD(x, z);
    if (pd < 1) h = -1;
    else if (pd < 2.3 && h > 0 && distPath(x, z) > 2.2) h = 0;
    else if (pd < 3.0 && h > 1) h = 1;
    if (distPath(x, z) < 1.6 && o > 5.0 && h > 1) h = 1;
    return h;
  }

  function genHeights() {
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) H[j * (N + 1) + i] = designHeight(i, j);
    // 去掉孤立的单角尖刺（看起来像噪点）
    for (let pass = 0; pass < 2; pass++) {
      for (let j = 1; j < N; j++) for (let i = 1; i < N; i++) {
        const h = hc(i, j);
        const nb = [hc(i - 1, j), hc(i + 1, j), hc(i, j - 1), hc(i, j + 1)];
        if (nb.every((v) => v < h)) H[j * (N + 1) + i] = Math.max(...nb);
        else if (nb.every((v) => v > h)) H[j * (N + 1) + i] = Math.min(...nb);
      }
    }
  }

  // ---- marching squares：每个格子在某一层的“内部”多边形 ----
  const CC = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const EE = [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]];
  function cellPolys(ins) {
    const c = (k) => ({ x: CC[k][0], z: CC[k][1], m: false });
    const e = (k) => ({ x: EE[k][0], z: EE[k][1], m: true });
    if (ins[0] && ins[2] && !ins[1] && !ins[3]) return [[c(0), e(0), e(3)], [c(2), e(2), e(1)]];
    if (ins[1] && ins[3] && !ins[0] && !ins[2]) return [[c(1), e(1), e(0)], [c(3), e(3), e(2)]];
    const poly = [];
    for (let k = 0; k < 4; k++) {
      const n = (k + 1) % 4;
      if (ins[k]) poly.push(c(k));
      if (ins[k] !== ins[n]) poly.push(e(k));
    }
    return poly.length ? [poly] : [];
  }
  const cornersOf = (i, j) => [hc(i, j), hc(i + 1, j), hc(i + 1, j + 1), hc(i, j + 1)];
  function inPoly(poly, u, v) {
    let pos = 0, neg = 0;
    for (let k = 0; k < poly.length; k++) {
      const a = poly[k], b = poly[(k + 1) % poly.length];
      const cr = (b.x - a.x) * (v - a.z) - (b.z - a.z) * (u - a.x);
      if (cr > 1e-6) pos++; else if (cr < -1e-6) neg++;
    }
    return !(pos && neg);
  }
  W.levelAt = (x, z) => {
    const i = Math.floor(x), j = Math.floor(z);
    const cs = cornersOf(i, j);
    const mn = Math.min(...cs), mx = Math.max(...cs);
    const u = x - i, v = z - j;
    for (let l = mx; l > mn; l--) {
      for (const p of cellPolys(cs.map((h) => h >= l))) if (inPoly(p, u, v)) return l;
    }
    return mn;
  };

  // 每个（格子，层）的地表材质
  function matAt(cx, cz, l) {
    if (l <= -2) return M.SEABED;
    if (l === 0 && pondD(cx, cz) < 2.6 && pondD(cx, cz) > 1.18 + P3.vnoise(cx * 0.6 + 9, cz * 0.6) * 0.35) return M.GRASS;
    if (l <= 0) return M.SAND;
    if (l === 2 && shrineO(cx, cz) <= 5.0) return M.PAVING;
    if (distPath(cx, cz) < 0.95) return M.DIRT;
    return M.GRASS;
  }
  W.matAt = (x, z) => matAt(Math.floor(x) + 0.5, Math.floor(z) + 0.5, W.levelAt(x, z));

  // 地表材质遮罩：每单位 8 个纹素（≈2 屏幕像素一格），让小路/沙地边缘是有机的形状而不是整格方块。
  // bit0 = 0 层上是沙，bit1 = 1 层以上是土路。着色器和草的布置读同一张图。
  const MR = 8, MS = N * MR;
  W.MASK_RES = MR; W.MASK_SIZE = MS;
  W.mask = new Uint8Array(MS * MS);
  function buildMask() {
    for (let j = 0; j < MS; j++) for (let i = 0; i < MS; i++) {
      const x = (i + 0.5) / MR, z = (j + 0.5) / MR;
      let code = 0;
      const pd = pondD(x, z);
      if (pd > 2.6 || pd + (P3.vnoise(x * 1.4, z * 1.4) - 0.5) * 0.55 < 1.42) code |= 1;
      const d = distPath(x, z) + (P3.fbm(x * 0.9 + 3, z * 0.9 - 1, 2) - 0.5) * 0.95;
      if (d < 0.82 && shrineO(x, z) > 5.15) code |= 2;
      W.mask[j * MS + i] = code;
    }
  }
  W.groundMat = (x, z) => {
    const l = W.levelAt(x, z);
    const m = matAt(Math.floor(x) + 0.5, Math.floor(z) + 0.5, l);
    if (m !== M.GRASS && m !== M.SAND && m !== M.DIRT) return m;
    const i = P3.clamp(Math.floor(x * MR), 0, MS - 1), j = P3.clamp(Math.floor(z * MR), 0, MS - 1);
    const code = W.mask[j * MS + i];
    if (l < 0) return M.SAND;
    if (l === 0) return code & 1 ? M.SAND : M.GRASS;
    return code & 2 ? M.DIRT : M.GRASS;
  };

  // ---- 台阶（台地南侧入口） ----
  const STAIRS = { x0: 22.9, x1: 25.1, zTop: 26.5, y0: 1, steps: 4, rise: 0.25, run: 0.26 };
  W.stairsY = (x, z) => {
    const S = STAIRS;
    if (x < S.x0 || x > S.x1) return null;
    const dz = z - S.zTop;
    if (dz < 0 || dz > S.run * S.steps) return null;
    const k = S.steps - Math.floor(dz / S.run);
    return S.y0 + k * S.rise;
  };
  W.groundY = (x, z) => { const s = W.stairsY(x, z); return s !== null ? s : W.levelAt(x, z); };

  function buildTerrain() {
    const B = new P3.Build();
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const cs = cornersOf(i, j);
      const mn = Math.min(...cs), mx = Math.max(...cs);
      const cx = i + 0.5, cz = j + 0.5;
      if (mn > -2) {
        const m = matAt(cx, cz, mn);
        B.quad([i, mn, j], [i, mn, j + 1], [i + 1, mn, j + 1], [i + 1, mn, j], [0, 1, 0], m);
      }
      for (let l = mn + 1; l <= mx; l++) {
        const m = matAt(cx, cz, l);
        for (const p of cellPolys(cs.map((h) => h >= l))) {
          const P = p.map((q) => [i + q.x, l, j + q.z]);
          for (let k = 1; k < P.length - 1; k++) B.tri(P[0], P[k], P[k + 1], [0, 1, 0], m);
          // 墙：相邻的两个中点之间
          const gx = p.reduce((s, q) => s + q.x, 0) / p.length, gz = p.reduce((s, q) => s + q.z, 0) / p.length;
          for (let k = 0; k < p.length; k++) {
            const a = p[k], b = p[(k + 1) % p.length];
            if (!a.m || !b.m) continue;
            let nx = b.z - a.z, nz = -(b.x - a.x);
            const ln = Math.hypot(nx, nz); nx /= ln; nz /= ln;
            const mxp = (a.x + b.x) / 2 - gx, mzp = (a.z + b.z) / 2 - gz;
            if (nx * mxp + nz * mzp < 0) { nx = -nx; nz = -nz; }
            const A = [i + a.x, l, j + a.z], Bp = [i + b.x, l, j + b.z];
            B.quad([A[0], l - 1, A[2]], A, Bp, [Bp[0], l - 1, Bp[2]], [nx, 0, nz], M.CLIFF, m, l);
          }
        }
      }
    }
    // 外海海底
    B.quad([-200, -2, -200], [-200, -2, 264], [264, -2, 264], [264, -2, -200], [0, 1, 0], M.SEABED);
    // 地图内 -2 层由上面的大平面负责（避免 z-fighting）
    return B.data();
  }

  // ---- 道具 ----
  const R = P3.rng(20261201);
  function addCol(x, z, r) { W.colliders.push({ x, z, r }); }
  function freeAt(x, z, r) { return W.colliders.every((c) => Math.hypot(c.x - x, c.z - z) > c.r + r); }

  function buildProps(B, CAST) {
    const T = P3.m4.trs;
    const sy = 2;
    // 台阶
    const S = STAIRS;
    for (let k = 1; k <= S.steps; k++) {
      const zLen = S.run * (S.steps - k + 1);
      const h = S.rise * k;
      B.box(T([(S.x0 + S.x1) / 2, S.y0 + h / 2, S.zTop + zLen / 2]), S.x1 - S.x0, h, zLen, M.RUIN, { noBottom: true });
    }
    // 入口牌坊
    const gate = (x) => {
      B.box(T([x, sy + 0.15, 25.4]), 0.75, 0.3, 0.75, M.RUIN);
      B.box(T([x, sy + 1.45, 25.4]), 0.5, 2.3, 0.5, M.RUIN);
      addCol(x, 25.4, 0.45);
    };
    gate(22.3); gate(25.7);
    B.box(T([24, sy + 2.72, 25.4]), 4.3, 0.32, 0.62, M.RUIN);
    B.box(T([24, sy + 2.3, 25.4]), 3.2, 0.2, 0.4, M.RUIN);
    B.box(T([24, sy + 2.98, 25.4]), 4.9, 0.18, 0.78, M.RUIN);
    // 环形石柱（部分断裂）
    for (let k = 0; k < 7; k++) {
      const a = -Math.PI / 2 + (k / 7) * Math.PI * 2 + 0.45;
      const x = SHRINE[0] + Math.cos(a) * 3.7, z = SHRINE[1] + Math.sin(a) * 3.4;
      if (z > 24) continue;
      const broken = k % 3 === 1;
      const hgt = broken ? 0.7 + R() * 0.7 : 2.1;
      B.box(T([x, sy + 0.12, z]), 0.8, 0.24, 0.8, M.RUIN);
      B.box(T([x, sy + 0.24 + hgt / 2, z], R() * 0.2), 0.52, hgt, 0.52, M.RUIN);
      if (!broken) B.box(T([x, sy + 0.24 + hgt + 0.12, z]), 0.78, 0.24, 0.78, M.RUIN);
      else B.box(T([x + Math.cos(a + 1.2) * 1.2, sy + 0.25, z + Math.sin(a + 1.2) * 1.2], a, 0, 1.5708), 0.5, 1.1, 0.5, M.RUIN);
      addCol(x, z, 0.5);
    }
    // 后方残墙
    for (let k = 0; k < 6; k++) {
      if (k === 2) continue;
      const x = 20.2 + k * 1.55, h = 0.5 + R() * 0.8;
      B.box(T([x, sy + h / 2, 16.9], (R() - 0.5) * 0.08), 1.45, h, 0.55, M.RUIN, { topMat: M.MOSS });
      addCol(x, 16.9, 0.75);
    }
    // 祭坛 + 火盆
    B.box(T([24, sy + 0.3, 20.6]), 1.6, 0.6, 1.1, M.RUIN);
    B.box(T([24, sy + 0.75, 20.6]), 0.7, 0.3, 0.7, M.LANTERN);
    addCol(24, 20.6, 0.9);
    W.fire = [24, sy + 0.9, 20.6];
    W.lights.push({ p: [24, sy + 1.4, 20.6], c: [1.0, 0.62, 0.3], r: 5.5, fire: true });
    // 石灯笼
    const lantern = (x, y, z) => {
      B.box(T([x, y + 0.12, z]), 0.62, 0.24, 0.62, M.LANTERN);
      B.box(T([x, y + 0.55, z]), 0.24, 0.65, 0.24, M.LANTERN);
      B.box(T([x, y + 0.92, z]), 0.5, 0.1, 0.5, M.LANTERN);
      B.box(T([x, y + 1.13, z]), 0.32, 0.32, 0.32, M.EMISSIVE);
      B.frustum(T([x, y + 1.29, z]), 0.78, 0.12, 0.3, M.LANTERN);
      addCol(x, z, 0.4);
      W.lights.push({ p: [x, y + 1.15, z], c: [1.0, 0.78, 0.45], r: 3.6 });
    };
    lantern(22.1, 1, 28.6); lantern(25.9, 1, 28.6);
    lantern(20.2, 2, 23.4); lantern(27.8, 2, 23.4);
    for (const c of W.colliders.slice()) void c;
    // 树
    const tryTree = (x, z, force) => {
      const l = W.levelAt(x, z);
      if (!force) {
        if (l < 1 || W.groundMat(x, z) !== M.GRASS) return false;
        if (distPath(x, z) < 2.2 || shrineO(x, z) < 7.5 || pondD(x, z) < 1.9) return false;
        if (!W.trees.every((t) => Math.hypot(t.x - x, t.z - z) > 4.2)) return false;
        // 不要贴着崖边
        for (const [ox, oz] of [[0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]]) if (W.levelAt(x + ox, z + oz) !== l) return false;
        if (!freeAt(x, z, 1)) return false;
      }
      const sp = R() < 0.5 ? M.LEAF : M.LEAF2;
      const th = 1.5 + R() * 0.9, tr = 0.17 + R() * 0.07;
      const y = l;
      B.prism(T([x, y, z], R() * 3), tr * 1.25, tr * 0.85, th + 0.4, 6, M.BARK);
      // 树根
      for (let k = 0; k < 3; k++) {
        const a = R() * 6.28;
        B.box(T([x + Math.cos(a) * tr * 1.1, y + 0.08, z + Math.sin(a) * tr * 1.1], -a, 0, 0.5), 0.36, 0.14, 0.16, M.BARK);
      }
      const r0 = 1.25 + R() * 0.45;
      const balls = [[x, y + th + r0 * 0.55, z, r0]];
      const nb = 1 + Math.floor(R() * 2.2);
      for (let k = 0; k < nb; k++) {
        const a = R() * 6.28, rr = r0 * (0.55 + R() * 0.2);
        balls.push([x + Math.cos(a) * r0 * 0.75, y + th + r0 * (0.1 + R() * 0.6), z + Math.sin(a) * r0 * 0.75, rr]);
      }
      W.trees.push({ x, z, y, sp, balls });
      addCol(x, z, 0.45);
      return true;
    };
    for (const [x, z] of [[17.5, 25.5], [31.2, 16.3], [15.6, 18.2], [36.2, 28.8], [28.6, 45.6], [44.6, 35.6], [21.5, 37.8]]) tryTree(x + 0.5, z + 0.5, false);
    for (let k = 0; k < 400 && W.trees.length < 16; k++) tryTree(8 + R() * 48, 8 + R() * 48, false);
    // 树冠：阴影投射用锯齿球 + 颜色通道里的填充球
    for (const t of W.trees) for (const [bx, by, bz, br] of t.balls) {
      CAST.sphere([bx, by, bz], br * 1.02, M.LEAF, { sub: 2, jag: 0.2, seed: Math.floor(bx * 31 + bz * 7), flat: true });
      B.sphere([bx, by, bz], br * 0.9, t.sp, { sub: 2, jag: 0.06, seed: 3, flat: false, aux: -1 });
    }
    // 石头
    let rocks = 0;
    for (let k = 0; k < 600 && rocks < 26; k++) {
      const x = 8 + R() * 48, z = 8 + R() * 48;
      const l = W.levelAt(x, z);
      if (l < 0 || distPath(x, z) < 1.4 || shrineO(x, z) < 7.4 || !freeAt(x, z, 1.0)) continue;
      const r = 0.22 + R() * R() * 0.7;
      let ok = true;
      for (const [ox, oz] of [[r, 0], [-r, 0], [0, r], [0, -r]]) if (W.levelAt(x + ox, z + oz) !== l) ok = false;
      if (!ok) continue;
      B.sphere([x, l + r * 0.35, z], r, M.ROCK, { sub: r > 0.5 ? 1 : 0, jag: 0.22, seed: k + 5, squash: 0.75 });
      if (r > 0.3) addCol(x, z, r * 0.9);
      rocks++;
    }
  }

  // ---- 草 / 花 / 树叶 实例 ----
  function buildSprites() {
    const out = [];
    const SP = P3.SPR;
    const push = (p, n, cell, frames, mat, kind, phase, extra = 0) => out.push(p[0], p[1], p[2], n[0], n[1], n[2], cell, frames, mat, kind, phase, extra, 0, 0);
    const Rg = P3.rng(77);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      for (let s = 0; s < 9; s++) {
        const x = i + ((s % 3) + 0.15 + Rg() * 0.7) / 3, z = j + (Math.floor(s / 3) + 0.15 + Rg() * 0.7) / 3;
        const l = W.levelAt(x, z);
        if (l < 0 || W.groundMat(x, z) !== M.GRASS) continue;
        if (W.stairsY(x, z) !== null) continue;
        let edge = false;
        for (const [ox, oz] of [[0.14, 0], [-0.14, 0], [0, 0.14], [0, -0.14]]) if (W.levelAt(x + ox, z + oz) !== l || W.groundMat(x + ox, z + oz) !== M.GRASS) edge = true;
        if (edge) continue;
        const bare = P3.fbm(x * 0.22 + 11, z * 0.22 - 4, 3);
        if (bare < 0.36 || Rg() > 0.25 + bare * 1.1) continue;
        if (!W.colliders.every((c) => Math.hypot(c.x - x, c.z - z) > c.r * 0.7)) continue;
        if (W.trees.some((t) => Math.hypot(t.x - x, t.z - z) < 0.35)) continue;
        const ph = Rg();
        const fl = P3.fbm(x * 0.3 - 7, z * 0.3 + 2, 2);
        if (Rg() < 0.04 + Math.max(0, fl - 0.55) * 0.5) {
          const fm = [M.F_PINK, M.F_WHITE, M.F_YELLOW][Math.floor(P3.vnoise(x * 0.2, z * 0.2) * 2.999)];
          push([x, l, z], [0, 1, 0], SP.FLOWER + Math.floor(Rg() * 3) * 6, 4, fm, 1, ph);
        } else {
          const mat = Rg() < 0.08 ? M.MOSS : M.GRASS;
          push([x, l, z], [0, 1, 0], SP.GRASS + Math.floor(Rg() * 4) * 6, 4, mat, 0, ph);
        }
      }
    }
    W.grassCount = out.length / 14;
    // 树叶：斐波那契球面分布 + 抖动（近似 blue noise）
    for (const t of W.trees) for (const [bx, by, bz, br] of t.balls) {
      const n = Math.round(4 * Math.PI * br * br * 7.5);
      for (let k = 0; k < n; k++) {
        const yy = 1 - (2 * (k + 0.5)) / n;
        const rr = Math.sqrt(1 - yy * yy);
        const a = k * 2.399963 + Rg() * 0.3;
        let d = [Math.cos(a) * rr, yy, Math.sin(a) * rr];
        d = P3.v3.norm([d[0] + (Rg() - 0.5) * 0.12, d[1] + (Rg() - 0.5) * 0.12, d[2] + (Rg() - 0.5) * 0.12]);
        if (d[1] < -0.55) continue;
        const rad = br * (0.98 + Rg() * 0.1);
        push([bx + d[0] * rad, by + d[1] * rad, bz + d[2] * rad], d, SP.LEAF + Math.floor(Rg() * 4) * 2, 2, t.sp, 2, Rg());
      }
    }
    return new Float32Array(out);
  }

  W.build = () => {
    genHeights();
    buildMask();
    const terrain = buildTerrain();
    const B = new P3.Build(), CAST = new P3.Build();
    buildProps(B, CAST);
    W.meshData = { terrain, props: B.data(), caster: CAST.data(), sprites: buildSprites() };
    return W.meshData;
  };
  W.walkable = (x, z, fromY) => {
    if (x < 1 || z < 1 || x > N - 1 || z > N - 1) return false;
    const y = W.groundY(x, z);
    if (y < -1) return false;
    if (y - fromY > 1.05) return false;
    return true;
  };
  W.distPath = distPath;
  return W;
})();
