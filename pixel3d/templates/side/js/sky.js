'use strict';
// 昼夜：美术给四套“时段色板”（白天/黄金时刻/黄昏/夜），按太阳高度角插值 —— 流程程序化，颜色由人定
P3.Sky = (() => {
  const K = {
    day: {
      sunTint: [1.0, 0.99, 0.95], shadowTint: [0.93, 0.96, 1.06], cloud: 1.0, sky: [0.56, 0.77, 0.92], skyHi: [0.92, 0.95, 0.97],
      shallow: [0.47, 0.8, 0.8], deep: [0.12, 0.35, 0.5], foam: [0.93, 0.98, 0.95], refl: 0.36, lamp: 0.0, emis: [0.8, 0.76, 0.64],
      skyTop: [0.36, 0.6, 0.88], skyHor: [0.78, 0.88, 0.94], sunC: [1.0, 0.97, 0.84], cloudC: [0.95, 0.97, 1.0],
    },
    golden: {
      sunTint: [1.13, 0.9, 0.66], shadowTint: [0.7, 0.66, 0.88], cloud: 0.8, sky: [0.98, 0.72, 0.5], skyHi: [1.0, 0.88, 0.7],
      shallow: [0.66, 0.7, 0.62], deep: [0.2, 0.28, 0.42], foam: [1.0, 0.91, 0.76], refl: 0.44, lamp: 0.35, emis: [1.0, 0.82, 0.5],
      skyTop: [0.44, 0.47, 0.72], skyHor: [1.0, 0.74, 0.5], sunC: [1.0, 0.84, 0.52], cloudC: [1.0, 0.86, 0.74],
    },
    dusk: {
      sunTint: [0.78, 0.6, 0.76], shadowTint: [0.44, 0.42, 0.66], cloud: 0.35, sky: [0.42, 0.35, 0.6], skyHi: [0.76, 0.55, 0.66],
      shallow: [0.32, 0.36, 0.52], deep: [0.1, 0.13, 0.28], foam: [0.72, 0.68, 0.82], refl: 0.5, lamp: 0.85, emis: [1.0, 0.8, 0.45],
      skyTop: [0.19, 0.17, 0.38], skyHor: [0.8, 0.47, 0.5], sunC: [1.0, 0.62, 0.45], cloudC: [0.66, 0.48, 0.6],
    },
    night: {
      sunTint: [0.36, 0.45, 0.8], shadowTint: [0.17, 0.2, 0.42], cloud: 0.15, sky: [0.07, 0.1, 0.22], skyHi: [0.2, 0.24, 0.38],
      shallow: [0.18, 0.26, 0.4], deep: [0.04, 0.07, 0.17], foam: [0.52, 0.6, 0.78], refl: 0.46, lamp: 1.0, emis: [1.0, 0.85, 0.52],
      skyTop: [0.03, 0.04, 0.12], skyHor: [0.1, 0.13, 0.26], sunC: [0.92, 0.94, 1.0], cloudC: [0.15, 0.17, 0.29],
    },
  };
  const mixK = (a, b, t) => {
    const o = {};
    for (const k in a) o[k] = Array.isArray(a[k]) ? a[k].map((v, i) => v + (b[k][i] - v) * t) : a[k] + (b[k] - a[k]) * t;
    return o;
  };
  const Sky = { K };
  Sky.at = (hour) => {
    const a = ((hour - 6) / 12) * Math.PI;
    const elev = Math.sin(a) * 62;
    let pal;
    if (elev >= 26) pal = K.day;
    else if (elev >= 9) pal = mixK(K.golden, K.day, (elev - 9) / 17);
    else if (elev >= -1) pal = mixK(K.dusk, K.golden, (elev + 1) / 10);
    else if (elev >= -9) pal = mixK(K.night, K.dusk, (elev + 9) / 8);
    else pal = K.night;
    // 侧视：早上太阳在左、傍晚在右；z 分量朝向镜头，让正面受光
    const e = (Math.max(elev, 15) * Math.PI) / 180;
    const sun = P3.v3.norm([-Math.cos(a) * 0.85, Math.sin(e) * 0.95, 1.05]);
    const moon = P3.v3.norm([0.5, 0.85, 0.42]);
    const w = P3.smoothstep(3, -7, elev);
    pal.L = w <= 0 ? sun : w >= 1 ? moon : P3.v3.norm(P3.v3.add(P3.v3.mul(sun, 1 - w), P3.v3.mul(moon, w)));
    // 天空里画太阳/月亮的位置（屏幕比例）
    pal.sunPos = [0.5 - Math.cos(a) * 0.42, 0.3 + Math.max(-0.2, Math.sin(a)) * 0.58];
    const ma = ((hour + 12 - 6) / 12) * Math.PI;
    pal.moonPos = [0.5 - Math.cos(ma) * 0.42, 0.3 + Math.max(-0.2, Math.sin(ma)) * 0.58];
    pal.elev = elev;
    pal.night = elev < -4 ? 1 : 0;
    return pal;
  };
  Sky.fmt = (h) => { const hh = Math.floor(h) % 24, mm = Math.floor((h % 1) * 60); return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`; };
  return Sky;
})();
