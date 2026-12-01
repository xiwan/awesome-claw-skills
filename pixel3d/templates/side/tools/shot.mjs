// 无头 Chrome 截图：node tools/shot.mjs <out.png> "<query>" [w h dpr] [--eval "js"] [--steps n]
// 例：node tools/shot.mjs shots/a.png "t=9.5" 1440 900 2 --steps 30
import { createRequire } from 'module';
import path from 'path';
import { fileURLToPath } from 'url';
// playwright-core 从项目目录解析（npm i -D playwright-core），也可用 PW_CORE 指向装了它的目录
const PW = process.env.PW_CORE ? path.resolve(process.env.PW_CORE) + '/' : process.cwd() + '/';
const require = createRequire(PW);
const { chromium } = require('playwright-core');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = { eval: [], steps: 20 };
const pos = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--eval') opt.eval.push(args[++i]);
  else if (args[i] === '--steps') opt.steps = +args[++i];
  else pos.push(args[i]);
}
const [out, q = '', w = '1440', h = '900', dpr = '2'] = pos;
const browser = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true,
  args: ['--allow-file-access-from-files', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: +dpr });
page.on('pageerror', (e) => console.log('ERR', String(e)));
page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) || m.text().startsWith('[')) console.log('console:', m.text().slice(0, 3000)); });
await page.goto(`file://${root}/index.html?shot=1&${q}`);
await page.waitForFunction(() => window.P3 && P3.ready, null, { timeout: 60000 });
for (const e of opt.eval) { const r = await page.evaluate(e); if (r !== undefined) console.log(typeof r === 'string' ? r : JSON.stringify(r)); }
const info = await page.evaluate((n) => { const t = performance.now(); const c = P3.debug.step(n); return { stepMs: +((performance.now() - t) / n).toFixed(2), boot: +P3.debug.bootMs.toFixed(0), W: c.Wv, H: c.Hv, scale: P3.debug.st.scale, stats: P3.Render.stats }; }, opt.steps);
console.log(JSON.stringify(info));
await page.screenshot({ path: out });
await browser.close();
