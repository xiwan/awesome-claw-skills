'use strict';
// 主循环、输入、界面
(() => {
  const canvas = document.getElementById('c');
  const hud = document.getElementById('hud');
  const optsEl = document.getElementById('opts');
  const W = P3.World;
  const t0 = performance.now();
  W.build();
  P3.Render.init(canvas, W);
  P3.Player.init(W.spawn);
  P3.Adv.init(W);
  P3.FX.initFireflies(W);
  const bootMs = performance.now() - t0;

  const deg = Math.PI / 180;
  const st = {
    time: 0,
    hour: P3.qn('t', 9.5),
    timeRate: P3.qn('rate', 0),
    yaw: P3.qn('yaw', 45) * deg,
    yawT: P3.qn('yaw', 45) * deg,
    pitch: 30 * deg,
    zoom: P3.qn('zoom', 1),
    zoomT: P3.qn('zoom', 1),
    snap: true, subpixel: true,
    dbg: P3.qn('dbg', 0),
    opt: { outline: true, quant: true, shadows: true, clouds: true, grass: true, water: true, refl: true, aa: true, xray: true },
    lights: [], charParts: [], glows: null, fire: W.fire,
    rain: P3.qn('rain', 0), rainT: P3.qn('rain', 0), flash: 0, nextFlash: 6,
  };
  if (P3.q.has('off')) for (const k of P3.q.get('off').split(',')) { if (k in st.opt) st.opt[k] = false; if (k === 'snap') st.snap = false; if (k === 'subpixel') st.subpixel = false; }
  if (P3.q.has('px')) { P3.Player.pos[0] = P3.qn('px', 0); P3.Player.pos[2] = P3.qn('pz', 0); P3.Player.pos[1] = W.groundY(P3.Player.pos[0], P3.Player.pos[2]); P3.Player.yS.reset(P3.Player.pos[1]); }
  const focusOf = () => [P3.Player.pos[0], P3.Player.pos[1] + 0.6, P3.Player.pos[2]];
  const camS = new P3.SOD(1.15, 1, 0, focusOf());
  const yawS = new P3.SOD(1.4, 1, 0, st.yaw);

  // ---- 输入 ----
  const keys = new Set();
  const input = { x: 0, y: 0, run: false, guard: false };
  let drag = null;
  const OPTS = [
    ['1', 'cam', '子像素相机'], ['2', 'outline', '深度/法线描边'], ['3', 'quant', '色阶光照'], ['4', 'shadows', '阴影'],
    ['5', 'clouds', '云影'], ['6', 'grass', '草/花/树叶精灵'], ['7', 'water', '水'], ['8', 'refl', '水面反射'],
    ['9', 'aa', '抗锯齿像素放大'], ['0', 'xray', '遮挡剪影'],
  ];
  const CAMMODES = ['吸附 + 子像素补偿', '只吸附（整像素跳）', '不吸附（像素闪烁）'];
  const DBG = ['成片', '法线缓冲', '深度缓冲', '边缘检测', '类别/光照档'];
  const camMode = () => (st.snap ? (st.subpixel ? 0 : 1) : 2);
  function toggle(id) {
    if (id === 'cam') {
      const m = (camMode() + 1) % 3;
      st.snap = m < 2; st.subpixel = m === 0;
    } else st.opt[id] = !st.opt[id];
    drawOpts();
  }
  addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (e.repeat && ['j', 'k', ' ', 'f'].includes(k)) return;
    keys.add(k);
    // 动作：J 攻击（连按三段斩，按住蓄力回旋斩）、K / 空格 翻滚、L 举盾、F 高举宝物
    if (k === 'j') P3.Player.press('attack');
    if (k === 'k' || k === ' ') P3.Player.press('roll');
    if (k === 'f' && !P3.Adv.interact()) P3.Player.press('itemget');
    const o = OPTS.find((x) => x[0] === k);
    if (o) toggle(o[1]);
    if (k === 'q') st.yawT = Math.round(st.yawT / (45 * deg)) * 45 * deg - 45 * deg;
    if (k === 'e') st.yawT = Math.round(st.yawT / (45 * deg)) * 45 * deg + 45 * deg;
    if (k === 't') { st.timeRate = st.timeRate ? 0 : 0.12; }
    if (k === '[') st.hour = (st.hour + 23.5) % 24;
    if (k === ']') st.hour = (st.hour + 0.5) % 24;
    if (k === 'r') { st.rainT = st.rainT > 0.5 ? 0 : 1; drawOpts(); }
    if (k === 'g') { st.dbg = (st.dbg + 1) % DBG.length; drawOpts(); }
    if (k === 'h') document.getElementById('ui').classList.toggle('hide');
    if (k === 'z') st.zoomT = 1;
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  });
  addEventListener('keyup', (e) => { const k = e.key.toLowerCase(); keys.delete(k); if (k === 'j') P3.Player.release('attack'); });
  addEventListener('blur', () => keys.clear());
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, yaw: st.yaw }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => { if (drag) { st.yaw = drag.yaw - (e.clientX - drag.x) * 0.006; st.yawT = st.yaw; yawS.reset(st.yaw); } });
  const endDrag = () => { if (!drag) return; drag = null; st.yawT = Math.round(st.yaw / (45 * deg)) * 45 * deg; };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); st.zoomT = P3.clamp(st.zoomT * Math.exp(-e.deltaY * 0.0015), 0.55, 2.6); }, { passive: false });

  function drawOpts() {
    optsEl.innerHTML = OPTS.map(([k, id, name]) => {
      const on = id === 'cam' ? camMode() === 0 : st.opt[id];
      const extra = id === 'cam' ? `：${CAMMODES[camMode()]}` : '';
      return `<div class="o ${on ? 'on' : 'off'}${id === 'cam' ? ' wide' : ''}" data-id="${id}"><b>${k}</b> ${name}${extra}</div>`;
    }).join('') + `<div class="o ${st.rainT > 0.5 ? 'on' : 'off'}" data-id="rain"><b>R</b> 下雨</div><div class="o on wide" data-id="dbg"><b>G</b> 视图：${DBG[st.dbg]}</div>`;
    for (const el of optsEl.querySelectorAll('.o')) el.onclick = () => { if (el.dataset.id === 'rain') { st.rainT = st.rainT > 0.5 ? 0 : 1; drawOpts(); } else if (el.dataset.id === 'dbg') { st.dbg = (st.dbg + 1) % DBG.length; drawOpts(); } else toggle(el.dataset.id); };
  }
  drawOpts();

  // ---- 尺寸 ----
  let devW = 0, devH = 0;
  function resize() {
    const dpr = window.devicePixelRatio || 1;
    devW = Math.max(2, Math.round(canvas.clientWidth * dpr));
    devH = Math.max(2, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== devW || canvas.height !== devH) { canvas.width = devW; canvas.height = devH; }
  }
  // 每个“美术像素”占几个设备像素：目标约 330 行
  const baseScale = () => Math.max(2, Math.round(devH / 330));

  // ---- 主循环 ----
  let last = performance.now(), fpsAcc = 0, fpsN = 0, fps = 0, frameMs = 0, zoomIdle = 0;
  function step(dt) {
    st.time += dt;
    st.hour = (st.hour + dt * st.timeRate) % 24;
    input.x = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
    input.y = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
    input.run = keys.has('shift');
    input.guard = keys.has('l');
    if (st.auto) { input.x = st.auto[0]; input.y = st.auto[1]; }
    if (st.autoGuard !== undefined) input.guard = st.autoGuard;
    if (!drag) st.yaw = yawS.update(dt, st.yawT);
    P3.Player.update(dt, input, st.yaw);
    st.focus = camS.update(dt, focusOf());
    const zPrev = st.zoom;
    st.zoom += (st.zoomT - st.zoom) * (1 - Math.exp(-dt * 10));
    zoomIdle = Math.abs(st.zoom - zPrev) > 1e-4 ? 0 : zoomIdle + dt;
    st.pal = P3.Sky.at(st.hour);
    // 下雨：阴天调色、没有云影、偶尔闪电（两下）
    st.rain += (st.rainT - st.rain) * (1 - Math.exp(-dt * 0.9));
    if (st.rain > 0.01) {
      const r = st.rain, p = st.pal;
      p.sunTint = p.sunTint.map((v, i) => v + (v * 0.6 + p.shadowTint[i] * 0.22 - v) * r);
      p.cloud *= 1 - r;
      p.sky = p.sky.map((v) => v * (1 - 0.45 * r));
      p.skyHi = p.skyHi.map((v) => v * (1 - 0.35 * r));
      p.lamp = Math.max(p.lamp, 0.4 * r);
      st.nextFlash -= dt;
      if (st.nextFlash < 0 && r > 0.7) { st.flashT = 0; st.nextFlash = 7 + Math.random() * 9; }
    }
    if (st.flashT !== undefined) {
      st.flashT += dt;
      const ft = st.flashT;
      st.flash = ft < 0.06 ? 0.8 : ft < 0.13 ? 0 : ft < 0.2 ? 0.55 : 0;
      if (ft > 0.25) st.flashT = undefined;
    } else st.flash = 0;
    st.lights = P3.FX.lights(W.lights, st.time, st.pal);
    st.charParts = P3.Player.parts(st.time).concat(P3.Adv.parts(st.time));
    st.player = P3.Player.pos;
    st.glows = P3.FX.glows(st.time, st.pal);
    // 主角的闪光（蓄力剑尖、高举宝物）白天也要画，接在萤火虫后面
    P3.Adv.update(dt, st.time);
    const sp = (P3.Player.sparkles || []).concat(P3.Adv.sparkles(st.time));
    if (sp.length) { const g = new Float32Array((st.glows ? st.glows.length : 0) + sp.length * 8); if (st.glows) g.set(st.glows); sp.forEach((s, i) => g.set(s, (st.glows ? st.glows.length : 0) + i * 8)); st.glows = g; }
    P3.Player.events.length = 0;
    const fp = P3.FX.updateFire(dt);
    if (fp) P3.Render.setFire(fp);
  }
  function render() {
    resize();
    let scale = baseScale() * st.zoom;
    // 缩放停下来后吸到整数倍，像素最干净
    if (zoomIdle > 0.25 && Math.abs(scale - Math.round(scale)) < 0.2) scale = Math.round(scale);
    st.scale = Math.max(1, scale);
    const t = performance.now();
    st.cam = P3.Render.frame(st, devW, devH);
    frameMs = performance.now() - t;
  }
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    step(dt);
    render();
    fpsAcc += dt; fpsN++;
    if (fpsAcc > 0.5) { fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; updHud(); }
    if (!P3.paused) requestAnimationFrame(loop);
  }
  function updHud() {
    const c = st.cam;
    hud.innerHTML = `${P3.Sky.fmt(st.hour)} ${st.timeRate ? '▶' : '⏸'} · ${fps.toFixed(0)} fps · CPU ${frameMs.toFixed(1)} ms<br>` +
      `内部分辨率 ${c.Wv}×${c.Hv}（每像素 ${st.scale.toFixed(2)} 设备像素）· 草 ${P3.Render.stats.grass} · 精灵 ${P3.Render.stats.sprites}`;
  }

  P3.debug = {
    st, bootMs,
    step(n = 1, dt = 1 / 60) { for (let i = 0; i < n; i++) step(dt); render(); return st.cam; },
    stop() { P3.paused = true; },
  };
  step(1 / 60);
  render();
  updHud();
  P3.ready = true;
  if (!P3.q.has('shot')) requestAnimationFrame((n) => { last = n; loop(n); });
})();
