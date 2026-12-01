'use strict';
// 公共：数学、随机数、噪声、二阶动力学（t3ssel8r "Giving Personality to Procedural Animations using Math"）
const P3 = (window.P3 = {});

P3.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
P3.lerp = (a, b, t) => a + (b - a) * t;
P3.smoothstep = (a, b, x) => { const t = P3.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
P3.hex = (h) => { const n = parseInt(h.slice(1), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };

// mulberry32
P3.rng = (seed) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

P3.hash2 = (x, y) => {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
P3.vnoise = (x, y) => {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = P3.hash2(xi, yi), b = P3.hash2(xi + 1, yi), c = P3.hash2(xi, yi + 1), d = P3.hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};
P3.fbm = (x, y, oct = 4) => {
  let s = 0, amp = 0.5, f = 1, n = 0;
  for (let i = 0; i < oct; i++) { s += amp * P3.vnoise(x * f + i * 17.3, y * f - i * 9.1); n += amp; amp *= 0.5; f *= 2; }
  return s / n;
};

// ---- 向量 ----
P3.v3 = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
};

// ---- 4x4 矩阵（列主序 Float32Array） ----
P3.m4 = {
  ident: () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
  mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
    return o;
  },
  // 正交投影 + 视图：基向量 r,u,f（f 指向场景里），相机点 C，半宽 hw 半高 hh
  orthoBasis(r, u, f, C, hw, hh, near, far) {
    const d = P3.v3.dot;
    const k = 2 / (far - near);
    return new Float32Array([
      r[0] / hw, u[0] / hh, f[0] * k, 0,
      r[1] / hw, u[1] / hh, f[1] * k, 0,
      r[2] / hw, u[2] / hh, f[2] * k, 0,
      -d(C, r) / hw, -d(C, u) / hh, -d(C, f) * k - (far + near) / (far - near), 1,
    ]);
  },
  trs(t, ry = 0, rx = 0, rz = 0, s = 1) {
    // M = T * Ry * Rx * Rz * S
    const cy = Math.cos(ry), sy = Math.sin(ry), cx = Math.cos(rx), sx = Math.sin(rx), cz = Math.cos(rz), sz = Math.sin(rz);
    const Ry = [cy, 0, -sy, 0, 0, 1, 0, 0, sy, 0, cy, 0, 0, 0, 0, 1];
    const Rx = [1, 0, 0, 0, 0, cx, sx, 0, 0, -sx, cx, 0, 0, 0, 0, 1];
    const Rz = [cz, sz, 0, 0, -sz, cz, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    let m = P3.m4.mul(Ry, P3.m4.mul(Rx, Rz));
    for (let i = 0; i < 12; i++) m[i] *= s;
    m[12] = t[0]; m[13] = t[1]; m[14] = t[2];
    return m;
  },
  apply(m, p) {
    return [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
  },
  applyDir(m, p) {
    return [m[0] * p[0] + m[4] * p[1] + m[8] * p[2], m[1] * p[0] + m[5] * p[1] + m[9] * p[2], m[2] * p[0] + m[6] * p[1] + m[10] * p[2]];
  },
};

// ---- 二阶动力学：f 频率、z 阻尼、r 初始响应 ----
P3.SOD = class {
  constructor(f, z, r, x0) { this.set(f, z, r); this.reset(x0); }
  set(f, z, r) {
    this.k1 = z / (Math.PI * f);
    this.k2 = 1 / ((2 * Math.PI * f) * (2 * Math.PI * f));
    this.k3 = (r * z) / (2 * Math.PI * f);
  }
  reset(x0) {
    const arr = Array.isArray(x0);
    this.n = arr ? x0.length : 1;
    const v = arr ? x0.slice() : [x0];
    this.xp = v.slice(); this.y = v.slice(); this.yd = new Array(this.n).fill(0); this.arr = arr;
  }
  update(T, x) {
    const xv = this.arr ? x : [x];
    if (T <= 0) return this.arr ? this.y.slice() : this.y[0];
    const k2s = Math.max(this.k2, (T * T) / 2 + (T * this.k1) / 2, T * this.k1);
    for (let i = 0; i < this.n; i++) {
      const xd = (xv[i] - this.xp[i]) / T;
      this.xp[i] = xv[i];
      this.y[i] += T * this.yd[i];
      this.yd[i] += (T * (xv[i] + this.k3 * xd - this.y[i] - this.k1 * this.yd[i])) / k2s;
    }
    return this.arr ? this.y.slice() : this.y[0];
  }
};

P3.q = new URLSearchParams(location.search);
P3.qn = (k, d) => (P3.q.has(k) ? +P3.q.get(k) : d);
