'use strict';
// 横版小旅人：左右走、跳；3D 方块角色，步行每周期 8 个姿势跳帧播放；转身、围巾用二阶动力学
P3.Player = (() => {
  const M = P3.MAT;
  const T = P3.m4.trs;
  const Pl = {};
  let parts = null;
  function mk(fn) { const b = new P3.Build(); fn(b); return P3.GL.mesh(b.data()); }
  Pl.init = (spawn) => {
    parts = {
      torso: mk((b) => {
        b.box(T([0, 0.63, 0]), 0.46, 0.42, 0.3, M.TUNIC);
        b.box(T([0, 0.45, 0]), 0.49, 0.07, 0.33, M.WOOD);
        b.box(T([0, 1.0, 0]), 0.36, 0.32, 0.32, M.SKIN);
        b.box(T([0, 1.07, -0.11]), 0.38, 0.2, 0.14, M.HAIR);
        b.box(T([0.085, 0.99, 0.163]), 0.065, 0.09, 0.02, M.HAIR);
        b.box(T([-0.085, 0.99, 0.163]), 0.065, 0.09, 0.02, M.HAIR);
        b.box(T([0, 1.185, 0]), 0.76, 0.05, 0.76, M.STRAW);
        b.frustum(T([0, 1.2, 0]), 0.44, 0.03, 0.3, M.STRAW);
        b.box(T([0, 0.86, 0]), 0.42, 0.1, 0.36, M.SCARF);
      }),
      leg: mk((b) => { b.box(T([0, -0.2, 0]), 0.15, 0.4, 0.17, M.WOOD); b.box(T([0, -0.37, 0.03]), 0.16, 0.07, 0.22, M.HAIR); }),
      arm: mk((b) => { b.box(T([0, -0.16, 0]), 0.12, 0.34, 0.14, M.TUNIC); b.box(T([0, -0.36, 0]), 0.11, 0.08, 0.12, M.SKIN); }),
      tail: mk((b) => b.box(T([0, -0.16, 0]), 0.11, 0.34, 0.05, M.SCARF)),
    };
    const W = P3.World;
    Pl.pos = [spawn[0], W.groundAt(spawn[0]), 0];
    Pl.vy = 0; Pl.vx = 0; Pl.onGround = true; Pl.facing = 1; Pl.safeX = spawn[0];
    Pl.phase = 0; Pl.walk = 0; Pl.tail = 0; Pl.speed = 0;
    Pl.velS = new P3.SOD(3.4, 1, 0, 0);
    Pl.faceS = new P3.SOD(2.6, 0.8, 0, 1.2);
    Pl.tailS = new P3.SOD(2.2, 0.35, -0.5, 0);
    Pl.walkS = new P3.SOD(4, 1, 0, 0);
  };

  Pl.update = (dt, input) => {
    const W = P3.World;
    const p = Pl.pos;
    Pl.vx = Pl.velS.update(dt, input.x * (input.run ? 5.4 : 3.1));
    const nx = P3.clamp(p[0] + Pl.vx * dt, 1, W.L - 1);
    const gN = W.groundAt(nx);
    const blocked = Pl.onGround ? gN - p[1] > 0.55 : gN > p[1] + 0.05;
    if (!blocked) p[0] = nx; else { Pl.vx = 0; Pl.velS.y[0] = 0; }
    if (input.jump && Pl.onGround) { Pl.vy = 9.2; Pl.onGround = false; }
    input.jump = false;
    Pl.vy -= 26 * dt;
    p[1] += Pl.vy * dt;
    const g = W.groundAt(p[0]);
    if (p[1] <= g) { p[1] = g; Pl.vy = 0; Pl.onGround = true; }
    else if (Pl.onGround && Pl.vy <= 0 && p[1] - g < 0.6) { p[1] = g; Pl.vy = 0; }
    else Pl.onGround = false;
    // 掉进水里：回到最后站稳的岸上
    if (p[1] < W.WATER_Y - 1.1) { p[0] = Pl.safeX; p[1] = W.groundAt(p[0]) + 0.01; Pl.vy = 0; Pl.velS.reset(0); Pl.splash = 0.6; }
    if (Pl.onGround && g > W.WATER_Y + 0.1) Pl.safeX = p[0];
    if (Math.abs(Pl.vx) > 0.2) Pl.facing = Math.sign(Pl.vx);
    Pl.face = Pl.faceS.update(dt, Pl.facing * 1.2);
    const sp = Math.abs(Pl.vx);
    Pl.walk = P3.clamp(Pl.walkS.update(dt, sp > 0.3 && Pl.onGround ? 1 : 0), 0, 1);
    Pl.phase += sp * dt * 2.9;
    Pl.tail = Pl.tailS.update(dt, -(sp / 3) * 0.9 - 0.12 + (Pl.onGround ? 0 : -Pl.vy * 0.05));
    Pl.speed = sp;
  };

  Pl.parts = (time) => {
    const p = Pl.pos;
    const STEP = (Math.PI * 2) / 8;
    const ph = Math.floor(Pl.phase / STEP) * STEP;
    const w = Pl.walk > 0.5 ? 1 : 0;
    let sw = Math.sin(ph) * 0.62 * w;
    if (!Pl.onGround) sw = 0.55;
    const idle = w || !Pl.onGround ? 0 : Math.floor(time * 1.2) % 2;
    const bob = w ? (Math.abs(Math.cos(ph)) > 0.7 ? 1 / 16 : 0) : idle / 32;
    const root = T([p[0], p[1] + bob, p[2]], Pl.face);
    const at = (lp, rx = 0, rz = 0) => P3.m4.mul(root, T(lp, 0, rx, rz));
    const tq = Math.round(Pl.tail * 6) / 6 + (w ? 0 : Math.round(Math.sin(time * 1.7) * 2) / 20);
    const armUp = Pl.onGround ? 0 : -0.9;
    return [
      { mesh: parts.torso, model: root },
      { mesh: parts.leg, model: at([0.1, 0.42, 0], sw) },
      { mesh: parts.leg, model: at([-0.1, 0.42, 0], -sw * (Pl.onGround ? 1 : -0.4)) },
      { mesh: parts.arm, model: at([0.29, 0.8, 0], -sw * 0.8 + armUp, -0.08) },
      { mesh: parts.arm, model: at([-0.29, 0.8, 0], sw * 0.8 + armUp, 0.08) },
      { mesh: parts.tail, model: at([0.09, 0.87, -0.17], -tq) },
    ];
  };
  return Pl;
})();
