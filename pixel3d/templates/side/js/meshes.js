'use strict';
// 材质色阶（每种 5 级：最暗 / 阴影 / 基色 / 亮 / 高光）与几何体构造
P3.MAT = {
  GRASS: 0, DIRT: 1, SAND: 2, PAVING: 3, CLIFF: 4, BARK: 5, LEAF: 6, RUIN: 7, TUNIC: 8, SKIN: 9,
  STRAW: 10, SCARF: 11, LANTERN: 12, SEABED: 13, MOSS: 14, WOOD: 15, F_PINK: 16, F_WHITE: 17, F_YELLOW: 18,
  ROCK: 19, EMISSIVE: 20, HAIR: 21, FLOWERC: 22, LEAF2: 23, FIRE: 24,
  MOUNTAIN: 25, SNOW: 26, HILL: 27, FERN: 28, ROOF: 29,
};
P3.RAMPS = [
  ['#2c4b3e', '#3d6a45', '#64963f', '#8fbd4c', '#bedb68'], // GRASS
  ['#4d3a37', '#765641', '#a37b52', '#c69b68', '#e0bc87'], // DIRT
  ['#6b6457', '#9d8d6e', '#cbb68a', '#e3d2a3', '#f3e6c0'], // SAND
  ['#4a4a55', '#6a686e', '#97928a', '#bbb4a6', '#dad3c2'], // PAVING
  ['#48424f', '#5f5660', '#80756a', '#a39683', '#c4b79e'], // CLIFF
  ['#2e2427', '#4a3530', '#6b4b37', '#8c6644', '#aa8356'], // BARK
  ['#1f3d38', '#2c5a40', '#4b8642', '#79b54b', '#b0d662'], // LEAF
  ['#43434e', '#5f5d66', '#8a857e', '#aea89b', '#cec8b7'], // RUIN
  ['#4a1f2a', '#7a2f33', '#b2463a', '#d6684a', '#ee996a'], // TUNIC
  ['#6b4239', '#9c6650', '#d19a78', '#eec09b', '#ffe0c4'], // SKIN
  ['#6b5032', '#9b7a45', '#cda95f', '#e6cb81', '#f7e5ad'], // STRAW
  ['#1d394c', '#275e72', '#378d97', '#5bbbb3', '#98dfce'], // SCARF
  ['#47434a', '#635d62', '#908779', '#b3a993', '#d2c8b0'], // LANTERN
  ['#1b2b39', '#24404d', '#345661', '#4c7272', '#678d86'], // SEABED
  ['#2b4732', '#3c6738', '#5c8c3c', '#84ae48', '#a9cd62'], // MOSS
  ['#272027', '#3a2d31', '#574036', '#775844', '#977552'], // WOOD
  ['#6e2e4a', '#a3466b', '#d9739a', '#f0a0bd', '#ffd0df'], // F_PINK
  ['#5c6070', '#8e93a0', '#d4d6d8', '#efefe8', '#ffffff'], // F_WHITE
  ['#7a5a1c', '#b38a25', '#e9c346', '#f6dd73', '#fff1a8'], // F_YELLOW
  ['#383947', '#535466', '#7a7884', '#a09da4', '#c6c2c0'], // ROCK
  ['#ffffff', '#ffffff', '#ffffff', '#ffffff', '#ffffff'], // EMISSIVE（着色器里单独处理）
  ['#17141c', '#241f29', '#3a3039', '#54454e', '#6f5d63'], // HAIR
  ['#8a5a10', '#c48a18', '#f0c040', '#ffe070', '#fff4b0'], // FLOWERC 花芯
  ['#253e2c', '#36603b', '#5c8f3d', '#8cb94a', '#c2dc63'], // LEAF2 另一棵树的叶色
  ['#ffffff', '#ffffff', '#ffffff', '#ffffff', '#ffffff'], // FIRE
  ['#2c344d', '#3c4763', '#53607c', '#717f99', '#93a0b5'], // MOUNTAIN
  ['#8a97b4', '#b3bfd6', '#dfe7f2', '#f4f8fc', '#ffffff'], // SNOW
  ['#2e4a4a', '#3d6152', '#58805a', '#7ea266', '#a6c27a'], // HILL
  ['#1d2b26', '#26392f', '#34503a', '#4a6b45', '#63864f'], // FERN
  ['#4a2a2e', '#6e3a36', '#9a5440', '#bd7651', '#d99a68'], // ROOF
];

