// 子像素相机稳定性测试（在页面里 eval）：
//   node tools/shot.mjs /tmp/x.png "t=9.5" 1440 900 2 --steps 5 --eval "$(cat tools/stability.js)"
// 把相机沿屏幕右方向平移 k(+小数) 个像素，比较平移前后低分辨率画面（扣掉整数平移）。
// 期望：snap=true 时 changedPct ≈ 0（<0.1%），snap=false 时明显变大（>5%）= 像素闪烁。
(() => {
  const gl = P3.GL.gl, R = P3.Render, st = P3.debug.st;
  const grab = (c) => { gl.bindFramebuffer(gl.FRAMEBUFFER, R.F.b); const a = new Uint8Array(c.W * c.H * 4); gl.readPixels(0, 0, c.W, c.H, gl.RGBA, gl.UNSIGNED_BYTE, a); return a; };
  const keep = { ...st.opt };
  st.opt.water = false; st.opt.clouds = false; // 水纹/云影随时间动，测试时关掉
  P3.debug.step(3);
  const base = st.focus.slice();
  const dev = [gl.drawingBufferWidth, gl.drawingBufferHeight];
  const run = (snap, dpx) => {
    st.snap = snap; st.subpixel = snap;
    st.focus = base.slice(); const c1 = R.frame(st, dev[0], dev[1]); const A = grab(c1);
    st.focus = base.map((v, i) => v + c1.r[i] * c1.s * dpx); const c2 = R.frame(st, dev[0], dev[1]); const B = grab(c2);
    const k = Math.round(dpx); let diff = 0, n = 0;
    for (let y = 10; y < c1.H - 10; y++) for (let x = 10; x < c1.W - 10; x++) {
      const i = (y * c1.W + x) * 4, j = (y * c1.W + x - k) * 4; n++;
      if (Math.abs(A[i] - B[j]) + Math.abs(A[i + 1] - B[j + 1]) + Math.abs(A[i + 2] - B[j + 2]) > 6) diff++;
    }
    return { snap, dpx, changedPct: +((100 * diff) / n).toFixed(2), residualPx: c2.off.map((v) => +v.toFixed(2)) };
  };
  const out = [run(true, 3), run(true, 3.4), run(false, 3.4)];
  Object.assign(st.opt, keep); st.snap = true; st.subpixel = true; st.focus = base;
  return JSON.stringify(out);
})()
