import puppeteer from 'puppeteer';

const base = 'http://127.0.0.1:4173';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ headless: 'new', userDataDir: '/tmp/fca-profile3', args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--font-render-hinting=none'] });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 1000, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

async function clickText(t) {
  const ok = await page.evaluate((text) => {
    const els = [...document.querySelectorAll('button,a')];
    const el = els.find((e) => e.textContent.replace(/\s+/g, ' ').trim().includes(text));
    if (el) { el.click(); return true; }
    return false;
  }, t);
  if (!ok) throw new Error('not found: ' + t);
}
async function waitText(t, timeout = 25000) {
  await page.waitForFunction((text) => document.body.innerText.includes(text), { timeout }, t);
}

const rows = [
  { file: 'v1.jpg', variety: 'とちおとめ', plant: 'P-014', fruit: '2', date: '2026-11-18', cultivation: '促成', comment: '収穫後2日、4℃冷蔵。色上がり良好。' },
  { file: 'v2.jpg', variety: 'とちおとめ', plant: 'P-014', fruit: '3', date: '2026-11-26', cultivation: '促成', comment: 'やや淡色。追熟中。' },
  { file: 'v3.jpg', variety: 'とちおとめ', plant: 'P-014', fruit: '4', date: '2026-12-05', cultivation: '促成', comment: '追熟後に撮影。濃赤。' },
  { file: 'v4.jpg', variety: '紅ほっぺ', plant: 'P-021', fruit: '1', date: '2026-12-04', cultivation: '半促成', comment: '品種比較用。' },
];

await page.goto(base, { waitUntil: 'networkidle0' });
let index = 0;
for (const r of rows) {
  index += 1;
  await page.goto(base + '/new', { waitUntil: 'networkidle0' });
  const inputs = await page.$$('input[type=file]');
  await inputs[0].uploadFile('/tmp/fca-variants/' + r.file);
  await waitText('解析用');
  await page.type('#variety', r.variety);
  await page.type('#plantId', r.plant);
  await page.type('#fruitNo', r.fruit);
  await page.evaluate((v) => {
    const el = document.getElementById('date');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, r.date);
  await page.select('#cultivation', r.cultivation);
  await page.type('#comment', r.comment);
  await sleep(350);
  await clickText('次へ（位置合わせ）');
  await waitText('領域検出へ進む');
  await clickText('領域検出へ進む');
  await waitText('この領域で解析する');
  await sleep(1300);
  if (index === 3) {
    await page.screenshot({ path: 'docs/screenshots/new-analysis.png' });
  }
  await clickText('この領域で解析する');
  await waitText('解析して保存');
  await sleep(350);
  await clickText('解析して保存');
  await page.waitForFunction(() => location.pathname.startsWith('/records/'), { timeout: 40000 });
  await waitText('果肉色スコア');
  await sleep(600);
  console.log('saved', r.variety, r.date);
}

await page.setViewport({ width: 1440, height: 1500, deviceScaleFactor: 1 });
await page.goto(base, { waitUntil: 'networkidle0' });
await sleep(900);
await page.screenshot({ path: 'docs/screenshots/home.png' });
await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
await page.screenshot({ path: 'public/screenshots/desktop-home.png' });
await page.setViewport({ width: 1440, height: 1100, deviceScaleFactor: 1 });
await page.goto(base + '/records', { waitUntil: 'networkidle0' });
await sleep(600);
await page.screenshot({ path: 'docs/screenshots/records.png' });
const scores = await page.$$eval('tbody tr td:nth-child(4)', (tds) => tds.map((td) => td.textContent.replace(/\s+/g, ' ').trim()));
console.log('SCORES', JSON.stringify(scores));
await page.setViewport({ width: 1440, height: 1500, deviceScaleFactor: 1 });
await page.goto(base + '/analytics', { waitUntil: 'networkidle0' });
await sleep(1000);
await page.screenshot({ path: 'docs/screenshots/analytics.png' });
const hrefs = await page.evaluate(() => [...document.querySelectorAll('a[href^="/records/"]')].map((a) => a.getAttribute('href')));
await page.setViewport({ width: 1440, height: 1900, deviceScaleFactor: 1 });
await page.goto(base + '/records', { waitUntil: 'networkidle0' });
await sleep(500);
const firstRecord = await page.evaluate(() => document.querySelector('tbody tr td a[href^="/records/"]')?.getAttribute('href'));
await page.goto(base + (firstRecord || '/records'), { waitUntil: 'networkidle0' });
await waitText('果肉色スコア');
await sleep(900);
await page.screenshot({ path: 'docs/screenshots/result.png' });

const mobile = await browser.newPage();
await mobile.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
await mobile.goto(base, { waitUntil: 'networkidle0' });
await sleep(900);
await mobile.screenshot({ path: 'docs/screenshots/mobile-home.png' });
await mobile.screenshot({ path: 'public/screenshots/mobile-home.png' });
await mobile.goto(base + '/new?demo=1', { waitUntil: 'networkidle0' });
await mobile.waitForFunction(() => document.body.innerText.includes('解析用'), { timeout: 20000 });
await sleep(700);
await mobile.screenshot({ path: 'docs/screenshots/mobile-demo.png' });
await mobile.goto(base + (firstRecord || '/records'), { waitUntil: 'networkidle0' });
await sleep(800);
await mobile.screenshot({ path: 'docs/screenshots/mobile-result.png' });

const manifest = await page.evaluate(async () => {
  const m = await fetch('/manifest.json').then((r) => r.json());
  const checks = await Promise.all(m.icons.map(async (i) => {
    const res = await fetch(i.src);
    return `${i.src}:${res.status}`;
  }));
  const regs = await navigator.serviceWorker.getRegistrations();
  return { icons: checks, sw: regs.length };
});
console.log('MANIFEST', JSON.stringify(manifest));
console.log('ERRORS', JSON.stringify(errors.slice(0, 10)));
await browser.close();
