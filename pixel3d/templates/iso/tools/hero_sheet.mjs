// 主角参考图取帧：node tools/hero_sheet.mjs [输出目录]
// 在游戏里把主角摆成各个朝向、各个动作的某一帧，按主角居中裁成小图（之后由 hero_sheet.py 拼成设定图）
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const PW = process.env.PW_CORE ? path.resolve(process.env.PW_CORE) + '/' : process.cwd() + '/';
const require = createRequire(PW);
const { chromium } = require('playwright-core');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.resolve(process.argv[2] || path.join(root, 'shots', 'hero'));
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true,
  args: ['--allow-file-access-from-files', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.log('ERR', String(e)));
// 背景：沙滩上一块平地，正午，草关掉让轮廓干净
await page.goto(`file://${root}/index.html?shot=1&t=11&px=29.2&pz=40.4&zoom=3&off=grass,clouds`);
await page.waitForFunction(() => window.P3 && P3.ready, null, { timeout: 60000 });
await page.evaluate(() => { document.getElementById('ui').style.display = 'none'; P3.debug.step(120); });

// 把主角摆成某个状态并重画：face 是相对“正对镜头”的角度
async function pose(name, o) {
  await page.evaluate((o) => {
    const Pl = P3.Player, st = P3.debug.st;
    const front = Math.PI / 4;   // 相机 yaw 45°：朝 (+x,+z) 就是面向镜头
    Pl.facing = Pl.face = front + (o.face || 0);
    Pl.act = o.act ? { name: o.act, t: o.t || 0, dur: o.dur || 1, ready: !!o.ready, hit: true } : null;
    Pl.drawn = !!o.drawn;
    Pl.walk = o.walk ? 1 : 0; Pl.running = !!o.run; Pl.phase = o.phase || 0;
    Pl.cape = o.cape !== undefined ? o.cape : -0.08;
    st.charParts = Pl.parts(o.time || 0.2);
    const sp = Pl.sparkles || [];
    st.glows = sp.length ? new Float32Array(sp.flat()) : null;
    P3.debug.step(0);
  }, o);
  const f = path.join(out, name + '.png');
  await page.screenshot({ path: f, clip: { x: 600 - 150, y: 450 - 225, width: 300, height: 300 } });
  return f;
}
const DUR = { slash1: 0.34, slash2: 0.34, slash3: 0.5, roll: 0.5, spin: 0.55, itemget: 1.8, sheathe: 0.42 };
const shots = [];
// 转面图
for (const [n, f] of [['turn_front', 0], ['turn_34', -Math.PI / 4], ['turn_side', -Math.PI / 2], ['turn_back34', -3 * Math.PI / 4], ['turn_back', Math.PI]]) shots.push([n, { face: f }]);
shots.push(['turn_drawn', { face: -Math.PI / 5, drawn: true }]);
// 动作分解：每个动作取 4 帧（12 fps 的帧号）
const S8 = (Math.PI * 2) / 8;
for (let k = 0; k < 4; k++) shots.push([`walk_${k}`, { face: -Math.PI / 2, walk: true, phase: k * 2 * S8 + 0.01 }]);
for (let k = 0; k < 4; k++) shots.push([`run_${k}`, { face: -Math.PI / 2, walk: true, run: true, phase: k * 2 * S8 + 0.01, cape: -1.1 }]);
const act = (a, fr) => fr.forEach((f, k) => shots.push([`${a}_${k}`, { face: a === 'spin' ? -Math.PI / 4 + k * Math.PI / 2 : -Math.PI / 3, act: a, t: f / 12 + 0.001, dur: DUR[a], drawn: true, cape: a === 'roll' ? -0.7 : -0.25 }]));
act('slash1', [0, 3, 5, 7]);
act('slash2', [0, 3, 5, 7]);
act('slash3', [1, 3, 5, 7]);
act('roll', [1, 3, 4, 5]);
act('spin', [1, 2, 4, 6]);
shots.push(['charge_0', { face: -Math.PI / 3, act: 'charge', t: 0.3, dur: 1e9, drawn: true }]);
shots.push(['charge_1', { face: -Math.PI / 3, act: 'charge', t: 0.9, dur: 1e9, drawn: true, ready: true }]);
shots.push(['guard_0', { face: -Math.PI / 4, act: 'guard', t: 0.1, dur: 1e9, drawn: true }]);
shots.push(['guard_1', { face: 0, act: 'guard', t: 0.1, dur: 1e9, drawn: true }]);
act('itemget', [0, 2, 6, 14]);
act('sheathe', [0, 2, 3, 5]);
for (const [n, o] of shots) await pose(n, o);
fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify(shots.map((s) => s[0])));
console.log('wrote', shots.length, 'crops to', out);
await browser.close();
