'use strict';
// 侧视管线：太阳阴影（跟随焦点）→ 主层 G-buffer → 描边 → 水（带反射权重）→ 发光
//          → 每个视差层各自 G-buffer + 描边（各自吸附的相机）→ 合成：天空 + 层 + 主层 + 镜像倒影 + 前景 + 雨
P3.Render = (() => {
  const G = P3.GL;
  let gl;
  const R = { ppu: 16, margin: 2, near: 1, far: 140, camDist: 60, shadowSize: 2048 };
  const P = {}, T = {}, F = {};
  R.P = P; R.F = F; R.T = T;
  let allocW = 0, allocH = 0;
  let meshes = {}, layerMeshes = [], spritesBuf = null, quad = null, glowBuf = null, fireQuad = null;
  let nLayers = 0;

  const quadVao = (inst) => {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const qb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, qb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    let ib = null;
    if (inst) {
      ib = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, ib);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 0); gl.vertexAttribDivisor(1, 1);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16); gl.vertexAttribDivisor(2, 1);
    }
    gl.bindVertexArray(null);
    return { vao, ib };
  };

  R.init = (canvas, world) => {
    gl = G.init(canvas);
    const D = P3.SH.defines();
    const S = P3.SH;
    P.meshG = G.program('meshG', S.meshVS, S.meshFS, D);
    P.meshS = G.program('meshS', S.meshVS, S.meshFS, { ...D, SHADOW: 1 });
    P.meshX = G.program('meshX', S.meshVS, S.meshFS, { ...D, XRAY: 1 });
    P.sprG = G.program('sprG', S.spriteVS, S.spriteFS, D);
    P.outline = G.program('outline', S.fsVS, S.outlineFS, D);
    P.water = G.program('water', S.fsVS, S.waterSideFS, D);
    P.comp = G.program('comp', S.fsVS, S.compFS, D);
    P.glow = G.program('glow', S.glowVS, S.glowFS, D);
    P.fire = G.program('fire', S.fireVS, S.fireFS, D);

    const ramp = new Uint8Array(5 * 32 * 4);
    P3.RAMPS.forEach((row, m) => row.forEach((h, i) => { const c = P3.hex(h); ramp.set([c[0] * 255, c[1] * 255, c[2] * 255, 255], (m * 5 + i) * 4); }));
    T.ramp = G.tex(5, 32, { data: ramp });
    T.atlas = G.tex(P3.SPR.W, P3.SPR.H, { internal: gl.R8, format: gl.RED, data: P3.buildAtlas() });
    T.shadow = G.depthTex(R.shadowSize, R.shadowSize, true);
    F.shadow = G.fbo([], T.shadow);
    T.fire = G.tex(16, 24, { data: new Uint8Array(16 * 24 * 4) });
    T.mask = G.tex(world.MASK_SIZE, world.MASK_SIZE, { internal: gl.R8, format: gl.RED, data: world.mask });

    const md = world.meshData;
    meshes.main = G.mesh(md.terrain);
    meshes.caster = G.mesh(md.caster);
    layerMeshes = world.layers.map((l) => G.mesh(l.mesh));
    nLayers = world.layers.length;
    spritesBuf = G.sprites(md.sprites);
    quad = G.quad();
    glowBuf = quadVao(true);
    fireQuad = quadVao(false);
    R.stats = { tris: md.terrain.length / 27 + world.layers.reduce((s, l) => s + l.mesh.length / 27, 0), sprites: md.sprites.length / 14, grass: world.grassCount };
  };

  function alloc(w, h) {
    if (w <= allocW && h <= allocH) return;
    allocW = Math.max(w, allocW); allocH = Math.max(h, allocH);
    for (const k of Object.keys(T)) if (/^(gCol|gNrm|gDep|A|B|Wr|L\d)$/.test(k)) gl.deleteTexture(T[k]);
    for (const k of Object.keys(F)) if (k !== 'shadow') gl.deleteFramebuffer(F[k]);
    for (const p of Object.values(P)) for (const e of Object.values(p.u)) if (e.unit !== undefined) e.tex = null;
    T.gCol = G.tex(allocW, allocH);
    T.gNrm = G.tex(allocW, allocH);
    T.gDep = G.depthTex(allocW, allocH);
    T.A = G.tex(allocW, allocH);
    T.B = G.tex(allocW, allocH, { filter: gl.LINEAR });
    T.Wr = G.tex(allocW, allocH);
    F.g = G.fbo([T.gCol, T.gNrm], T.gDep);
    F.a = G.fbo([T.A]);
    F.b = G.fbo([T.B, T.Wr]);
    F.glow = G.fbo([T.B], T.gDep);
    for (let i = 0; i < nLayers; i++) { T['L' + i] = G.tex(allocW, allocH, { filter: gl.LINEAR }); F['l' + i] = G.fbo([T['L' + i]]); }
  }

  R.setFire = (pixels) => {
    gl.bindTexture(gl.TEXTURE_2D, T.fire);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 16, 24, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  };

  // 侧视相机：yaw=0（看向 -z），俯角 pitch（默认 0 = 纯平视）；焦点按 right/up 吸附到像素网格
  R.camera = (st, devW, devH, focus) => {
    const { v3 } = P3;
    const scale = st.scale, M = R.margin;
    const Wv = Math.ceil(devW / scale), Hv = Math.ceil(devH / scale);
    const W = Wv + 2 * M, H = Hv + 2 * M;
    const s = 1 / R.ppu;
    const cp = Math.cos(st.pitch), sp = Math.sin(st.pitch);
    const f = [0, -sp, -cp], r = [1, 0, 0];
    const u = v3.cross(r, f);
    let Fs = focus, off = [0, 0];
    if (st.snap) {
      const a = v3.dot(focus, r), b = v3.dot(focus, u);
      const a2 = Math.round(a / s) * s, b2 = Math.round(b / s) * s;
      Fs = v3.add(v3.add(focus, v3.mul(r, a2 - a)), v3.mul(u, b2 - b));
      if (st.subpixel) off = [(a - a2) / s, (b - b2) / s];
    }
    const C = v3.sub(Fs, v3.mul(f, R.camDist));
    const VP = P3.m4.orthoBasis(r, u, f, C, (W / 2) * s, (H / 2) * s, R.near, R.far);
    return { W, H, Wv, Hv, s, f, r, u, C, VP, off, scale, M, focus: Fs };
  };

  function sunMatrix(L, focus) {
    const { v3 } = P3;
    const f = v3.mul(L, -1);
    let r = v3.cross(f, [0, 1, 0]);
    if (v3.len(r) < 1e-3) r = [1, 0, 0];
    r = v3.norm(r);
    const u = v3.cross(r, f);
    const half = 30, s = (half * 2) / R.shadowSize;
    const c = [focus[0], 3, -3];
    const a = Math.round(v3.dot(c, r) / s) * s, b = Math.round(v3.dot(c, u) / s) * s;
    const cs = v3.add(v3.add(v3.mul(r, a), v3.mul(u, b)), v3.mul(f, v3.dot(c, f)));
    const C = v3.sub(cs, v3.mul(f, 70));
    return P3.m4.orthoBasis(r, u, f, C, half, half, 1, 150);
  }

  function commonU(p, ctx, cam) {
    const st = ctx.st, pal = st.pal;
    p.setAll({
      uRamp: T.ramp, uShadow: T.shadow, uSunVP: ctx.sunVP, uL: pal.L, uSunTint: pal.sunTint, uShadowTint: pal.shadowTint,
      uEmis: pal.emis, uCloudAmt: pal.cloud, uTime: st.time, uQuant: st.opt.quant ? 1 : 0, uShadowOn: ctx.shadowOn ? 1 : 0,
      uCloudOn: st.opt.clouds ? 1 : 0, uWind: [0.012, 0.006], uLP: ctx.lp, uLC: ctx.lc, uNL: ctx.nl,
      uCamR: cam.r, uCamU: cam.u, uCamF: cam.f, uWaterY: P3.World.WATER_Y, uMask: T.mask, uRain: st.rain || 0,
      uVP: cam.VP, uVPpx: [cam.W, cam.H], uS: cam.s, uNear: R.near, uFar: R.far, uPlayer: st.player, uWindDir: [1, 0.15],
      uTanPitch: Math.tan(st.pitch),
    });
  }
  const IDENT = P3.m4.ident();
  function drawMeshes(p, list, zbias = 0) {
    for (const it of list) {
      p.set('uModel', it.model || IDENT);
      p.set('uClass', it.cls !== undefined ? it.cls : 3);
      p.set('uZBias', zbias);
      it.mesh.draw();
    }
  }
  function outlinePass(ctx, cam, fbo) {
    gl.disable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, cam.W, cam.H);
    P.outline.use();
    const L = ctx.st.pal.L;
    P.outline.setAll({ uCol: T.gCol, uNrm: T.gNrm, uDep: T.gDep, uSize: [cam.W, cam.H], uS: cam.s, uNear: R.near, uFar: R.far, uOutline: ctx.st.opt.outline ? 1 : 0, uLV: [P3.v3.dot(L, cam.r), P3.v3.dot(L, cam.u), P3.v3.dot(L, cam.f)], uDbg: ctx.st.dbg });
    quad.draw();
  }
  function beginG(cam) {
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, F.g);
    gl.viewport(0, 0, cam.W, cam.H);
    gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
    gl.clearBufferfv(gl.COLOR, 1, [0.5, 0.5, 0, 0]);
    gl.clearBufferfv(gl.DEPTH, 0, [1]);
  }

  R.frame = (st, devW, devH) => {
    const cam = R.camera(st, devW, devH, st.focus);
    alloc(cam.W, cam.H);
    const pal = st.pal;
    const sunVP = sunMatrix(pal.L, st.focus);
    const lp = new Float32Array(32), lc = new Float32Array(32);
    let nl = 0;
    for (const Lg of st.lights) {
      if (nl >= 8 || Lg.i <= 0.001 || Math.abs(Lg.p[0] - st.focus[0]) > 30) continue;
      lp.set([Lg.p[0], Lg.p[1], Lg.p[2], Lg.r], nl * 4);
      lc.set([Lg.c[0] * Lg.i, Lg.c[1] * Lg.i, Lg.c[2] * Lg.i, 1], nl * 4);
      nl++;
    }
    const ctx = { st, sunVP, lp, lc, nl, shadowOn: st.opt.shadows };
    const main = [{ mesh: meshes.main, cls: 0 }];
    const charParts = st.charParts.map((c) => ({ mesh: c.mesh, model: c.model, cls: 4 }));
    gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);

    // 1. 阴影
    if (st.opt.shadows) {
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
      gl.bindFramebuffer(gl.FRAMEBUFFER, F.shadow);
      gl.viewport(0, 0, R.shadowSize, R.shadowSize);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      P.meshS.use();
      P.meshS.set('uVP', sunVP);
      drawMeshes(P.meshS, [...main, { mesh: meshes.caster }, ...charParts]);
    }

    // 2. 主层 G-buffer
    beginG(cam);
    P.meshG.use(); commonU(P.meshG, ctx, cam);
    drawMeshes(P.meshG, main);
    if (st.opt.grass) { P.sprG.use(); commonU(P.sprG, ctx, cam); P.sprG.set('uAtlas', T.atlas); spritesBuf.draw(); }
    if (st.opt.xray) {
      P.meshX.use(); commonU(P.meshX, ctx, cam);
      gl.depthFunc(gl.GREATER); gl.depthMask(false);
      drawMeshes(P.meshX, charParts, (-0.35 * 2) / (R.far - R.near));
      gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
    }
    P.meshG.use(); commonU(P.meshG, ctx, cam);
    drawMeshes(P.meshG, charParts);
    if (st.fire) {
      P.fire.use();
      P.fire.setAll({ uVP: cam.VP, uVPpx: [cam.W, cam.H], uFireSize: [16, 24], uFirePos: st.fire, uNear: R.near, uFar: R.far, uFire: T.fire });
      gl.bindVertexArray(fireQuad.vao);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
    outlinePass(ctx, cam, F.a);

    // 3. 水（A → B，另写一张反射权重 Wr）
    gl.bindFramebuffer(gl.FRAMEBUFFER, F.b);
    P.water.use(); commonU(P.water, ctx, cam);
    P.water.setAll({
      uCol: T.A, uDep: T.gDep, uSize: [cam.W, cam.H], uWaterOn: st.opt.water && st.dbg === 0 ? 1 : 0, uReflAmt: pal.refl,
      uCamPos: cam.C, uShallow: pal.shallow, uDeep: pal.deep, uFoam: pal.foam, uWaterZ: P3.World.WATER_Z, uWaterBack: P3.World.WATER_BACK,
    });
    quad.draw();

    // 4. 发光点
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
      gl.disable(gl.BLEND); gl.depthMask(true);
    }

    // 5. 视差层：每层一台自己吸附的相机（子像素残差各自带到合成里）
    const layerCams = [];
    const lctx = { ...ctx, shadowOn: false, nl: 0 };
    if (st.opt.layers) {
      P3.World.layers.forEach((Ly, i) => {
        const fc = [st.focus[0] * Ly.k, Ly.baseY + (st.focus[1] - 4) * Ly.kY, 0];
        const lc2 = R.camera(st, devW, devH, fc);
        layerCams.push(lc2);
        beginG(lc2);
        P.meshG.use(); commonU(P.meshG, lctx, lc2);
        drawMeshes(P.meshG, [{ mesh: layerMeshes[i], cls: 3 }]);
        outlinePass(lctx, lc2, F['l' + i]);
      });
    }

    // 6. 合成到屏幕
    gl.disable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, devW, devH);
    P.comp.use();
    const Ys = P3.v3.dot(P3.v3.sub([0, P3.World.WATER_Y, P3.World.WATER_Z], cam.C), cam.u) / cam.s + cam.H / 2;
    const offs = [0, 1, 2, 3].map((i) => (layerCams[i] ? layerCams[i].off : [0, 0]));
    const fogs = P3.World.layers.map((l) => l.fog);
    const sun = pal.night ? pal.moonPos : pal.sunPos;
    P.comp.setAll({
      uMain: T.B, uRefW: T.Wr, uL0: T.L0, uL1: T.L1, uL2: T.L2, uFG: T.L3,
      uAlloc: [allocW, allocH], uMargin: [cam.M, cam.M], uScale: cam.scale, uAA: st.opt.aa ? 1 : 0,
      uOff: cam.off, uOff0: offs[0], uOff1: offs[1], uOff2: offs[2], uOffF: offs[3],
      uFog0: fogs[0], uFog1: fogs[1], uFog2: fogs[2], uFogC: pal.skyHor, uFgTint: pal.shadowTint,
      uSkyTop: pal.skyTop, uSkyHor: pal.skyHor, uSunC: pal.sunC, uCloudC: pal.cloudC, uSunPx: [devW * sun[0], devH * sun[1]],
      uNight: pal.night, uYs: Ys, uTime: st.time, uRain: st.rain || 0, uFlash: st.flash || 0,
      uLayersOn: st.opt.layers && st.dbg === 0 ? 1 : 0, uReflOn: st.opt.refl ? 1 : 0, uDev: [devW, devH],
      uCamPx: [cam.focus[0] / cam.s, cam.focus[1] / cam.s], uCloudOn: st.opt.clouds ? 1 : 0, uDbgOn: st.dbg ? 1 : 0,
    });
    quad.draw();
    gl.bindVertexArray(null);
    return cam;
  };
  return R;
})();
