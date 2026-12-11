// 게임 화면 캡처 (390×844, 2배). 먼저 `npm run dev`로 서버(5180)를 켠다.
//   node tools/shot/game.cjs <scenario> <seed> "<초,초,...>" [debug]
//   예) TEAMS=3 node tools/shot/game.cjs all 1 "95,112"
//   초를 비우면 단계별 시작 시각만 출력한다.
// 환경 변수: TEAMS(2~4, 기본 4), OUT(저장 폴더, 기본 shots), PORT(기본 5180)
const { chromium } = require('playwright');
const fs = require('fs');
const out = process.env.OUT || 'shots';
const port = process.env.PORT || 5180;
const teams = process.env.TEAMS || 4;
(async () => {
	fs.mkdirSync(out, { recursive: true });
	// 헤드리스에서 WebGL을 쓰려면 소프트웨어 렌더러가 필요하다
	const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] });
	const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
	const errors = [];
	page.on('console', (m) => {
		if (m.type() === 'error') errors.push('error: ' + m.text());
	});
	page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
	const scenario = process.argv[2] || 'spread';
	const seed = process.argv[3] || '1';
	const times = (process.argv[4] || '').split(',').filter(Boolean);
	const base = `http://localhost:${port}/?ui=0&scenario=${scenario}&teams=${teams}&seed=${seed}&paused=1`;
	if (!times.length) {
		await page.goto(`${base}&at=400`);
		await page.waitForTimeout(2500);
		const ev = await page.evaluate(() =>
			window.__sim().world.events.filter((e) => e.type === 'phase').map((e) => `${e.phase}@${e.t.toFixed(1)}`),
		);
		console.log(ev.join(' '));
	}
	for (const t of times) {
		await page.goto(`${base}&at=${t}${process.argv[5] ? '&debug=1' : ''}`);
		await page.waitForTimeout(2500);
		const file = `${out}/${teams}-${scenario}-${seed}-${t}.png`;
		await page.screenshot({ path: file });
		console.log(file);
	}
	if (errors.length) console.log(errors.slice(0, 15).join('\n'));
	await browser.close();
})();
