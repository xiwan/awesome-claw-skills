'use strict';
// 主角“阿岚”：方块拼的 3D 剑士。骨架 = 髋 / 头 / 双臂 / 双腿 / 斗篷 / 剑 / 盾，
// 动作用关键帧姿势描述，播放时按 12 fps 取帧（走跑按 8 姿势/周期），像手绘 sprite sheet。
// 动作：待机（呼吸、张望、收剑）、走、跑、翻滚、三段连斩、蓄力回旋斩、举盾、高举宝物。
P3.Player = (() => {
  const M = P3.MAT;
  const T = P3.m4.trs, mul = P3.m4.mul;
  const PI = Math.PI;
  const Pl = { events: [] };
  let parts = null;
  const ANIM_FPS = 12;
  const HERO_S = 1.18; // 角色整体比例（约 1.6 单位高、26 像素）

  function mk(fn) { const b = new P3.Build(); fn(b); return P3.GL.mesh(b.data()); }
  // 平移 + 不等比缩放（截锥压扁成椭圆截面）
  const SC = (t, sx, sy, sz) => { const m = T(t); m[0] = sx; m[5] = sy; m[10] = sz; return m; };
  // 剑光：在髋部坐标里的一段月牙（水平：绕 y；竖直：绕 x），分成 3 段按帧显示
  function arcMesh(kind, a0, a1, seg) {
    return mk((b) => {
      const n = 10, r0 = 0.42, r1 = 1.02;
      for (let i = 0; i < n; i++) {
        const u0 = i / n, u1 = (i + 1) / n;
        const t0 = a0 + (a1 - a0) * (seg[0] + (seg[1] - seg[0]) * u0), t1 = a0 + (a1 - a0) * (seg[0] + (seg[1] - seg[0]) * u1);
        const w0 = Math.sin(PI * (seg[0] + (seg[1] - seg[0]) * u0)), w1 = Math.sin(PI * (seg[0] + (seg[1] - seg[0]) * u1));
        const ri0 = r1 - (r1 - r0) * w0, ri1 = r1 - (r1 - r0) * w1;
        const P = kind === 'h'
          ? (r, t) => [Math.sin(t) * r, 0.3, Math.cos(t) * r]
          : (r, t) => [0.02, 0.32 + Math.sin(t) * r, Math.cos(t) * r];
        const N = kind === 'h' ? [0, 1, 0] : [1, 0, 0];
        b.quad(P(ri0, t0), P(r1, t0), P(r1, t1), P(ri1, t1), N, M.SLASH);
        b.quad(P(ri1, t1), P(r1, t1), P(r1, t0), P(ri0, t0), N.map((v) => -v), M.SLASH);
      }
    });
  }

  Pl.init = (spawn) => {
    parts = {
      // 髋部坐标原点在腰（离地 0.45），身体朝 +z，右手在 -x。
      // 外形全用多边截锥和低面球：轮廓是圆的，平直法线让每个面落在一个色阶上，像手绘的明暗块
      body: mk((b) => {
        b.frustum(SC([0, 0.02, 0], 1, 1, 0.72), 0.27, 0.235, 0.38, M.TUNIC, 8, PI / 8);   // 上身：上窄下宽
        b.frustum(SC([0, -0.13, 0], 1, 1, 0.78), 0.34, 0.28, 0.17, M.TUNIC, 8, PI / 8);   // 下摆外张
        b.frustum(SC([0, 0.04, 0], 1, 1, 0.74), 0.285, 0.285, 0.07, M.CLOTH, 8, PI / 8);  // 米白腰带
        b.box(T([0.12, -0.03, 0.15], 0, 0.15), 0.06, 0.13, 0.03, M.CLOTH);                 // 腰带垂下的一截
        b.frustum(SC([0, 0.36, 0.02], 1, 1, 0.8), 0.2, 0.15, 0.05, M.CLOTH, 8, PI / 8);   // 圆领
        b.sphere([-0.215, 0.33, 0], 0.085, M.TUNIC, { sub: 1 });                          // 圆肩
        b.sphere([0.215, 0.33, 0], 0.085, M.TUNIC, { sub: 1 });
        b.prism(mul(T([0, 0.25, -0.17]), T([0, 0, 0], 0, 0, PI + 0.55)), 0.045, 0.04, 0.6, 6, M.LEATHER); // 背后剑鞘
        b.prism(mul(T([0, 0.25, -0.17]), T([0, 0, 0], 0, 0, PI + 0.55)), 0.055, 0.055, 0.05, 6, M.BRASS);
      }),
      head: mk((b) => {
        b.sphere([0, 0.17, 0.005], 0.2, M.SKIN, { sub: 1, squash: 0.95 });               // 圆脸
        b.sphere([0, 0.245, -0.065], 0.205, M.HAIR, { sub: 1, squash: 0.92 });          // 头发罩住后脑和头顶，露出脸
        b.sphere([0.075, 0.315, 0.105], 0.065, M.HAIR, { sub: 0 });                      // 刘海两簇
        b.sphere([-0.085, 0.32, 0.095], 0.06, M.HAIR, { sub: 0 });
        b.sphere([0.165, 0.17, -0.03], 0.06, M.HAIR, { sub: 0, squash: 1.6 });          // 鬓发
        b.sphere([-0.165, 0.17, -0.03], 0.06, M.HAIR, { sub: 0, squash: 1.6 });
        b.sphere([0, 0.39, -0.1], 0.085, M.HAIR, { sub: 1 });                           // 发髻
        b.prism(T([0, 0.32, -0.08], 0, -0.5), 0.07, 0.07, 0.04, 8, M.SCARF);              // 红发绳
        b.box(T([0.05, 0.29, -0.2], 0.4, 0.35), 0.035, 0.12, 0.02, M.SCARF);             // 垂下的发带
        b.box(T([0.075, 0.155, 0.19]), 0.055, 0.085, 0.04, M.WOOD);                      // 眼睛
        b.box(T([-0.075, 0.155, 0.19]), 0.055, 0.085, 0.04, M.WOOD);
      }),
      // 斗篷：横向三段弯成弧形贴着后背，下摆收窄、两角圆
      cape: mk((b) => {
        const rows = [[0.03, 0.22, 0.05], [-0.18, 0.21, 0.035], [-0.38, 0.19, 0.02], [-0.5, 0.13, 0.03]];
        const pt = (y, w, bend, u) => [u * w, y, -Math.cos(u * 1.2) * 0.04 + bend * (1 - u * u)];
        for (let r = 0; r < rows.length - 1; r++) {
          const [y0, w0, b0] = rows[r], [y1, w1, b1] = rows[r + 1];
          for (let k = -2; k < 2; k++) {
            const u0 = k / 2, u1 = (k + 1) / 2;
            const A = pt(y0, w0, b0, u0), B = pt(y0, w0, b0, u1), C = pt(y1, w1, b1, u1), D = pt(y1, w1, b1, u0);
            b.triF(A, D, C, M.CAPE); b.triF(A, C, B, M.CAPE);
            b.triF(A, C, D, M.CAPE); b.triF(A, B, C, M.CAPE);
          }
        }
        b.frustum(SC([0, -0.04, 0.06], 1, 1, 0.7), 0.34, 0.3, 0.1, M.CAPE, 8, PI / 8);   // 放下的兜帽，围一圈
      }),
      arm: mk((b) => {
        b.prism(T([0, -0.2, 0]), 0.06, 0.068, 0.2, 6, M.TUNIC);                          // 上臂
        b.prism(T([0, -0.3, 0]), 0.064, 0.06, 0.11, 6, M.LEATHER);                       // 护腕
        b.sphere([0, -0.345, 0.005], 0.058, M.SKIN, { sub: 0 });                          // 拳头
      }),
      leg: mk((b) => {
        b.prism(T([0, -0.24, 0]), 0.07, 0.078, 0.24, 6, M.CLOTH);                        // 腿
        b.prism(T([0, -0.42, 0]), 0.082, 0.078, 0.19, 6, M.LEATHER);                     // 靴筒
        b.sphere([0, -0.4, 0.05], 0.085, M.LEATHER, { sub: 0, squash: 0.6 });            // 圆头靴
      }),
      // 剑：握把中心为原点，刃沿 +y
      sword: mk((b) => {
        b.box(T([0, 0, 0]), 0.05, 0.15, 0.05, M.LEATHER);
        b.box(T([0, -0.095, 0]), 0.07, 0.05, 0.07, M.BRASS);
        b.box(T([0, 0.09, 0]), 0.24, 0.045, 0.07, M.BRASS);
        b.box(T([0, 0.4, 0]), 0.075, 0.56, 0.028, M.METAL);
        b.frustum(T([0, 0.68, 0]), 0.075, 0.0, 0.1, M.METAL, 4, PI / 4);
      }),
      // 圆盾：面朝 +z，木面 + 铁箍 + 盾心 + 原创的白浪纹
      shield: mk((b) => {
        const R = (y) => T([0, 0, y], 0, PI / 2);
        b.prism(R(-0.035), 0.24, 0.24, 0.05, 10, M.METAL);
        b.prism(R(-0.02), 0.205, 0.205, 0.05, 10, M.WOOD);
        b.prism(R(0.025), 0.05, 0.04, 0.03, 8, M.METAL);
        for (let k = -1; k <= 1; k++) b.box(T([k * 0.09, -0.08 + Math.abs(k) * 0.03, 0.032], 0, 0, k * 0.5), 0.1, 0.035, 0.01, M.CLOTH);
        b.box(T([0, 0.11, 0.032]), 0.22, 0.03, 0.01, M.SCARF);
      }),
      gem: mk((b) => {
        b.frustum(T([0, 0, 0]), 0.24, 0.0, 0.2, M.GEM, 4, PI / 4);           // 八面体晶石
        b.frustum(T([0, 0, 0], 0, PI), 0.24, 0.0, 0.2, M.GEM, 4, PI / 4);
      }),
      arcH: [[0, 0.45], [0.2, 0.8], [0.6, 1]].map((s) => arcMesh('h', -1.9, 1.9, s)),
      arcV: [[0, 0.45], [0.2, 0.8], [0.6, 1]].map((s) => arcMesh('v', 2.3, -0.5, s)),
      ring: [[0, 0.34], [0.33, 0.67], [0.66, 1]].map((s) => arcMesh('h', 0, PI * 2, s)),
    };
    Pl.pos = spawn.slice();
    Pl.pos[1] = P3.World.groundY(Pl.pos[0], Pl.pos[2]);
    Pl.vel = [0, 0];
    Pl.facing = PI;
    Pl.phase = 0;
    Pl.walk = 0;
    Pl.velS = new P3.SOD(3.2, 1, 0, [0, 0]);
    Pl.yS = new P3.SOD(4.5, 0.55, 0, Pl.pos[1]);
    Pl.faceS = new P3.SOD(2.6, 0.8, 0, Pl.facing);
    Pl.capeS = new P3.SOD(2.0, 0.35, -0.4, 0);
    Pl.walkS = new P3.SOD(4, 1, 0, 0);
    Pl.act = null;           // 当前动作 { name, t, dur, ... }
    Pl.drawn = false;        // 剑在手上
    Pl.idleT = 0;
    Pl.hold = { attack: 0 }; // 按住攻击键的时长（蓄力）
    Pl.queue = null;         // 连斩缓冲
    Pl.combo = 0;
    Pl.item = null;          // 高举的物品网格
  };

  // ---- 输入 ----
  Pl.press = (k) => {
    if (k === 'attack') { Pl.hold.attack = 0.0001; if (Pl.act && Pl.act.name.startsWith('slash')) Pl.queue = 'attack'; else start('attack'); }
    if (k === 'roll') start('roll');
    if (k === 'itemget') start('itemget');
  };
  Pl.release = (k) => {
    if (k === 'attack') {
      const held = Pl.hold.attack; Pl.hold.attack = 0;
      if (Pl.act && Pl.act.name === 'charge') { if (Pl.act.ready) begin('spin'); else end(); }
      void held;
    }
  };
  const DUR = { slash1: 0.34, slash2: 0.34, slash3: 0.5, roll: 0.5, spin: 0.55, itemget: 1.8, draw: 0.16, sheathe: 0.42 };
  function begin(name, extra = {}) { Pl.act = { name, t: 0, dur: DUR[name] || 1e9, hit: false, ...extra }; Pl.idleT = 0; }
  function end() { Pl.act = null; Pl.idleT = 0; }
  function start(k) {
    const a = Pl.act;
    if (k === 'roll') { if (a && ['roll', 'itemget', 'spin'].includes(a.name)) return; begin('roll'); return; }
    if (k === 'itemget') { if (a) return; Pl.drawn = false; begin('itemget'); return; }
    if (k === 'attack') {
      if (a && !['charge', 'sheathe', 'guard'].includes(a.name)) return;
      Pl.drawn = true; Pl.combo = 1; begin('slash1');
    }
  }
  Pl.guard = false;

  // ---- 更新 ----
  Pl.update = (dt, input, yaw) => {
    const W = P3.World;
    const fh = [-Math.sin(yaw), -Math.cos(yaw)], rh = [Math.cos(yaw), -Math.sin(yaw)];
    let dx = fh[0] * input.y + rh[0] * input.x, dz = fh[1] * input.y + rh[1] * input.x;
    const l = Math.hypot(dx, dz);
    if (Pl.hold.attack > 0) Pl.hold.attack += dt;
    Pl.guard = !!input.guard && (!Pl.act || Pl.act.name === 'guard');
    if (Pl.guard && !Pl.act) { Pl.drawn = true; begin('guard'); }
    if (Pl.act && Pl.act.name === 'guard' && !input.guard) end();

    const a = Pl.act;
    let speed = input.run ? 5.2 : 3.0, lockFace = false;
    let tx = 0, tz = 0;
    if (l > 0) { tx = dx / l; tz = dz / l; }
    const fwd = [Math.sin(Pl.facing), Math.cos(Pl.facing)];
    if (a) {
      a.t += dt;
      const u = a.t / a.dur;
      if (a.name === 'roll') {
        // 翻滚：沿当前朝向冲出去，先快后慢
        if (a.t === dt && l > 0) Pl.facing = Math.atan2(tx, tz);
        const f2 = [Math.sin(Pl.facing), Math.cos(Pl.facing)];
        const v = 7.2 * (1 - u) + 1.2;
        Pl.velS.reset([f2[0] * v, f2[1] * v]); tx = f2[0]; tz = f2[1]; speed = v; lockFace = true;
        if (Math.floor(a.t * ANIM_FPS) % 3 === 0 && !a['d' + Math.floor(a.t * ANIM_FPS)]) { a['d' + Math.floor(a.t * ANIM_FPS)] = 1; Pl.events.push({ type: 'dust', p: Pl.pos.slice() }); }
        if (u >= 1) { end(); Pl.velS.reset([f2[0] * 1.2, f2[1] * 1.2]); }
      } else if (a.name.startsWith('slash') || a.name === 'spin') {
        // 出招时脚下往前垫半步，不吃方向键
        const step = a.name === 'slash3' ? 2.2 : a.name === 'spin' ? 0 : 1.4;
        const v = u < 0.5 ? step * (1 - u * 2) : 0;
        Pl.velS.reset([fwd[0] * v, fwd[1] * v]); tx = fwd[0]; tz = fwd[1]; speed = v; lockFace = true;
        const hitAt = a.name === 'slash3' ? 0.4 : a.name === 'spin' ? 0.15 : 0.32;
        if (!a.hit && u > hitAt) { a.hit = true; Pl.events.push({ type: 'hit', kind: a.name, p: Pl.pos.slice(), face: Pl.facing, r: a.name === 'spin' ? 1.6 : 1.15 }); }
        if (u >= 1) {
          if (Pl.queue === 'attack' && a.name !== 'slash3' && a.name !== 'spin') { Pl.queue = null; Pl.combo++; begin(a.name === 'slash1' ? 'slash2' : 'slash3'); }
          else if (Pl.hold.attack > 0 && a.name !== 'spin') begin('charge', { ready: false });
          else { Pl.queue = null; end(); }
        }
      } else if (a.name === 'charge') {
        speed = 1.4; lockFace = true;
        if (!a.ready && a.t > 0.75) { a.ready = true; Pl.events.push({ type: 'ready', p: Pl.pos.slice() }); }
      } else if (a.name === 'guard') {
        speed = 1.3; lockFace = true;
      } else if (a.name === 'itemget') {
        speed = 0; tx = tz = 0; lockFace = true;
        if (a.t > 0.08) Pl.facing = yaw + Math.round((Pl.facing - yaw) / (PI * 2)) * PI * 2; // 转身面向镜头
        if (u >= 1) end();
      } else if (a.name === 'sheathe' || a.name === 'draw') {
        speed = Math.min(speed, 1.5);
        if (a.name === 'sheathe' && u > 0.6) Pl.drawn = false;
        if (u >= 1) end();
      }
    }
    if (!a || !['roll', 'slash1', 'slash2', 'slash3', 'spin'].includes(a.name)) {
      if (l > 0 && !(a && a.name === 'itemget')) Pl.vel = Pl.velS.update(dt, [tx * speed, tz * speed]);
      else Pl.vel = Pl.velS.update(dt, [0, 0]);
    } else Pl.vel = Pl.velS.y.slice();

    const p = Pl.pos;
    const gy = W.groundY(p[0], p[2]);
    const tryMove = (nx, nz) => {
      if (!W.walkable(nx, nz, gy)) return false;
      for (const c of W.colliders) {
        const ddx = nx - c.x, ddz = nz - c.z, d = Math.hypot(ddx, ddz), rr = c.r + 0.22;
        if (d < rr && Math.abs(W.groundY(c.x, c.z) - gy) < 1.5) return false;
      }
      return true;
    };
    const nx = p[0] + Pl.vel[0] * dt, nz = p[2] + Pl.vel[1] * dt;
    if (tryMove(nx, p[2])) p[0] = nx; else Pl.velS.y[0] *= 0.3;
    if (tryMove(p[0], nz)) p[2] = nz; else Pl.velS.y[1] *= 0.3;
    const target = W.groundY(p[0], p[2]);
    p[1] = Pl.yS.update(dt, target);
    if (p[1] < target - 0.02 && target - p[1] > 0.4) p[1] = Math.max(p[1], target - 0.4);
    const sp = Math.hypot(Pl.vel[0], Pl.vel[1]);
    if (sp > 0.25 && !lockFace) {
      let want = Math.atan2(Pl.vel[0], Pl.vel[1]);
      while (want - Pl.facing > PI) want -= PI * 2;
      while (want - Pl.facing < -PI) want += PI * 2;
      Pl.facing = want;
    }
    Pl.face = Pl.faceS.update(dt, Pl.facing);
    const moving = sp > 0.3 && !(Pl.act && ['roll', 'slash1', 'slash2', 'slash3', 'spin', 'itemget'].includes(Pl.act.name));
    Pl.walk = P3.clamp(Pl.walkS.update(dt, moving ? 1 : 0), 0, 1);
    Pl.phase += sp * dt * (sp > 4 ? 2.2 : 2.9);
    Pl.speed = sp;
    Pl.running = sp > 4.2;
    // 斗篷：速度越快越往后飘，翻滚时甩起来
    const capeT = -(Math.min(sp, 6) / 6) * 1.1 - 0.08 - (Pl.act && Pl.act.name === 'roll' ? 0.6 : 0);
    Pl.cape = Pl.capeS.update(dt, capeT);
    // 闲下来 2.5 s 自动收剑
    if (!Pl.act && Pl.drawn && sp < 0.3) { Pl.idleT += dt; if (Pl.idleT > 2.5) begin('sheathe'); }
    else if (!Pl.act) Pl.idleT = sp < 0.3 ? Pl.idleT + dt : 0;
  };

  // ---- 姿势 ----
  // 关节角：aR/aL = 手臂 [rx, ry, rz]（rx<0 向前抬），lR/lL = 腿 rx，lean = 上身前倾，twist = 上身扭转
  // sword: 'back' | 'hand'，sY/sP/sR = 剑在髋部坐标里的朝向（sY>0 偏左，sP>0 抬起）
  const NEU = { y: 0, lean: 0, twist: 0, roll: 0, spinY: 0, hY: 0, hP: 0, aR: [0, 0, -0.08], aL: [0, 0, 0.08], lR: 0, lL: 0, sY: 0, sP: -0.25, sR: 0, sword: 'back', shield: 'back', arc: null, lift: 0 };
  const P = (o) => ({ ...NEU, ...o });
  const lerpPose = (A, B, k) => {
    const o = {};
    for (const key in A) {
      const a = A[key], b = B[key];
      if (Array.isArray(a)) o[key] = a.map((v, i) => v + (b[i] - v) * k);
      else if (typeof a === 'number') o[key] = a + (b - a) * k;
      else o[key] = k < 0.5 ? a : b;
    }
    return o;
  };
  // 关键帧：[u, pose]，u ∈ [0,1]
  const key = (frames, u) => {
    if (u <= frames[0][0]) return frames[0][1];
    for (let i = 0; i < frames.length - 1; i++) {
      const [u0, A] = frames[i], [u1, B] = frames[i + 1];
      if (u <= u1) return lerpPose(A, B, (u - u0) / (u1 - u0));
    }
    return frames[frames.length - 1][1];
  };
  const H = { sword: 'hand', shield: 'arm' };   // 拔剑状态的公共字段
  const READY = P({ ...H, aR: [-0.5, 0.2, -0.25], aL: [-0.35, -0.3, 0.3], sY: -0.35, sP: 0.15, lean: 0.08 });
  const A = {
    slash1: [ // 右 → 左横斩
      [0, P({ ...H, twist: -0.55, aR: [-1.2, -0.9, -0.6], aL: [-0.2, 0, 0.3], sY: -1.9, sP: 0.2, lean: 0.1, lR: -0.3, lL: 0.2 })],
      [0.28, P({ ...H, twist: -0.7, aR: [-1.3, -1.1, -0.7], aL: [-0.2, 0, 0.35], sY: -2.1, sP: 0.25, lean: 0.12, lR: -0.35, lL: 0.25 })],
      [0.5, P({ ...H, twist: 0.45, aR: [-1.45, 0.7, -0.2], aL: [0.1, 0, 0.3], sY: 1.3, sP: 0.05, lean: 0.25, lR: -0.5, lL: 0.35, arc: 'h' })],
      [1, P({ ...H, twist: 0.5, aR: [-1.1, 0.9, -0.2], aL: [0.15, 0, 0.3], sY: 1.7, sP: -0.1, lean: 0.18, lR: -0.4, lL: 0.3 })],
    ],
    slash2: [ // 左 → 右反手
      [0, P({ ...H, twist: 0.5, aR: [-1.3, 1.0, -0.2], aL: [0.1, 0, 0.3], sY: 1.8, sP: 0.25, lean: 0.15, lR: 0.3, lL: -0.3 })],
      [0.25, P({ ...H, twist: 0.6, aR: [-1.4, 1.1, -0.1], aL: [0.1, 0, 0.3], sY: 2.0, sP: 0.3, lean: 0.15, lR: 0.3, lL: -0.35 })],
      [0.5, P({ ...H, twist: -0.6, aR: [-1.4, -0.9, -0.7], aL: [-0.3, 0, 0.3], sY: -1.5, sP: 0.05, lean: 0.25, lR: 0.4, lL: -0.5, arc: 'h' })],
      [1, P({ ...H, twist: -0.55, aR: [-1.0, -1.0, -0.6], aL: [-0.3, 0, 0.3], sY: -1.9, sP: -0.1, lean: 0.15, lR: 0.3, lL: -0.35 })],
    ],
    slash3: [ // 跃起劈砍
      [0, P({ ...H, aR: [-2.6, 0, -0.2], aL: [-2.0, 0, 0.4], sY: 0, sP: 2.4, lean: -0.25, y: 0.02, lR: 0.2, lL: -0.2 })],
      [0.3, P({ ...H, aR: [-2.9, 0, -0.15], aL: [-2.4, 0, 0.4], sY: 0, sP: 2.7, lean: -0.3, y: 0.22, lR: -0.6, lL: 0.4 })],
      [0.5, P({ ...H, aR: [-0.9, 0, -0.15], aL: [-0.5, 0, 0.4], sY: 0, sP: -0.5, lean: 0.5, y: 0.05, lR: -0.9, lL: 0.6, arc: 'v' })],
      [0.62, P({ ...H, aR: [-0.7, 0, -0.15], aL: [-0.3, 0, 0.4], sY: 0, sP: -0.7, lean: 0.55, y: -0.12, lR: -0.9, lL: 0.7 })],
      [1, P({ ...H, aR: [-0.6, 0.1, -0.2], aL: [-0.3, -0.2, 0.3], sY: -0.2, sP: -0.3, lean: 0.3, y: -0.04, lR: -0.5, lL: 0.4 })],
    ],
    spin: [ // 回旋斩：剑平伸在右侧，整个人转一圈
      [0, P({ ...H, aR: [-1.45, -1.4, -0.3], aL: [-0.2, 0, 0.6], sY: -1.6, sP: 0.05, lean: 0.2, spinY: 0, lR: -0.3, lL: 0.3, y: -0.05 })],
      [0.15, P({ ...H, aR: [-1.45, -1.4, -0.3], aL: [-0.2, 0, 0.6], sY: -1.6, sP: 0.05, lean: 0.2, spinY: 0.6, lR: -0.3, lL: 0.3, y: -0.05, arc: 'ring' })],
      [0.8, P({ ...H, aR: [-1.45, -1.4, -0.3], aL: [-0.2, 0, 0.6], sY: -1.6, sP: 0.05, lean: 0.2, spinY: PI * 2, lR: -0.3, lL: 0.3, y: -0.05, arc: 'ring' })],
      [1, P({ ...H, aR: [-1.0, -0.6, -0.3], aL: [-0.2, 0, 0.4], sY: -0.9, sP: 0, lean: 0.12, spinY: PI * 2, lR: -0.2, lL: 0.2 })],
    ],
    roll: [
      [0, P({ y: -0.12, lean: 0.5, aR: [-1.0, 0, -0.2], aL: [-1.0, 0, 0.2], lR: -0.8, lL: -0.8 })],
      [0.15, P({ y: -0.05, lean: 0.4, aR: [-1.6, 0, -0.1], aL: [-1.6, 0, 0.1], lR: -1.4, lL: -1.4, roll: 0 })],
      [0.75, P({ y: -0.05, lean: 0.4, aR: [-1.6, 0, -0.1], aL: [-1.6, 0, 0.1], lR: -1.4, lL: -1.4, roll: PI * 2 })],
      [0.88, P({ y: -0.14, lean: 0.35, aR: [-0.6, 0, -0.3], aL: [-0.6, 0, 0.3], lR: -0.9, lL: -0.6, roll: PI * 2 })],
      [1, P({ roll: PI * 2 })],
    ],
    itemget: [ // 跳一下，双手把宝物举过头顶
      [0, P({ y: -0.1, lean: 0.2, aR: [-0.3, 0, -0.2], aL: [-0.3, 0, 0.2] })],
      [0.12, P({ y: 0.12, aR: [-2.9, 0, -0.35], aL: [-2.9, 0, 0.35], hP: -0.25, lift: 1 })],
      [0.2, P({ y: 0, aR: [-2.95, 0, -0.3], aL: [-2.95, 0, 0.3], hP: -0.2, lift: 1 })],
      [0.85, P({ y: 0, aR: [-2.95, 0, -0.3], aL: [-2.95, 0, 0.3], hP: -0.2, lift: 1 })],
      [1, P({ lift: 0 })],
    ],
    sheathe: [ // 手越过右肩把剑插回背后
      [0, READY],
      [0.45, P({ ...H, aR: [-2.6, -0.3, -0.6], sY: PI - 0.3, sP: -1.2, aL: [-0.1, 0, 0.2] })],
      [0.6, P({ aR: [-2.7, -0.3, -0.6], aL: [-0.1, 0, 0.2] })],
      [1, P({})],
    ],
  };

  function poseNow(time) {
    const a = Pl.act;
    if (a && A[a.name]) {
      const u = Math.min(1, Math.floor(a.t * ANIM_FPS) / ANIM_FPS / a.dur);   // 12 fps 取帧
      const p = key(A[a.name], u);
      if (a.name.startsWith('slash') || a.name === 'spin') p.arcSeg = arcSeg(a, A[a.name]);
      return p;
    }
    if (a && a.name === 'charge') {
      const blink = Math.floor(a.t * 8) % 2;
      return { ...P({ ...H, aR: [-0.4, -1.1, -0.5], aL: [-0.6, -0.3, 0.35], sY: -2.5, sP: -0.15, lean: 0.25, twist: -0.35, y: -0.06, lR: -0.35, lL: 0.25 }), charge: a.ready ? 2 : blink, ...walkLegs(0.5) };
    }
    if (a && a.name === 'guard') {
      return { ...P({ ...H, aL: [-1.45, -0.95, 0.15], aR: [-0.3, 0.2, -0.3], sY: -0.6, sP: -0.2, lean: 0.12, y: -0.03 }), ...walkLegs(0.45) };
    }
    const STEP = (PI * 2) / 8;
    const ph = Math.floor(Pl.phase / STEP) * STEP;
    const w = Pl.walk > 0.5 ? 1 : 0;
    const base = Pl.drawn ? READY : P({});
    if (w) {
      const run = Pl.running ? 1 : 0;
      const s = Math.sin(ph), c = Math.cos(ph);
      const leg = s * (run ? 0.95 : 0.62);
      const arm = run ? 0.9 : 0.55;
      const o = { ...base, lR: leg, lL: -leg, lean: base.lean + (run ? 0.28 : 0.04), y: Math.abs(c) > 0.7 ? (run ? 0.1 : 1 / 16) : 0 };
      if (!Pl.drawn) {
        o.aR = [-s * arm, 0, -0.1 - run * 0.15]; o.aL = [s * arm, 0, 0.1 + run * 0.15];
        if (run) { o.aR[0] -= 0.5; o.aL[0] -= 0.5; }
      } else {
        o.aL = [base.aL[0] + s * 0.25, base.aL[1], base.aL[2]];
        if (run) { o.aR = [0.4, 0.3, -0.35]; o.sY = -2.6; o.sP = -0.4; } // 跑起来剑往后拖
      }
      return o;
    }
    // 待机：两帧呼吸；每隔一阵左右张望
    const br = Math.floor(time * 1.4) % 2;
    const look = Math.floor(time / 4.5) % 3 === 2 ? (Math.floor(time * 2) % 4 < 2 ? 0.55 : -0.55) : 0;
    const o = { ...base, y: base.y - br / 48, hY: look };
    if (!Pl.drawn) { o.aR = [0.05, 0, -0.1 - br * 0.03]; o.aL = [0.05, 0, 0.1 + br * 0.03]; }
    return o;
  }
  const walkLegs = (k) => {
    const STEP = (PI * 2) / 8, ph = Math.floor(Pl.phase / STEP) * STEP;
    const w = Pl.walk > 0.5 ? Math.sin(ph) * 0.5 * k * 2 : 0;
    return { lR: w, lL: -w };
  };
  // 剑光在哪几帧出现：标了 arc 的关键帧前后各 1 帧
  function arcSeg(a, frames) {
    const fi = Math.floor(a.t * ANIM_FPS);
    const kf = frames.findIndex((f) => f[1].arc);
    if (kf < 0) return -1;
    const kind = frames[kf][1].arc;
    if (kind === 'ring') { const s = Math.floor((a.t / a.dur - 0.12) * 3 / 0.7); return s >= 0 && s < 3 ? s : -1; }
    const f0 = Math.floor(frames[kf - 1][0] * a.dur * ANIM_FPS) + 1;
    const s = fi - f0;
    return s >= 0 && s < 3 ? s : -1;
  }

  Pl.parts = (time) => {
    const p = Pl.pos;
    const o = poseNow(time);
    Pl.pose = o;
    const root0 = T([p[0], p[1] + o.y, p[2]], Pl.face + (o.spinY || 0), 0, 0, HERO_S);
    const root = o.roll ? mul(root0, mul(T([0, 0.4, 0], 0, o.roll), T([0, -0.4, 0]))) : root0;
    const hip = mul(root, T([0, 0.45, 0], o.twist, o.lean));
    const R3 = (a) => T([0, 0, 0], a[1], a[0], a[2]);
    const armR = mul(hip, mul(T([-0.29, 0.34, 0]), R3(o.aR)));
    const armL = mul(hip, mul(T([0.29, 0.34, 0]), R3(o.aL)));
    const head = mul(hip, T([0, 0.4, 0], o.hY, o.hP));
    const legR = mul(root, T([-0.1, 0.45, 0], 0, o.lR));
    const legL = mul(root, T([0.1, 0.45, 0], 0, o.lL));
    const cq = Math.round(Pl.cape * 6) / 6 + (Pl.walk > 0.5 ? 0 : Math.round(Math.sin(time * 1.6) * 2) / 24);
    const cape = mul(hip, T([0, 0.38, -0.16], 0, -cq));
    const out = [
      { mesh: parts.body, model: hip }, { mesh: parts.head, model: head }, { mesh: parts.cape, model: cape },
      { mesh: parts.arm, model: armR }, { mesh: parts.arm, model: armL },
      { mesh: parts.leg, model: legR }, { mesh: parts.leg, model: legL },
    ];
    // 剑：手里 = 手的位置 + 姿势给的朝向；背上 = 插在剑鞘里（剑鞘中心 [0,0.25,-0.19]，沿局部 y 朝左下）
    let swordM;
    if (o.sword === 'hand') {
      const hp = P3.m4.apply(armR, [0, -0.34, 0.02]);
      swordM = mul(hip, T([0, 0, 0], o.sY, PI / 2 - o.sP, o.sR));
      swordM[12] = hp[0]; swordM[13] = hp[1]; swordM[14] = hp[2];
    } else swordM = mul(hip, mul(T([0, 0.25, -0.19], 0, 0, PI + 0.55), T([0, -0.42, 0])));
    out.push({ mesh: parts.sword, model: swordM });
    // 盾：手臂上（面朝手臂外侧）或背上
    const shieldM = o.shield === 'arm' ? mul(armL, T([0.085, -0.22, 0.02], PI / 2)) : mul(hip, T([0, 0.18, -0.22], PI));
    out.push({ mesh: parts.shield, model: shieldM });
    // 剑光：横斩右→左按段 0,1,2 显示，反手左→右倒过来
    if (o.arcSeg !== undefined && o.arcSeg >= 0) {
      const kind = A[Pl.act.name].find((f) => f[1].arc)[1].arc;
      const list = kind === 'h' ? parts.arcH : kind === 'v' ? parts.arcV : parts.ring;
      const seg = Pl.act.name === 'slash2' ? 2 - o.arcSeg : o.arcSeg;
      out.push({ mesh: list[seg], model: mul(root0, T([0, 0.45, 0])), ns: true });
    }
    // 高举的宝物
    if (o.lift > 0.5) out.push({ mesh: parts.gem, model: T([p[0], p[1] + 1.98 + Math.round(Math.sin(time * 3) * 2) / 32, p[2]], time * 2) });
    Pl.sparkles = [];
    if (o.lift > 0.5 && Math.floor(time * 8) % 2 === 0) Pl.sparkles.push([p[0], p[1] + 2.02, p[2], 3, 1.2, 1.2, 1.3, 1]);
    if (o.charge) {
      const tip = P3.m4.apply(swordM, [0, 0.66, 0]);
      if (o.charge === 2) Pl.sparkles.push([tip[0], tip[1], tip[2], 5, 1.4, 1.3, 0.9, 1]);
      else if (o.charge === 1) Pl.sparkles.push([tip[0], tip[1], tip[2], 3, 0.9, 1.1, 1.3, 1]);
    }
    return out;
  };
  return Pl;
})();
