'use strict';
// 渲染管线：太阳阴影 → 水面反射 → 低分辨率 G-buffer → 描边 → 水 → 发光 → 子像素放大
P3.Render = (() => {
  const G = P3.GL;
  let gl;
  const R = { ppu: 16, margin: 2, near: 1, far: 140, camDist: 60, shadowSize: 2048 };
  const P = {}; // programs
  const T = {}; // textures
  const F = {}; // fbos
  let allocW = 0, allocH = 0;
  let meshes = {}, spritesBuf = null, quad = null, glowBuf = null, fireQuad = null;

  R.P = P; R.F = F; R.T = T;
  R.init = (canvas, world) => {
    gl = G.init(canvas);
    const D = P3.SH.defines();
    const S = P3.SH;
    P.meshG = G.program('meshG', S.meshVS, S.meshFS, D);
    P.meshS = G.program('meshS', S.meshVS, S.meshFS, { ...D, SHADOW: 1 });
    P.meshR = G.program('meshR', S.meshVS, S.meshFS, { ...D, REFLECT: 1 });
    P.meshX = G.program('meshX', S.meshVS, S.meshFS, { ...D, XRAY: 1 });
    P.sprG = G.program('sprG', S.spriteVS, S.spriteFS, D);
    P.sprR = G.program('sprR', S.spriteVS, S.spriteFS, { ...D, REFLECT: 1 });
    P.outline = G.program('outline', S.fsVS, S.outlineFS, D);
    P.water = G.program('water', S.fsVS, S.waterFS, D);
    P.up = G.program('up', S.fsVS, S.upFS, D);
    P.rain = G.program('rain', S.fsVS, S.rainFS, D);
    P.glow = G.program('glow', S.glowVS, S.glowFS, D);
    P.fire = G.program('fire', S.fireVS, S.fireFS, D);

    // 色阶纹理 5 × 32
    const ramp = new Uint8Array(5 * 32 * 4);
    P3.RAMPS.forEach((row, m) => row.forEach((h, i) => { const c = P3.hex(h); ramp.set([c[0] * 255, c[1] * 255, c[2] * 255, 255], (m * 5 + i) * 4); }));
    T.ramp = G.tex(5, 32, { data: ramp });
    T.atlas = G.tex(P3.SPR.W, P3.SPR.H, { internal: gl.R8, format: gl.RED, data: P3.buildAtlas() });
    T.shadow = G.depthTex(R.shadowSize, R.shadowSize, true);
    F.shadow = G.fbo([], T.shadow);
    T.fire = G.tex(16, 24, { data: new Uint8Array(16 * 24 * 4) });
    T.mask = G.tex(world.MASK_SIZE, world.MASK_SIZE, { internal: gl.R8, format: gl.RED, data: world.mask });

    const md = world.meshData;
    meshes.terrain = G.mesh(md.terrain);
    meshes.props = G.mesh(md.props);
    meshes.caster = G.mesh(md.caster);
    spritesBuf = G.sprites(md.sprites);
    quad = G.quad();
    // 发光实例：[x,y,z,size, r,g,b,a]
    glowBuf = (() => {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const qb = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, qb);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
      const ib = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, ib);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 0); gl.vertexAttribDivisor(1, 1);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16); gl.vertexAttribDivisor(2, 1);
      gl.bindVertexArray(null);
      return { vao, ib, n: 0 };
    })();
    fireQuad = (() => {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const qb = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, qb);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
      gl.bindVertexArray(null);
      return { vao };
    })();
    R.stats = { tris: (md.terrain.length + md.props.length) / 27, sprites: md.sprites.length / 14, grass: world.grassCount };
  };

  function alloc(w, h) {
    if (w <= allocW && h <= allocH) return;
    allocW = Math.max(w, allocW); allocH = Math.max(h, allocH);
    for (const k of ['gCol', 'gNrm', 'gDep', 'rCol', 'rDep', 'A', 'B']) if (T[k]) gl.deleteTexture(T[k]);
    // 程序里记着的旧纹理也作废，否则 use() 会去绑已删除的纹理
    for (const p of Object.values(P)) for (const e of Object.values(p.u)) if (e.unit !== undefined) e.tex = null;
    for (const k of ['g', 'r', 'a', 'b', 'glow']) if (F[k]) gl.deleteFramebuffer(F[k]);
    T.gCol = G.tex(allocW, allocH);
    T.gNrm = G.tex(allocW, allocH);
    T.gDep = G.depthTex(allocW, allocH);
    T.rCol = G.tex(allocW, allocH);
    T.rDep = G.depthTex(allocW, allocH);
    T.A = G.tex(allocW, allocH, { filter: gl.LINEAR });
    T.B = G.tex(allocW, allocH, { filter: gl.LINEAR });
    F.g = G.fbo([T.gCol, T.gNrm], T.gDep);
    F.r = G.fbo([T.rCol], T.rDep);
    F.a = G.fbo([T.A]);
    F.b = G.fbo([T.B]);
    F.glow = G.fbo([T.B], T.gDep);
  }

  R.spriteBuffer = () => spritesBuf;
  R.setFire = (pixels) => {
    gl.bindTexture(gl.TEXTURE_2D, T.fire);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 16, 24, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  };

  // 相机：返回本帧的矩阵、吸附后的相机点与子像素残差
  R.camera = (st, devW, devH) => {
    const { v3 } = P3;
    const scale = st.scale;
    const M = R.margin;
    const Wv = Math.ceil(devW / scale), Hv = Math.ceil(devH / scale);
    const W = Wv + 2 * M, H = Hv + 2 * M;
    const s = 1 / R.ppu;
    const yaw = st.yaw, pitch = st.pitch;
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const f = [-Math.sin(yaw) * cp, -sp, -Math.cos(yaw) * cp];
    const r = [Math.cos(yaw), 0, -Math.sin(yaw)];
    const u = v3.cross(r, f);
    const Fo = st.focus;
    let Fs = Fo, off = [0, 0];
    if (st.snap) {
      const a = v3.dot(Fo, r), b = v3.dot(Fo, u);
      const a2 = Math.round(a / s) * s, b2 = Math.round(b / s) * s;
      Fs = v3.add(v3.add(Fo, v3.mul(r, a2 - a)), v3.mul(u, b2 - b));
      if (st.subpixel) off = [(a - a2) / s, (b - b2) / s];
    }
    const C = v3.sub(Fs, v3.mul(f, R.camDist));
    const VP = P3.m4.orthoBasis(r, u, f, C, (W / 2) * s, (H / 2) * s, R.near, R.far);
    return { W, H, Wv, Hv, s, f, r, u, C, VP, off, scale, M };
  };

  function sunMatrix(L) {
    const { v3 } = P3;
    const f = v3.mul(L, -1);
    let r = v3.cross(f, [0, 1, 0]);
    if (v3.len(r) < 1e-3) r = [1, 0, 0];
    r = v3.norm(r);
    const u = v3.cross(r, f);
    // 阴影相机覆盖整张地图（地图越大阴影越粗；超大地图可改成跟随焦点）
    const NW = P3.World.N;
    const c = [NW / 2, 0, NW / 2];
    const half = NW * 0.72, s = (half * 2) / R.shadowSize;
    // 阴影相机也吸附到纹素网格，阴影边缘不会爬
    const a = Math.round(v3.dot(c, r) / s) * s, b = Math.round(v3.dot(c, u) / s) * s;
    const cs = v3.add(v3.add(v3.mul(r, a), v3.mul(u, b)), v3.mul(f, v3.dot(c, f)));
    const C = v3.sub(cs, v3.mul(f, 70));
    return P3.m4.orthoBasis(r, u, f, C, half, half, 1, 150);
  }

  function commonU(p, ctx) {
    const st = ctx.st, pal = st.pal;
    p.setAll({
      uRamp: T.ramp, uShadow: T.shadow, uSunVP: ctx.sunVP, uL: pal.L, uSunTint: pal.sunTint, uShadowTint: pal.shadowTint,
      uEmis: pal.emis, uCloudAmt: pal.cloud, uTime: st.time, uQuant: st.opt.quant ? 1 : 0, uShadowOn: st.opt.shadows ? 1 : 0,
      uCloudOn: st.opt.clouds ? 1 : 0, uWind: [0.012, 0.006], uLP: ctx.lp, uLC: ctx.lc, uNL: ctx.nl,
      uCamR: ctx.cam.r, uCamU: ctx.cam.u, uCamF: ctx.cam.f, uWaterY: P3.World.WATER_Y, uMask: T.mask, uRain: st.rain || 0,
    });
  }

  function drawMeshes(p, ctx, list, opts = {}) {
    for (const it of list) {
      p.set('uModel', it.model || IDENT);
      p.set('uClass', it.cls !== undefined ? it.cls : 3);
      p.set('uZBias', opts.zbias || 0);
      it.mesh.draw();
    }
  }
  const IDENT = P3.m4.ident();

  R.frame = (st, devW, devH) => {
    const cam = R.camera(st, devW, devH);
    alloc(cam.W, cam.H);
    const pal = st.pal;
    const sunVP = sunMatrix(pal.L);
    // 点光源
    const lp = new Float32Array(32), lc = new Float32Array(32);
    let nl = 0;
    for (const L of st.lights) {
      if (nl >= 8 || L.i <= 0.001) continue;
      lp.set([L.p[0], L.p[1], L.p[2], L.r], nl * 4);
      lc.set([L.c[0] * L.i, L.c[1] * L.i, L.c[2] * L.i, 1], nl * 4);
      nl++;
    }
    const ctx = { st, cam, sunVP, lp, lc, nl };
    const world = [{ mesh: meshes.terrain, cls: 0 }, { mesh: meshes.props, cls: 3 }];
    const charParts = st.charParts.map((c) => ({ mesh: c.mesh, model: c.model, cls: c.cls !== undefined ? c.cls : 4, ns: c.ns, nox: c.nox }));
    const charSolid = charParts.filter((c) => !c.ns); // 剑光、碎屑不投影
    const charX = charSolid.filter((c) => !c.nox);    // 只有主角画遮挡剪影

    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);

    // 1. 太阳阴影
    if (st.opt.shadows) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, F.shadow);
      gl.viewport(0, 0, R.shadowSize, R.shadowSize);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      P.meshS.use();
      commonU(P.meshS, ctx);
      P.meshS.set('uVP', sunVP);
      drawMeshes(P.meshS, ctx, [...world, { mesh: meshes.caster, cls: 2 }, ...charSolid]);
    }

    const vpU = (p) => p.setAll({ uVP: cam.VP, uVPpx: [cam.W, cam.H], uS: cam.s, uNear: R.near, uFar: R.far, uPlayer: st.player, uWindDir: [0.8, 0.6] });

    // 2. 水面反射（同一台相机，几何体关于水面镜像）
    if (st.opt.water && st.opt.refl) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, F.r);
      gl.viewport(0, 0, cam.W, cam.H);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      P.meshR.use(); commonU(P.meshR, ctx); vpU(P.meshR);
      drawMeshes(P.meshR, ctx, [...world, ...charParts]);
      if (st.opt.grass) { P.sprR.use(); commonU(P.sprR, ctx); vpU(P.sprR); P.sprR.set('uAtlas', T.atlas); spritesBuf.draw(); }
    }

    // 3. G-buffer
    gl.bindFramebuffer(gl.FRAMEBUFFER, F.g);
    gl.viewport(0, 0, cam.W, cam.H);
    gl.clearBufferfv(gl.COLOR, 0, [pal.deep[0], pal.deep[1], pal.deep[2], 1]);
    gl.clearBufferfv(gl.COLOR, 1, [0.5, 0.5, 0, 0]);
    gl.clearBufferfv(gl.DEPTH, 0, [1]);
    P.meshG.use(); commonU(P.meshG, ctx); vpU(P.meshG);
    drawMeshes(P.meshG, ctx, world);
    if (st.opt.grass) { P.sprG.use(); commonU(P.sprG, ctx); vpU(P.sprG); P.sprG.set('uAtlas', T.atlas); spritesBuf.draw(); }
    // 角色被挡住时的抖动剪影：先画（深度 GREATER），再正常画角色盖上去
    if (st.opt.xray) {
      P.meshX.use(); commonU(P.meshX, ctx); vpU(P.meshX);
      gl.depthFunc(gl.GREATER); gl.depthMask(false);
      drawMeshes(P.meshX, ctx, charX, { zbias: (-0.35 * 2) / (R.far - R.near) });
      gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
      P.meshG.use();
    }
    drawMeshes(P.meshG, ctx, charParts);
    if (st.fire) {
      P.fire.use();
      P.fire.setAll({ uVP: cam.VP, uVPpx: [cam.W, cam.H], uFireSize: [16, 24], uFirePos: st.fire, uNear: R.near, uFar: R.far, uFire: T.fire });
      gl.bindVertexArray(fireQuad.vao);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    // 4. 描边
    gl.disable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, F.a);
    gl.viewport(0, 0, cam.W, cam.H);
    P.outline.use();
    const Lv = [P3.v3.dot(pal.L, cam.r), P3.v3.dot(pal.L, cam.u), P3.v3.dot(pal.L, cam.f)];
    P.outline.setAll({ uCol: T.gCol, uNrm: T.gNrm, uDep: T.gDep, uSize: [cam.W, cam.H], uS: cam.s, uNear: R.near, uFar: R.far, uOutline: st.opt.outline ? 1 : 0, uLV: Lv, uDbg: st.dbg });
    quad.draw();

    // 5. 水
    gl.bindFramebuffer(gl.FRAMEBUFFER, F.b);
    P.water.use(); commonU(P.water, ctx);
    P.water.setAll({
      uCol: T.A, uDep: T.gDep, uRefl: T.rCol, uSize: [cam.W, cam.H], uS: cam.s, uNear: R.near, uFar: R.far,
      uWaterOn: st.opt.water && st.dbg === 0 ? 1 : 0, uReflOn: st.opt.refl ? 1 : 0, uReflAmt: pal.refl, uCamPos: cam.C,
      uSky: pal.sky, uSkyHi: pal.skyHi, uShallow: pal.shallow, uDeep: pal.deep, uFoam: pal.foam, uNight: pal.night,
    });
    quad.draw();

    // 6. 发光点（萤火虫、火星）：叠加，受场景深度遮挡
    if (st.glows && st.glows.length && st.dbg === 0) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, F.glow);
      gl.enable(gl.DEPTH_TEST); gl.depthMask(false);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      P.glow.use();
      P.glow.setAll({ uVP: cam.VP, uVPpx: [cam.W, cam.H], uNear: R.near, uFar: R.far });
      gl.bindBuffer(gl.ARRAY_BUFFER, glowBuf.ib);
      gl.bufferData(gl.ARRAY_BUFFER, st.glows, gl.DYNAMIC_DRAW);
      gl.bindVertexArray(glowBuf.vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, st.glows.length / 8);
      gl.disable(gl.BLEND); gl.depthMask(true); gl.disable(gl.DEPTH_TEST);
    }

    // 6b. 雨 / 闪电（B → A）
    let outTex = T.B;
    if ((st.rain > 0.001 || st.flash > 0.001) && st.dbg === 0) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, F.a);
      gl.viewport(0, 0, cam.W, cam.H);
      P.rain.use(); commonU(P.rain, ctx);
      P.rain.setAll({ uCol: T.B, uNrm: T.gNrm, uDep: T.gDep, uSize: [cam.W, cam.H], uS: cam.s, uNear: R.near, uFar: R.far, uCamPos: cam.C, uRain: st.rain, uFlash: st.flash || 0 });
      quad.draw();
      outTex = T.A;
    }

    // 7. 放大到屏幕
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, devW, devH);
    P.up.use();
    P.up.setAll({ uTex: outTex, uAlloc: [allocW, allocH], uOff: cam.off, uMargin: [cam.M, cam.M], uScale: cam.scale, uAA: st.opt.aa ? 1 : 0 });
    quad.draw();
    gl.bindVertexArray(null);
    return cam;
  };
  return R;
})();
