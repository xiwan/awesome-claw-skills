'use strict';
// 特效：火盆火焰（CPU 粒子 → 热度图 → 4 色量化；火芯/火舌/火星各自用不同帧率，模仿手绘）、
// 灯光低帧率抖动、夜里的萤火虫
P3.FX = (() => {
  const FX = {};
  const FW = 16, FH = 24;
  const pix = new Uint8Array(FW * FH * 4);
  const layers = {
    core: { fps: 12, acc: 0, parts: [], heat: new Float32Array(FW * FH) },
    flame: { fps: 8, acc: 0, parts: [], heat: new Float32Array(FW * FH) },
    ember: { fps: 6, acc: 0, parts: [], heat: new Float32Array(FW * FH) },
  };
  const R = P3.rng(9);
  const PAL = [[0, 0, 0, 0], [196, 48, 42, 255], [255, 122, 42, 255], [255, 200, 74, 255], [255, 244, 176, 255]];
  FX.fireHeat = 1;

  function splat(H, x, y, r, v) {
    const r2 = r * r;
    for (let yy = Math.floor(y - r); yy <= Math.ceil(y + r); yy++) for (let xx = Math.floor(x - r); xx <= Math.ceil(x + r); xx++) {
      if (xx < 0 || yy < 0 || xx >= FW || yy >= FH) continue;
      const d2 = (xx + 0.5 - x) ** 2 + (yy + 0.5 - y) ** 2;
      if (d2 <= r2) H[yy * FW + xx] += v * (1 - d2 / (r2 + 0.01) * 0.5);
    }
  }
  function stepLayer(name) {
    const L = layers[name];
    const P = L.parts;
    if (name === 'flame') for (let k = 0; k < 4; k++) P.push({ x: 4.5 + R() * 7, y: 1 + R() * 2, vx: (R() - 0.5) * 0.5, vy: 0.9 + R() * 0.9, life: 1, dec: 0.1 + R() * 0.07, r: 2.4 + R() * 1.2 });
    if (name === 'core') for (let k = 0; k < 3; k++) P.push({ x: 6.5 + R() * 3, y: 1 + R(), vx: (R() - 0.5) * 0.3, vy: 0.5 + R() * 0.5, life: 1, dec: 0.22 + R() * 0.1, r: 1.8 + R() * 0.6 });
    if (name === 'ember' && R() < 0.45) P.push({ x: 5 + R() * 6, y: 6 + R() * 4, vx: (R() - 0.5) * 0.6, vy: 0.9 + R() * 0.6, life: 1, dec: 0.05 + R() * 0.04, r: 0 });
    L.heat.fill(0);
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i];
      p.x += p.vx + (name === 'ember' ? Math.sin(p.y * 0.9) * 0.4 : (8 - p.x) * 0.06);
      p.y += p.vy;
      p.life -= p.dec;
      if (p.life <= 0 || p.y > FH) { P.splice(i, 1); continue; }
      if (name === 'ember') { const xi = Math.floor(p.x), yi = Math.floor(p.y); if (xi >= 0 && xi < FW && yi < FH) L.heat[yi * FW + xi] = 0.7 + p.life * 0.3; }
      else splat(L.heat, p.x, p.y, Math.max(0.6, p.r * p.life), name === 'core' ? 0.75 * p.life + 0.25 : 0.42 * p.life + 0.08);
    }
  }
  function composite() {
    let total = 0;
    for (let k = 0; k < FW * FH; k++) {
      const h = layers.flame.heat[k] + layers.core.heat[k] * 1.1;
      const e = layers.ember.heat[k];
      const lv = h > 1.05 ? 4 : h > 0.72 ? 3 : h > 0.42 ? 2 : h > 0.2 ? 1 : e > 0 ? 3 : 0;
      total += h;
      pix.set(PAL[lv], k * 4);
    }
    FX.fireHeat = P3.clamp(total / 40, 0.6, 1.25);
  }
  FX.updateFire = (dt) => {
    let dirty = false;
    for (const name in layers) {
      const L = layers[name];
      L.acc += dt;
      const step = 1 / L.fps;
      if (L.acc >= step) { L.acc %= step; stepLayer(name); dirty = true; }
    }
    if (dirty) composite();
    return dirty ? pix : null;
  };

  // 灯光：8 fps 抖动强度和位置，亮度后面在着色器里量化
  FX.lights = (base, time, pal) => {
    const q = Math.floor(time * 8);
    return base.map((L, i) => {
      const h = P3.hash2(q, i * 31 + 7), h2 = P3.hash2(q + 3, i * 17);
      const fl = L.fire ? FX.fireHeat * (0.9 + h * 0.2) : 0.88 + h * 0.14;
      const on = L.fire ? Math.max(pal.lamp, 0.55) : pal.lamp;
      return { p: [L.p[0] + (h2 - 0.5) * 0.08, L.p[1] + (h - 0.5) * 0.05, L.p[2]], c: L.c, r: L.r, i: on * fl * (L.fire ? 1.25 : 1) };
    });
  };

  // 萤火虫
  const FF = [];
  FX.initFireflies = (W) => {
    const Rf = P3.rng(55);
    for (let k = 0; k < 900 && FF.length < 70; k++) {
      const x = W.N * (0.15 + Rf() * 0.7), z = W.N * (0.15 + Rf() * 0.7);
      const l = W.levelAt(x, z);
      if (l < 0) continue;
      // 场景可提供 W.fireflySpots = [[x, z, 半径], …]，萤火虫多聚在那附近
      const spots = W.fireflySpots || [];
      const near = spots.some(([sx, sz, sr]) => Math.hypot(x - sx, z - sz) < sr);
      if (spots.length && !near && Rf() > 0.25) continue;
      FF.push({ x, z, y: l + 0.4 + Rf() * 0.9, ph: Rf() * 100, sp: 0.3 + Rf() * 0.4 });
    }
  };
  FX.glows = (time, pal) => {
    if (pal.lamp < 0.45) return null;
    const a = P3.smoothstep(0.45, 0.95, pal.lamp);
    const out = [];
    for (const f of FF) {
      const t = time * f.sp + f.ph;
      const x = f.x + Math.sin(t * 0.7) * 1.6 + Math.sin(t * 1.9) * 0.4;
      const z = f.z + Math.cos(t * 0.6) * 1.4;
      const y = f.y + Math.sin(t * 1.3) * 0.3;
      const blink = Math.sin(t * 2.2 + f.ph);
      if (blink < -0.2) continue;
      const lv = blink > 0.55 ? 1 : 0.5;
      out.push(x, y, z, blink > 0.3 ? 3 : 1, 0.95 * a * lv, 1.15 * a * lv, 0.45 * a * lv, 1);
    }
    return new Float32Array(out);
  };
  return FX;
})();