P3.Build = class {
  constructor() { this.v = []; }
  // 三角形：p 点数组，n 法线（单个，平直着色）或每点法线
  tri(a, b, c, n, mat, aux = 0, auxY = 0) {
    const ns = Array.isArray(n[0]) ? n : [n, n, n];
    const P = [a, b, c];
    for (let i = 0; i < 3; i++) this.v.push(P[i][0], P[i][1], P[i][2], ns[i][0], ns[i][1], ns[i][2], mat, aux, auxY);
  }
  quad(a, b, c, d, n, mat, aux = 0, auxY = 0) { this.tri(a, b, c, n, mat, aux, auxY); this.tri(a, c, d, n, mat, aux, auxY); }
  // 平面法线自动算
  triF(a, b, c, mat, aux = 0, auxY = 0) {
    const n = P3.v3.norm(P3.v3.cross(P3.v3.sub(b, a), P3.v3.sub(c, a)));
    this.tri(a, b, c, n, mat, aux, auxY);
  }
  // 变换后的立方体（中心原点，尺寸 sx,sy,sz）
  box(m, sx, sy, sz, mat, opt = {}) {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const T = (p) => P3.m4.apply(m, p), N = (n) => P3.v3.norm(P3.m4.applyDir(m, n));
    const faces = [
      [[1, 0, 0], [[hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz], [hx, -hy, hz]]],
      [[-1, 0, 0], [[-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz], [-hx, -hy, -hz]]],
      [[0, 1, 0], [[-hx, hy, -hz], [-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz]]],
      [[0, -1, 0], [[-hx, -hy, hz], [-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz]]],
      [[0, 0, 1], [[hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz], [-hx, -hy, hz]]],
      [[0, 0, -1], [[-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz], [hx, -hy, -hz]]],
    ];
    for (const [n, q] of faces) {
      if (opt.noBottom && n[1] === -1) continue;
      const fm = opt.topMat !== undefined && n[1] === 1 ? opt.topMat : mat;
      this.quad(T(q[0]), T(q[1]), T(q[2]), T(q[3]), N(n), fm, opt.aux || 0, opt.auxY || 0);
    }
  }
  // 棱锥/截锥：底 w0 顶 w1（方形），高 h
  frustum(m, w0, w1, h, mat, sides = 4, rot = Math.PI / 4) {
    const T = (p) => P3.m4.apply(m, p);
    const r0 = w0 / Math.SQRT2, r1 = w1 / Math.SQRT2;
    const ring = (r, y) => Array.from({ length: sides }, (_, i) => { const a = rot + (i / sides) * Math.PI * 2; return T([Math.cos(a) * r, y, Math.sin(a) * r]); });
    const A = ring(r0, 0), B = ring(r1, h);
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      if (r1 > 1e-4) this.triF(A[i], B[i], B[j], mat), this.triF(A[i], B[j], A[j], mat);
      else this.triF(A[i], B[i], A[j], mat);
    }
    if (r1 > 1e-4) for (let i = 1; i < sides - 1; i++) this.triF(B[0], B[i + 1], B[i], mat);
  }
  // 多边棱柱（树干等），每面平直法线
  prism(m, r0, r1, h, sides, mat) { this.frustum(m, r0 * Math.SQRT2, r1 * Math.SQRT2, h, mat, sides, 0); }
  // 二十面体细分球，jag 扰动幅度；flat 平直法线
  sphere(center, r, mat, { sub = 1, jag = 0, seed = 1, flat = true, squash = 1, aux = 0 } = {}) {
    const t = (1 + Math.sqrt(5)) / 2;
    let V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(P3.v3.norm);
    let F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    for (let s = 0; s < sub; s++) {
      const cache = new Map(), NF = [];
      const mid = (a, b) => {
        const k = a < b ? a + '_' + b : b + '_' + a;
        if (cache.has(k)) return cache.get(k);
        V.push(P3.v3.norm(P3.v3.mul(P3.v3.add(V[a], V[b]), 0.5)));
        cache.set(k, V.length - 1);
        return V.length - 1;
      };
      for (const [a, b, c] of F) { const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a); NF.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); }
      F = NF;
    }
    const rnd = P3.rng(seed);
    const disp = V.map(() => 1 + (rnd() * 2 - 1) * jag);
    const P = V.map((v, i) => [center[0] + v[0] * r * disp[i], center[1] + v[1] * r * disp[i] * squash, center[2] + v[2] * r * disp[i]]);
    for (const [a, b, c] of F) {
      if (flat) {
        let n = P3.v3.norm(P3.v3.cross(P3.v3.sub(P[b], P[a]), P3.v3.sub(P[c], P[a])));
        const cen = P3.v3.mul(P3.v3.add(P3.v3.add(P[a], P[b]), P[c]), 1 / 3);
        if (P3.v3.dot(n, P3.v3.sub(cen, center)) < 0) n = P3.v3.mul(n, -1);
        this.tri(P[a], P[b], P[c], n, mat, aux);
      } else this.tri(P[a], P[b], P[c], [V[a], V[b], V[c]], mat, aux);
    }
  }
  // 侧视地形：把剖面折线 pts=[[x,y],…]（允许同 x 的竖直段）沿 z 从 z0 拉伸到 z1，往下封到 yb
  // topMat(x)/frontMat(x) 返回材质；正面的 aux=顶面材质、auxY=该 x 处顶面高度（用于草沿）
  extrude(pts, z0, z1, yb, topMat, frontMat) {
    for (let i = 0; i < pts.length - 1; i++) {
      const [xa, ya] = pts[i], [xb, yb2] = pts[i + 1];
      const xm = (xa + xb) / 2;
      if (xb - xa > 1e-6) {
        const tm = topMat(xm), fm = frontMat(xm);
        const n = P3.v3.norm([-(yb2 - ya), xb - xa, 0]);
        this.quad([xa, ya, z0], [xb, yb2, z0], [xb, yb2, z1], [xa, ya, z1], n, tm);
        // 正面：按顶点给 auxY，插值后就是每个 x 处的顶面高度
        const P = [[xa, yb, z1], [xb, yb, z1], [xb, yb2, z1], [xa, ya, z1]];
        const AY = [ya, yb2, yb2, ya];
        for (const [a, b, c] of [[0, 1, 2], [0, 2, 3]]) for (const k of [a, b, c]) this.v.push(P[k][0], P[k][1], P[k][2], 0, 0, 1, fm, tm + 64, AY[k]); // aux+64 = 地形正面标记
      } else if (Math.abs(yb2 - ya) > 1e-6) {
        const nx = yb2 > ya ? -1 : 1;
        const lo = Math.min(ya, yb2), hi = Math.max(ya, yb2);
        this.quad([xa, lo, z0], [xa, hi, z0], [xa, hi, z1], [xa, lo, z1], [nx, 0, 0], P3.MAT.CLIFF, topMat(xa + nx * -0.1), hi);
      }
    }
  }
  data() { return new Float32Array(this.v); }
};
