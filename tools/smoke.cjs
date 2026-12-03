// 한 판을 자동으로 돌려 본다.  node tools/smoke.cjs <주소> [그림 폴더] [폭] [높이]
// 첫 화면 → 시작 → 자동으로 25번 → 떨어뜨림 → 결과 → 다시 하기. 콘솔 오류가 있거나 흐름이 막히면 실패로 끝난다.
// GPU=1 이면 실제 그래픽 장치로 그려 초당 장수도 잰다
const path = require('node:path');
const { chromium } = require('./pw.cjs');

(async () => {
  const [base, dir, w = 390, h = 844] = process.argv.slice(2);
  const args = process.env.GPU ? ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
  const browser = await chromium.launch({ channel: 'chrome', args: [...args, '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: Number(w), height: Number(h) }, hasTouch: true, isMobile: true });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  const shot = name => dir && page.screenshot({ path: path.join(dir, `${name}.png`) });
  const sep = base.includes('?') ? '&' : '?';
  await page.goto(`${base}${sep}debug=1&auto=1&stop=25&seed=7`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.ready === true, null, { timeout: 90000 });
  await page.waitForTimeout(2500);
  await shot('1-home');
  await page.click('[data-act="next"]');
  await page.click('[data-act="prev"]');
  await page.click('[data-act="start"]');
  const picks = [3, 8, 14, 20];
  const said = [];
  for (const n of picks) {
    await page.waitForFunction(k => window.__game.game.count >= k, n, { timeout: 120000 });
    said.push(await page.textContent('[data-id="part"]'));
    await shot(`2-play-${n}`);
  }
  const fps = await page.evaluate(() => new Promise(done => { let n = 0; const t0 = performance.now(); const tick = () => { n++; performance.now() - t0 < 2000 ? requestAnimationFrame(tick) : done(Math.round(n / 2)); }; requestAnimationFrame(tick); }));
  await page.waitForFunction(() => window.__game.mode === 'over', null, { timeout: 120000 });
  await page.waitForSelector('#ui[data-screen="over"]', { timeout: 10000 });
  await page.waitForTimeout(600);
  await shot('3-over');
  const state = await page.evaluate(() => ({ count: window.__game.game.count, parts: window.__game.game.parts, score: document.querySelector('[data-id="score"]').textContent, best: JSON.parse(localStorage.getItem('uhd-lifting')).best }));
  await page.click('[data-act="again"]');
  await page.waitForFunction(() => window.__game.mode === 'play' && window.__game.game.count >= 2, null, { timeout: 60000 });
  await page.click('[data-act="home"]');
  await page.waitForSelector('#ui[data-screen="home"]', { timeout: 10000 });
  await browser.close();
  // 받은 부위는 결과 화면에서만 보여 준다. 경기 중 알림 자리에 부위 이름이 뜨면 안 된다
  const quiet = !said.some(t => /머리|어깨|가슴|무릎|발등|인사이드|아웃사이드|발끝/.test(t));
  const ok = errors.length === 0 && quiet && state.count >= 25 && String(state.count) === state.score && state.best === state.count;
  console.log(JSON.stringify({ ok, fps, ...state, said, errors }));
  process.exit(ok ? 0 : 1);
})().catch(e => { console.error('실패:', e.message); process.exit(1); });
