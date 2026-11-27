/**
 * Browser smoke test (Playwright + Chromium, headless, software WebGL).
 *
 *   npm run build && npm run smoke [-- --shots out/dir]
 *
 * Serves dist/, emulates a landscape phone with touch, walks through
 * splash → tutorial (skip) → menu → match (touch input) → results, and
 * fails on any page error / console error. Screenshots are written for
 * visual review. FPS numbers in headless software rendering are NOT
 * representative of real devices and are only printed as a sanity check.
 */
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { createRequire } from 'node:module';

// Playwright is provided by the environment (or a local install); resolve it via require so NODE_PATH works.
const { chromium } = createRequire(import.meta.url)('playwright');

const argv = process.argv.slice(2);
const shotsDir = argv.includes('--shots') ? argv[argv.indexOf('--shots') + 1] : 'reports/smoke';
const scale = argv.includes('--hd') ? 2 : 1;
const dist = resolve('dist');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.webmanifest': 'application/manifest+json', '.map': 'application/json' };

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://x');
  let p = join(dist, decodeURIComponent(url.pathname));
  if (url.pathname.endsWith('/')) p = join(p, 'index.html');
  try {
    const data = await readFile(p);
    res.writeHead(200, { 'content-type': types[extname(p)] ?? 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end('not found');
  }
});
await new Promise((r) => server.listen(4319, r));
await mkdir(shotsDir, { recursive: true });

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: scale, hasTouch: true, isMobile: true, locale: 'fr-FR' });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(`console: ${m.text()}`);
});

const shot = async (name) => {
  await page.screenshot({ path: `${shotsDir}/${name}.png` });
  console.log(`  shot ${name}`);
};
const cdp = await ctx.newCDPSession(page);
const touch = async (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((p, i) => ({ x: p[0], y: p[1], id: p[2] ?? i })) });

console.log('1. splash');
await page.goto('http://localhost:4319/?debug', { waitUntil: 'load' });
await page.waitForTimeout(1300);
await shot('01-splash');
await page.touchscreen.tap(420, 200);
await page.waitForTimeout(1800);

console.log('2. tutorial (first launch)');
await shot('02-tutorial');
const step = await page.evaluate(() => document.querySelector('.tutorial')?.getAttribute('data-step'));
if (step !== 'move') errors.push(`tutorial did not start on "move" (got ${step})`);
// Move with the left stick toward the beacon (east/north-east).
await touch('touchStart', [[150, 300, 1]]);
for (let i = 0; i < 12; i++) {
  await touch('touchMove', [[150 + i * 6, 300 - i * 2, 1]]);
  await page.waitForTimeout(60);
}
await page.waitForTimeout(900);
await touch('touchEnd', []);
await shot('03-tutorial-moving');
await page.locator('.tut-skip').tap();
await page.waitForTimeout(700);

console.log('3. menu');
await shot('04-menu');
const hasPlay = await page.locator('.play-btn').count();
if (!hasPlay) errors.push('menu has no PLAY button');

console.log('4. loadout + settings');
await page.locator('.nav-btn').first().tap();
await page.waitForTimeout(500);
await shot('05-loadout');
await page.locator('.back-btn').tap();
await page.waitForTimeout(300);
await page.locator('.nav-btn', { hasText: /Param|Settings/ }).tap();
await page.waitForTimeout(400);
await shot('06-settings');
await page.locator('.back-btn').tap();
await page.waitForTimeout(300);

console.log('5. match');
await page.locator('.play-btn').tap();
await page.waitForTimeout(1500);
await shot('07-countdown');
await page.waitForTimeout(2600);
// Move + aim/fire with both sticks simultaneously.
await touch('touchStart', [[140, 300, 1], [700, 280, 2]]);
const t0 = Date.now();
let i = 0;
while (Date.now() - t0 < 4000) {
  const a = i * 0.25;
  await touch('touchMove', [[140 + Math.cos(a) * 45, 300 + Math.sin(a) * 45, 1], [700 + Math.cos(a * 0.7) * 50, 280 + Math.sin(a * 0.7) * 50, 2]]);
  await page.waitForTimeout(50);
  i++;
  if (i === 30) await shot('08-combat');
}
await touch('touchEnd', []);
// Dash + overdrive buttons.
await page.locator('.tbtn-dash').tap();
await page.waitForTimeout(400);
await shot('09-after-dash');

const stats = await page.evaluate(() => {
  const od = window.__od;
  const s = od.session();
  const w = s.world;
  return {
    phase: w.phase,
    t: w.matchTime.toFixed(1),
    me: { x: s.me.x.toFixed(1), y: s.me.y.toFixed(1), shots: s.me.stats.shotsFired, hp: s.me.hp },
    render: od.stats(),
    fps: s.perf().fpsAvg.toFixed(1),
  };
});
console.log('  state', JSON.stringify(stats));
if (stats.me.shots === 0) errors.push('touch aim stick did not fire any shot');

console.log('6. fast-forward to mid-match, then end');
await page.evaluate(() => window.__od.fastForward(75));
await page.waitForTimeout(1200);
await shot('10-midmatch');
await page.evaluate(() => window.__od.fastForward(200));
await page.waitForTimeout(4500);
await shot('11-results');
const hasResults = await page.locator('.results').count();
if (!hasResults) errors.push('results screen did not appear');

console.log('7. pause menu in a new match');
await page.locator('.res-actions .play-btn').tap();
await page.waitForTimeout(4200);
await page.locator('.pause-btn').tap();
await page.waitForTimeout(400);
await shot('12-pause');

await browser.close();
server.close();
if (errors.length) {
  console.error(`\nFAILED with ${errors.length} problem(s):\n${errors.join('\n')}`);
  process.exit(1);
}
console.log('\nsmoke OK');
