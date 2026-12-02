'use strict';
// 冒险玩法：宝箱、陶罐、晶石、割草、碎片和尘土，以及右上角的像素 HUD（心 + 晶石数）
// 都是动态物体：每帧算好模型矩阵，跟主角的部件一起画（cls 3 = 普通物体）
P3.Adv = (() => {
  const M = P3.MAT, T = P3.m4.trs, mul = P3.m4.mul, PI = Math.PI;
  const A = { gems: 0, hearts: 3, maxHearts: 3 };
  let W, mesh = {}, chests = [], pots = [], gems = [], bits = [], grass = null, sprArr = null, sprIdx = null;
  const R = P3.rng(404);
  const mk = (fn) => { const b = new P3.Build(); fn(b); return P3.GL.mesh(b.data()); };

  A.init = (world) => {
    W = world;
    mesh.chestBase = mk((b) => {
      b.box(T([0, 0.2, 0]), 0.72, 0.4, 0.5, M.WOOD);
      for (const x of [-0.37, 0.37]) b.box(T([x, 0.2, 0]), 0.04, 0.42, 0.52, M.BRASS);      // 包角
      b.box(T([0, 0.2, 0]), 0.74, 0.06, 0.52, M.BRASS);
      b.box(T([0, 0.33, 0.255]), 0.12, 0.13, 0.03, M.BRASS);                                   // 锁扣
      b.box(T([0, 0.38, 0]), 0.62, 0.04, 0.4, M.HAIR);                                         // 箱内阴影
    });
    // 箱盖：铰链在后上沿（原点），向 +z 伸出
    mesh.chestLid = mk((b) => {
      b.box(T([0, 0.06, 0.25]), 0.72, 0.12, 0.5, M.WOOD);
      b.box(T([0, 0.16, 0.25]), 0.66, 0.08, 0.44, M.WOOD);
      for (const x of [-0.37, 0.37]) b.box(T([x, 0.09, 0.25]), 0.04, 0.2, 0.52, M.BRASS);
      b.box(T([0, 0.06, 0.5]), 0.12, 0.1, 0.03, M.BRASS);
    });
    mesh.pot = mk((b) => {
      b.frustum(T([0, 0, 0]), 0.36, 0.46, 0.18, M.STRAW, 8, PI / 8);
      b.frustum(T([0, 0.18, 0]), 0.46, 0.26, 0.2, M.STRAW, 8, PI / 8);
      b.frustum(T([0, 0.38, 0]), 0.2, 0.24, 0.07, M.STRAW, 8, PI / 8);
      b.frustum(T([0, 0.2, 0]), 0.475, 0.475, 0.04, M.SCARF, 8, PI / 8);                       // 一圈红纹
    });
    mesh.gem = mk((b) => {
      b.frustum(T([0, 0, 0]), 0.2, 0, 0.17, M.GEM, 4, PI / 4);
      b.frustum(T([0, 0, 0], 0, PI), 0.2, 0, 0.17, M.GEM, 4, PI / 4);
    });
    mesh.chipPot = mk((b) => b.box(T([0, 0, 0]), 0.1, 0.07, 0.03, M.STRAW));
    mesh.chipLeaf = mk((b) => b.box(T([0, 0, 0]), 0.06, 0.02, 0.06, M.GRASS));
    mesh.chipDust = mk((b) => b.box(T([0, 0, 0]), 0.09, 0.09, 0.09, M.CLOTH));

    const ok = (x, z, r) => W.levelAt(x, z) >= 0 && W.stairsY(x, z) === null && W.colliders.every((c) => Math.hypot(c.x - x, c.z - z) > c.r + r);
    const addChest = (x, z, face, prize) => {
      if (!ok(x, z, 0.4)) { console.log('[adv] chest blocked', x, z); return; }
      const c = { x, z, y: W.groundY(x, z), face, open: 0, opening: false, prize, col: { x, z, r: 0.42 } };
      W.colliders.push(c.col); chests.push(c);
    };
    const addPot = (x, z) => {
      if (!ok(x, z, 0.24)) { console.log('[adv] pot blocked', x, z); return; }
      const p = { x, z, y: W.groundY(x, z), rot: R() * PI, col: { x, z, r: 0.24 } };
      W.colliders.push(p.col); pots.push(p);
    };
    // 神社平台上一口宝箱，海边树下再藏一口
    addChest(25.0, 23.4, PI / 2, 20);
    addChest(13.6, 40.5, PI / 2, 10);
    for (const [x, z] of [[20.9, 26.9], [21.6, 27.5], [20.4, 27.7], [26.4, 26.6], [37.2, 37.9], [38.0, 37.5], [27.2, 23.6], [26.6, 24.0]]) addPot(x, z);
    for (const [x, z] of [[33.2, 49.4], [31.9, 46.2], [29.8, 41.6], [27.4, 35.6], [25.6, 31.4], [36.6, 55.5], [40.2, 46.8], [18.5, 33.5]]) dropGem(x, z, false);

    // 割草：草精灵按格子建索引，方便查附近的草
    sprArr = new Float32Array(W.meshData.sprites);
    sprIdx = new Map();
    for (let i = 0; i < W.grassCount; i++) {
      const k = Math.floor(sprArr[i * 14]) + ',' + Math.floor(sprArr[i * 14 + 2]);
      if (!sprIdx.has(k)) sprIdx.set(k, []);
      sprIdx.get(k).push(i);
    }
    initHUD();
  };

  function dropGem(x, z, pop = true) {
    const y = W.groundY(x, z);
    gems.push({ x, z, y, vy: pop ? 4.5 : 0, h: pop ? 0.05 : 0, t: R() * 10, ph: R() * 6 });
  }
  function burst(mesh, p, n, sp, up, life, grav = 18) {
    for (let k = 0; k < n && bits.length < 220; k++) {
      const a = R() * PI * 2, s = sp * (0.4 + R() * 0.6);
      bits.push({ mesh, p: [p[0], p[1], p[2]], v: [Math.cos(a) * s, up * (0.5 + R() * 0.7), Math.sin(a) * s], r: R() * 6, vr: (R() - 0.5) * 14, life, t: 0, grav, floor: W.groundY(p[0], p[2]) });
    }
  }

  // 斩击命中：前方扇形（回旋斩是整圈）里的草、陶罐
  function hit(e) {
    const f = [Math.sin(e.face), Math.cos(e.face)];
    const spin = e.kind === 'spin';
    const cx = e.p[0] + (spin ? 0 : f[0] * 0.55), cz = e.p[2] + (spin ? 0 : f[1] * 0.55);
    const r = spin ? 1.7 : 1.05;
    const inArc = (x, z) => {
      const dx = x - cx, dz = z - cz;
      if (dx * dx + dz * dz > r * r) return false;
      if (spin) return true;
      const ex = x - e.p[0], ez = z - e.p[2];
      return ex * f[0] + ez * f[1] > -0.15;
    };
    // 草
    let cut = 0;
    const gl = P3.GL.gl, buf = P3.Render.spriteBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf.ib);
    for (let gx = Math.floor(cx - r); gx <= Math.floor(cx + r); gx++) for (let gz = Math.floor(cz - r); gz <= Math.floor(cz + r); gz++) {
      for (const i of sprIdx.get(gx + ',' + gz) || []) {
        const o = i * 14;
        if (sprArr[o + 12] > 0.5) continue;
        if (Math.abs(sprArr[o + 1] - e.p[1]) > 0.6 || !inArc(sprArr[o], sprArr[o + 2])) continue;
        sprArr[o + 12] = 1;
        gl.bufferSubData(gl.ARRAY_BUFFER, o * 4, sprArr.subarray(o, o + 14));
        cut++;
        if (cut % 3 === 0) burst(mesh.chipLeaf, [sprArr[o], sprArr[o + 1] + 0.15, sprArr[o + 2]], 2, 1.6, 4.5, 0.9, 9);
        if (R() < 0.012) dropGem(sprArr[o], sprArr[o + 2]);
      }
    }
    // 陶罐
    for (let k = pots.length - 1; k >= 0; k--) {
      const p = pots[k];
      if (Math.abs(p.y - e.p[1]) > 0.6 || !inArc(p.x, p.z)) continue;
      burst(mesh.chipPot, [p.x, p.y + 0.25, p.z], 9, 2.6, 5.5, 1.3);
      W.colliders.splice(W.colliders.indexOf(p.col), 1);
      pots.splice(k, 1);
      if (R() < 0.6) dropGem(p.x, p.z);
    }
  }

  // F：身前有没开的宝箱就开箱，否则返回 false
  A.interact = () => {
    const Pl = P3.Player;
    const f = [Math.sin(Pl.facing), Math.cos(Pl.facing)];
    for (const c of chests) {
      if (c.open > 0 || c.opening) continue;
      const dx = c.x - Pl.pos[0], dz = c.z - Pl.pos[2], d = Math.hypot(dx, dz);
      if (d < 1.25 && (dx * f[0] + dz * f[1]) / d > 0.3) {
        c.opening = true; c.t = 0;
        Pl.facing = Math.atan2(dx, dz);
        return true;
      }
    }
    return false;
  };

  A.update = (dt, time) => {
    const Pl = P3.Player;
    for (const e of Pl.events) {
      if (e.type === 'hit') hit(e);
      if (e.type === 'dust') burst(mesh.chipDust, [e.p[0], e.p[1] + 0.05, e.p[2]], 2, 0.6, 0.9, 0.35, 0);
    }
    for (const c of chests) if (c.opening) {
      c.t += dt;
      c.open = Math.min(1, c.t / 0.45);
      if (c.t > 0.5 && !c.given) { c.given = true; A.gems += c.prize; Pl.press('itemget'); }
    }
    for (let k = gems.length - 1; k >= 0; k--) {
      const g = gems[k];
      g.t += dt;
      if (g.vy || g.h > 0) { g.vy -= 20 * dt; g.h += g.vy * dt; if (g.h <= 0) { g.h = 0; g.vy = Math.abs(g.vy) > 2 ? -g.vy * 0.4 : 0; } }
      if (g.t > 0.4 && Math.hypot(g.x - Pl.pos[0], g.z - Pl.pos[2]) < 0.55 && Math.abs(g.y - Pl.pos[1]) < 0.8) {
        A.gems++; gems.splice(k, 1);
        sparks.push({ p: [g.x, g.y + 0.5, g.z], t: 0 });
      }
    }
    for (let k = bits.length - 1; k >= 0; k--) {
      const b = bits[k];
      b.t += dt;
      if (b.t > b.life) { bits.splice(k, 1); continue; }
      b.v[1] -= b.grav * dt;
      if (b.grav === 9) { b.v[0] *= 1 - dt * 2.5; b.v[2] *= 1 - dt * 2.5; b.v[1] = Math.max(b.v[1], -1.2); } // 草叶飘
      for (let i = 0; i < 3; i++) b.p[i] += b.v[i] * dt;
      if (b.p[1] < b.floor + 0.03) { b.p[1] = b.floor + 0.03; b.v[1] *= -0.3; b.v[0] *= 0.5; b.v[2] *= 0.5; b.vr *= 0.5; }
      b.r += b.vr * dt;
    }
    for (let k = sparks.length - 1; k >= 0; k--) { sparks[k].t += dt; if (sparks[k].t > 0.5) sparks.splice(k, 1); }
    drawHUD();
  };
  const sparks = [];
  A.stats = () => ({ pots: pots.length, chests: chests.map((c) => +c.open.toFixed(2)), gemsOnGround: gems.length, bits: bits.length, cut: sprArr ? Array.from({ length: W.grassCount }, (_, i) => sprArr[i * 14 + 12]).filter((v) => v > 0.5).length : 0 });

  // 每帧的动态部件（低帧率取样：晶石转动和上下浮动按 8 fps 跳）
  A.parts = (time) => {
    const out = [];
    for (const c of chests) {
      const base = T([c.x, c.y, c.z], c.face);
      out.push({ mesh: mesh.chestBase, model: base, cls: 3, nox: true });
      const q = Math.round(c.open * 4) / 4;
      out.push({ mesh: mesh.chestLid, model: mul(base, T([0, 0.4, -0.25], 0, -q * 1.9)), cls: 3, nox: true });
    }
    for (const p of pots) out.push({ mesh: mesh.pot, model: T([p.x, p.y, p.z], p.rot), cls: 3, nox: true });
    const q8 = Math.floor(time * 8) / 8;
    for (const g of gems) {
      const bob = g.h + 0.32 + Math.round(Math.sin(q8 * 3 + g.ph) * 2) / 32;
      out.push({ mesh: mesh.gem, model: T([g.x, g.y + bob, g.z], q8 * 2.4 + g.ph), cls: 3, nox: true });
    }
    for (const b of bits) out.push({ mesh: b.mesh, model: T(b.p, b.r, b.r * 0.7), cls: 3, nox: true, ns: true });
    return out;
  };
  // 闪光：晶石偶尔闪一下、拾取时一圈
  A.sparkles = (time) => {
    const out = [];
    for (const g of gems) if (Math.floor(time * 6 + g.ph * 3) % 9 === 0) out.push([g.x + 0.08, g.y + g.h + 0.45, g.z, 3, 1.1, 1.2, 1.3, 1]);
    for (const s of sparks) { const r = 0.2 + s.t * 1.2; for (let k = 0; k < 4; k++) out.push([s.p[0] + Math.cos(k * PI / 2) * r, s.p[1], s.p[2] + Math.sin(k * PI / 2) * r, 3, 1.2, 1.2, 1.3, 1]); }
    return out;
  };

  // ---- HUD：画在 1/4 大小的 canvas 上，CSS 像素放大 ----
  let hud, hctx, last = '';
  function initHUD() {
    hud = document.createElement('canvas');
    hud.width = 96; hud.height = 20;
    hud.style.cssText = 'position:fixed;right:16px;top:14px;width:384px;height:80px;image-rendering:pixelated;pointer-events:none;';
    hud.id = 'advhud';
    document.body.appendChild(hud);
    hctx = hud.getContext('2d');
  }
  const HEART = ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'];
  const GEMI = ['..#..', '.###.', '#####', '.###.', '..#..'];
  const DIG = { 0: '111101101101111', 1: '010110010010111', 2: '111001111100111', 3: '111001111001111', 4: '101101111001001', 5: '111100111001111', 6: '111100111101111', 7: '111001010010010', 8: '111101111101111', 9: '111101111001111' };
  function px(x, y, c) { hctx.fillStyle = c; hctx.fillRect(x, y, 1, 1); }
  function drawHUD() {
    if (!hctx) return;
    const key = A.hearts + ':' + A.gems;
    if (key === last) return;
    last = key;
    hctx.clearRect(0, 0, 96, 20);
    for (let h = 0; h < A.maxHearts; h++) {
      const full = h < A.hearts;
      HEART.forEach((row, y) => [...row].forEach((ch, x) => {
        if (ch !== '#') return;
        const edge = y === 0 || x === 0 || x === row.length - 1 || HEART[y + 1] === undefined || HEART[y + 1][x] !== '#' || row[x - 1] !== '#' || row[x + 1] !== '#';
        px(2 + h * 9 + x, 3 + y, edge ? '#1a1020' : full ? (y < 2 && x < 3 ? '#ff9a8a' : '#e0384a') : '#3a2a38');
      }));
    }
    const gx = 34;
    GEMI.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === '#') px(gx + x, 3 + y, x + y < 4 ? '#d2f3ff' : y > 2 ? '#2f52a8' : '#4b8de0'); }));
    const s = String(A.gems).padStart(3, '0');
    [...s].forEach((d, i) => { const b = DIG[d]; for (let k = 0; k < 15; k++) if (b[k] === '1') { px(gx + 8 + i * 4 + (k % 3), 3 + Math.floor(k / 3), '#fff4d6'); } });
  }
  return A;
})();
