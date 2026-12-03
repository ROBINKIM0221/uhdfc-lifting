// 화면 한 장을 찍는다.  node tools/shot.cjs <주소> <그림 파일> [폭] [높이]
// 페이지가 window.ready 를 켤 때까지 기다린다. GPU=1 이면 실제 그래픽 장치로 그린다
const { chromium } = require('./pw.cjs');

(async () => {
  const [url, out, w = 1280, h = 720] = process.argv.slice(2);
  const args = process.env.GPU ? ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
  const browser = await chromium.launch({ channel: 'chrome', args });
  const page = await browser.newPage({ viewport: { width: Number(w), height: Number(h) } });
  page.on('pageerror', e => console.log('[오류]', e.message));
  page.on('console', m => { if (m.type() === 'error') console.log('[콘솔]', m.text().slice(0, 300)); });
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.ready === true, null, { timeout: 90000 });
  await page.screenshot({ path: out });
  const info = await page.evaluate(() => window.info ?? null);
  if (info) console.log(JSON.stringify(info));
  await browser.close();
})().catch(e => { console.error(e.message); process.exit(1); });
