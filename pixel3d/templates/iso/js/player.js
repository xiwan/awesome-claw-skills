'use strict';
// 小旅人：几块方块拼的 3D 角色，按 8 帧/周期“跳帧”播放，像 sprite sheet；跟随相机、高度、围巾都用二阶动力学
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
    Pl.pos = spawn.slice();
    Pl.pos[1] = P3.World.groundY(Pl.pos[0], Pl.pos[2]);
    Pl.vel = [0, 0];
    Pl.facing = Math.PI;
    Pl.phase = 0;
    Pl.walk = 0;
    Pl.velS = new P3.SOD(3.2, 1, 0, [0, 0]);
    Pl.yS = new P3.SOD(4.5, 0.55, 0, Pl.pos[1]);
    Pl.faceS = new P3.SOD(2.6, 0.8, 0, Pl.facing);
    Pl.tailS = new P3.SOD(2.2, 0.35, -0.5, 0);
    Pl.walkS = new P3.SOD(4, 1, 0, 0);
  };

  Pl.update = (dt, input, yaw) => {
    const W = P3.World;
    const fh = [-Math.sin(yaw), -Math.cos(yaw)], rh = [Math.cos(yaw), -Math.sin(yaw)];
    let dx = fh[0] * input.y + rh[0] * input.x, dz = fh[1] * input.y + rh[1] * input.x;
    const l = Math.hypot(dx, dz);
    const speed = input.run ? 5.2 : 3.0;
    if (l > 0) { dx = (dx / l) * speed; dz = (dz / l) * speed; }
    Pl.vel = Pl.velS.update(dt, [dx, dz]);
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
    if (sp > 0.25) {
      let want = Math.atan2(Pl.vel[0], Pl.vel[1]);
      while (want - Pl.facing > Math.PI) want -= Math.PI * 2;
      while (want - Pl.facing < -Math.PI) want += Math.PI * 2;
      Pl.facing = want;
    }
    Pl.face = Pl.faceS.update(dt, Pl.facing);
    Pl.walk = P3.clamp(Pl.walkS.update(dt, sp > 0.3 ? 1 : 0), 0, 1);
    Pl.phase += sp * dt * 2.9;
    Pl.tail = Pl.tailS.update(dt, -(sp / 3) * 0.9 - 0.12);
    Pl.speed = sp;
  };

  Pl.parts = (time) => {
    const p = Pl.pos;
    const STEP = (Math.PI * 2) / 8;
    const ph = Math.floor(Pl.phase / STEP) * STEP; // 跳帧：每周期 8 个姿势
    const w = Pl.walk > 0.5 ? 1 : 0;
    const sw = Math.sin(ph) * 0.62 * w;
    const idle = w ? 0 : Math.floor(time * 1.2) % 2;
    const bob = w ? (Math.abs(Math.cos(ph)) > 0.7 ? 1 / 16 : 0) : idle / 32;
    const root = T([p[0], p[1] + bob, p[2]], Pl.face);
    const at = (lp, rx = 0, rz = 0) => P3.m4.mul(root, T(lp, 0, rx, rz));
    const tq = Math.round(Pl.tail * 6) / 6 + (w ? 0 : Math.round(Math.sin(time * 1.7) * 2) / 20);
    return [
      { mesh: parts.torso, model: root },
      { mesh: parts.leg, model: at([0.1, 0.42, 0], sw) },
      { mesh: parts.leg, model: at([-0.1, 0.42, 0], -sw) },
      { mesh: parts.arm, model: at([0.29, 0.8, 0], -sw * 0.8, -0.08) },
      { mesh: parts.arm, model: at([-0.29, 0.8, 0], sw * 0.8, 0.08) },
      { mesh: parts.tail, model: at([0.09, 0.87, -0.17], -tq) },
    ];
  };
  return Pl;
})();
