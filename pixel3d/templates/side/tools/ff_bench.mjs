// 无头 Firefox 帧时间（WebDriver BiDi，DPR 2）：node tools/ff_bench.mjs "<query>" ["<每帧前执行的 js>"] [秒数]
// 例：node tools/ff_bench.mjs "t=21" "P3.debug.st.auto=[1,1]" 5
import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [q = '', perFrame = '', secsArg = '5'] = process.argv.slice(2);
const SECS = +secsArg;
const PORT = 9300 + Math.floor(Math.random() * 500);
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'ffprof-'));
fs.writeFileSync(path.join(prof, 'user.js'), [
  'user_pref("browser.shell.checkDefaultBrowser", false);',
  'user_pref("datareporting.policy.dataSubmissionEnabled", false);',
  'user_pref("toolkit.telemetry.reportingpolicy.firstRun", false);',
  'user_pref("layout.frame_rate", -1);',
  'user_pref("layout.css.devPixelsPerPx", "2.0");',
].join('\n'));
const ff = spawn('/Applications/Firefox.app/Contents/MacOS/firefox', ['--headless', '--no-remote', '--profile', prof, `--remote-debugging-port=${PORT}`, '--window-size=1440,900'], { stdio: ['ignore', 'ignore', 'pipe'] });
await new Promise((res, rej) => {
  const t = setTimeout(() => rej(new Error('firefox did not start')), 30000);
  ff.stderr.on('data', (d) => { if (String(d).includes('WebDriver BiDi listening')) { clearTimeout(t); res(); } });
});
const ws = new WebSocket(`ws://127.0.0.1:${PORT}/session`);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pend = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
const send = (method, params) => new Promise((res) => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const must = async (method, params) => { const r = await send(method, params); if (r.type === 'error') throw new Error(method + ': ' + r.error + ' ' + r.message); return r.result; };
await must('session.new', { capabilities: {} });
const tree = await must('browsingContext.getTree', {});
const ctx = tree.contexts[0].context;
await must('script.addPreloadScript', { functionDeclaration: `() => {
  const raf = window.requestAnimationFrame.bind(window);
  window.__ft = []; window.__cb = []; window.__rec = false; window.__pf = ${JSON.stringify(perFrame)};
  window.requestAnimationFrame = (cb) => raf((ts) => { if (window.__rec && window.__pf) { try { (0, eval)(window.__pf); } catch (e) {} } const t0 = performance.now(); cb(ts); const t1 = performance.now(); if (window.__rec) { window.__ft.push(t1); window.__cb.push(t1 - t0); } });
}` });
const evalJs = async (expr) => {
  const r = await must('script.evaluate', { expression: expr, target: { context: ctx }, awaitPromise: true });
  if (r.type === 'exception') throw new Error(JSON.stringify(r.exceptionDetails.text || r.exceptionDetails));
  return r.result.value;
};
await must('browsingContext.navigate', { context: ctx, url: `file://${root}/index.html?${q}`, wait: 'complete' });
for (let i = 0; i < 120; i++) { if (await evalJs('!!(window.P3 && P3.ready)')) break; await new Promise((r) => setTimeout(r, 500)); }
await new Promise((r) => setTimeout(r, 1500));
await evalJs('window.__rec = true');
await new Promise((r) => setTimeout(r, SECS * 1000));
const res = await evalJs(`(() => { const f = window.__ft, c = window.__cb.slice().sort((a,b)=>a-b); const n = f.length; const dt = (f[n-1]-f[0])/(n-1);
  const raw = window.__cb.slice(30);
  return JSON.stringify({ frames: n, fps: +(1000/dt).toFixed(1), cbAvg: +(c.reduce((a,b)=>a+b,0)/c.length).toFixed(2), cbP95: +c[Math.floor(c.length*0.95)].toFixed(2), cbMax: +c[c.length-1].toFixed(2), spikes33: raw.filter((x) => x > 33).length, dpr: devicePixelRatio, W: P3.debug.st.cam.Wv, H: P3.debug.st.cam.Hv, canvas: [P3.GL.gl.drawingBufferWidth, P3.GL.gl.drawingBufferHeight] }); })()`);
console.log(res);
await send('session.end', {}).catch(() => {});
ff.kill();
fs.rmSync(prof, { recursive: true, force: true });
process.exit(0);
