'use strict';
// 程序化像素精灵图集（8×8 格，32 列 × 8 行），像素值是“色阶偏移索引”而不是颜色：
// 0 透明 / 1 暗一级 / 2 基色（=地面本身的颜色） / 3 亮一级 / 4 亮两级 / 5 花瓣 / 6 花芯
// 着色器用草根下那块地面的光照算出色阶，再按这些偏移取色 → 草和地面永远同一套色板。
P3.SPR = { GRASS: 0, FLOWER: 24, LEAF: 48, W: 256, H: 64 };
P3.buildAtlas = () => {
  const { W, H } = P3.SPR;
  const A = new Uint8Array(W * H);
  const put = (cell, x, y, v, keepMax = true) => {
    if (x < 0 || y < 0 || x > 7 || y > 7) return;
    const cx = (cell % 32) * 8, cy = Math.floor(cell / 32) * 8;
    const k = (cy + y) * W + cx + x;
    if (!keepMax || v > A[k] || v >= 5) A[k] = v;
  };
  const get = (cell, x, y) => (x < 0 || y < 0 || x > 7 || y > 7 ? 0 : A[(Math.floor(cell / 32) * 8 + y) * W + (cell % 32) * 8 + x]);
  // 帧：0..3 随风摆，4/5 被踩向左/右
  const SWAY = [0, 1, 2, -1, -3, 3];

  // ---- 草 ----
  for (let v = 0; v < 4; v++) {
    const R = P3.rng(100 + v);
    const nb = 3 + Math.floor(R() * 3);
    const blades = [];
    for (let b = 0; b < nb; b++) {
      blades.push({ x: 1 + Math.floor(R() * 6), h: (v === 3 ? 5 : 3) + Math.floor(R() * 3), lean: Math.floor(R() * 3) - 1 });
    }
    for (let f = 0; f < 6; f++) {
      const cell = P3.SPR.GRASS + v * 6 + f;
      for (const bl of blades) {
        const h = f >= 4 ? Math.max(2, bl.h - 2) : bl.h;
        for (let y = 0; y < h; y++) {
          const t = h > 1 ? y / (h - 1) : 0;
          const off = (bl.lean * 0.6 + SWAY[f]) * Math.pow(t, 1.6);
          const x = Math.round(bl.x + off);
          const val = y === 0 ? 2 : y >= h - 1 ? 4 : 3;
          put(cell, x, y, val);
        }
        put(cell, bl.x - 1, 0, 1); // 根部的暗像素
      }
    }
  }
  // ---- 花：茎（草色）+ 花头 ----
  for (let v = 0; v < 3; v++) {
    for (let f = 0; f < 6; f++) {
      const cell = P3.SPR.FLOWER + v * 6 + f;
      const h = f >= 4 ? 3 : 4 + (v === 1 ? 1 : 0);
      let tx = 4;
      for (let y = 0; y < h; y++) {
        const t = y / (h - 1);
        tx = Math.round(4 + SWAY[f] * Math.pow(t, 1.5));
        put(cell, tx, y, y === 0 ? 2 : 3);
      }
      put(cell, 3, 0, 1); put(cell, 5, 1, 3); // 叶片
      const y = h;
      if (v === 0) { // 小雏菊：十字花瓣 + 花芯
        put(cell, tx, y, 6); put(cell, tx - 1, y, 5); put(cell, tx + 1, y, 5); put(cell, tx, y + 1, 5); put(cell, tx, y - 1, 5);
      } else if (v === 1) { // 杯形
        put(cell, tx, y, 5); put(cell, tx - 1, y, 5); put(cell, tx + 1, y, 5); put(cell, tx - 1, y + 1, 5); put(cell, tx + 1, y + 1, 5);
      } else { // 小簇
        put(cell, tx, y, 5); put(cell, tx + 1, y - 1, 5); put(cell, tx - 1, y - 1, 6);
      }
    }
  }
  // ---- 树叶团：上沿亮、下沿暗 ----
  for (let v = 0; v < 4; v++) {
    const R = P3.rng(300 + v);
    const rx = 2.4 + R() * 1.1, ry = 1.9 + R() * 0.9;
    const mask = [];
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const dx = (x - 3.5) / rx, dy = (y - 3.5) / ry;
      const wob = (P3.hash2(x + v * 9, y) - 0.5) * 0.5;
      mask[y * 8 + x] = dx * dx + dy * dy < 1 + wob ? 1 : 0;
    }
    for (let f = 0; f < 2; f++) {
      const cell = P3.SPR.LEAF + v * 2 + f;
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        let sx = x;
        if (f === 1 && y >= 5) sx = x - 1; // 上半部分随风抖一像素
        const m = (xx, yy) => (xx < 0 || yy < 0 || xx > 7 || yy > 7 ? 0 : mask[yy * 8 + xx]);
        if (!m(sx, y)) continue;
        let val = 2;
        if (!m(sx, y + 1)) val = 3;
        if (!m(sx, y + 1) && !m(sx - 1, y)) val = 4;
        if (!m(sx, y - 1)) val = 1;
        if (val === 2 && P3.hash2(x * 7 + v, y * 3 + f) > 0.82) val = 3;
        put(cell, x, y, val, false);
      }
    }
  }
  void get;
  return A;
};
