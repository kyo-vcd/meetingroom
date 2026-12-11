// 캐릭터 줄 세우기 캡처: node tools/lineup/shot.cjs "w=1600&h=320[&face=1][&yaw=150]" out.png (먼저 vite --config tools/lineup/vite.config.mjs)
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] });
  const [query, out] = process.argv.slice(2);
  const w = /w=(\d+)/.exec(query)?.[1] ?? 1200, h = /h=(\d+)/.exec(query)?.[1] ?? 520;
  const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('http://localhost:5190/?' + query);
  await p.waitForFunction(() => window.__ready, null, { timeout: 60000 }).catch(() => errs.push('timeout'));
  await p.screenshot({ path: out });
  if (errs.length) console.log(errs.join('\n'));
  await b.close();
})();
