// Use zones in a real browser (not part of npm test: it needs Chromium and the dev server). Opens the sample project's
// site plan, draws two use zones with Draw area › Use zone, sets the back one to apartments, builds layouts and checks
// the layout fills each zone with its use.
//   PORT=8799 node scripts/dev.mjs &   then   node test/zones-browser.mjs [port] [screenshot dir] [maplibre dist dir]
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { fakeSupabase } from './helpers/fakesupa.mjs';
import { sampleProject } from '../scripts/sample-project.mjs';

const PORT = +(process.argv[2] || 8799), SHOTS = process.argv[3] || '', ML = process.argv[4] || '', BASE = 'http://127.0.0.1:' + PORT;
const FS = fakeSupabase(); process.env.SUPABASE_URL = FS.host; process.env.SUPABASE_SECRET_KEY = 'sb_secret_test'; delete process.env.FIELD_ACCESS_CODE; FS.install();
const projects = (await import('../api/projects.js')).default;
const project = await sampleProject(); project.id = 'samplezones1'; project.plans[0].id = 'samplezonesa';
for (const k of ['elements', 'lastRun', 'variant']) delete project.plans[0][k]; project.plans[0].elements = [];
const pl = project.plans[0], pid = project.id;
FS.rows.set(pid, { id: pid, name: project.name, doc: { ...project, updated: '2026-11-03T10:00:00.000Z' }, deleted: false, updated_by: 'seed', updated_at: '2026-11-03T10:00:00.000Z' });
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: SHOTS ? 2 : 1 });
await ctx.addInitScript(() => { try { localStorage.setItem('fs-team-name', 'Tester'); localStorage.setItem('fs-intro-seen', '1'); } catch (e) {} });
await ctx.route(/\/api\/(siteplan|runs|chat|brief)(\?|$)/, route => route.fulfill({ status: 503, body: '{}' }));
await ctx.route(/\/api\/projects(\?|$)/, async route => {
  const rq = route.request(), u = new URL(rq.url()); let body = rq.postData(); try { body = body ? JSON.parse(body) : undefined; } catch (e) { /* as is */ }
  const res = { code: 200, headers: {}, out: null, status(c) { this.code = c; return this; }, json(o) { this.out = JSON.stringify(o); this.headers['content-type'] = 'application/json'; return this; }, send(b) { this.out = b; return this; }, setHeader(k, v) { this.headers[k] = v; }, end(b) { this.out = b ?? ''; return this; } };
  await projects({ method: rq.method(), query: Object.fromEntries(u.searchParams), body, headers: { ...rq.headers(), host: '127.0.0.1:' + PORT, 'x-forwarded-for': '9.9.9.9' } }, res);
  await route.fulfill({ status: res.code, headers: res.headers, body: res.out ?? '' });
});
await ctx.route(FS.host + '/**', async route => { const rq = route.request(); const r = await FS.handle(rq.url(), { method: rq.method(), body: rq.postDataBuffer(), headers: rq.headers() }); await route.fulfill({ status: r.status, body: Buffer.from(await r.arrayBuffer?.() ?? r.body ?? '') }); });
const BLANK = JSON.stringify({ version: 8, sources: {}, layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#e8eae6' } }] });
await ctx.route(/api\.maptiler\.com|tiles\.openfreemap\.org|server\.arcgisonline/, route => /style|\/styles\//.test(route.request().url()) ? route.fulfill({ status: 200, contentType: 'application/json', body: BLANK }) : route.fulfill({ status: 404, body: '' }));
if (ML) await ctx.route('https://cdn.jsdelivr.net/npm/maplibre-gl@*/dist/**', route => route.fulfill({ path: ML + '/' + route.request().url().split('/dist/')[1] }));
const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message)); const cons = []; page.on('console', m => { if (/error|warn/i.test(m.type())) cons.push(m.type() + ': ' + m.text().slice(0, 300)); }); page.on('worker', w => w.on('console', m => cons.push('worker ' + m.type() + ': ' + m.text().slice(0, 300)))); page.on('dialog', d => d.accept());
await page.goto(BASE + '/?debug#v=map&sp=' + pid + '.' + pl.id, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#spDone', { timeout: 60000 }).catch(async e => { await page.screenshot({ path: (SHOTS || '/tmp') + '/zones-fail.png' }); console.log('errors:', errs.join(' | ').slice(0, 1500)); throw e; });
const conf = page.getByRole('button', { name: /Confirm Site/ }); if (await conf.count()) await conf.first().click();
await page.waitForTimeout(1500);
const lay = page.locator('[data-stage="layout"]'); if (await lay.count()) { await lay.first().click(); await page.waitForTimeout(800); }
// the site in screen pixels: the plan's ring through the map
const ringPx = async () => page.evaluate(async () => { const c = window.fsDebug(), m = c.map, src = m.getSource('fs-sp'); const f = (await src?.getData())?.features?.find(x => x.properties.k === 'lot' && x.properties.site); return f ? f.geometry.coordinates[0].map(ll => { const p = m.project(ll); return [p.x, p.y]; }) : null; });
await page.evaluate(() => { const m = window.fsDebug().map; m.resize(); m.jumpTo({ zoom: m.getZoom() - 0.7 }); }); await page.waitForTimeout(800); // (the whole site clear of the tool bar and the legend)
let R = await ringPx(); assert.ok(R && R.length >= 4, 'site on the map');
const xs = R.map(p => p[0]), ys = R.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
console.log('site px', Math.round(x0), Math.round(y0), Math.round(x1), Math.round(y1));
const box = await page.locator('.maplibregl-canvas').boundingBox();
const draw = async (pts) => { await page.click('[data-tool="area"]'); await page.click('[data-dk="usezone"]'); for (const [x, y] of pts) { await page.mouse.click(box.x + x, box.y + y); await page.waitForTimeout(120); } await page.getByRole('button', { name: 'Finish', exact: true }).click(); await page.waitForTimeout(500); };
const ed = page.locator('[data-tool="edit"]'); console.log('edit tool:', await ed.getAttribute('aria-pressed'), await ed.getAttribute('aria-disabled'), await ed.getAttribute('title'));
// (no layout yet: Edit is off and greyed; Draw area turns it on itself)
if (SHOTS) await page.screenshot({ path: SHOTS + '/zones-edit.png' });
const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, pad = 10;
// the site cut in two across its long way: the corners of the outline (its first four), split at the middle of the two long sides
const by = f => R.reduce((b, p) => f(p) < f(b) ? p : b), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, inset = p => [p[0] + Math.sign(cx - p[0]) * 6, p[1] + Math.sign(cy - p[1]) * 6];
let C = [by(p => p[0] + p[1]), by(p => p[1] - p[0]), by(p => -p[0] - p[1]), by(p => p[0] - p[1])].map(inset); // (the outline's four corners: top left, top right, bottom right, bottom left) const L = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]); if (L(C[0], C[1]) + L(C[2], C[3]) > L(C[1], C[2]) + L(C[3], C[0])) C = [C[1], C[2], C[3], C[0]];
const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], m12 = mid(C[1], C[2]), m30 = mid(C[3], C[0]);
await draw([C[0], C[1], m12, m30]);
if (SHOTS) await page.screenshot({ path: SHOTS + '/zones-one.png' }); console.log('toasts:', await page.evaluate(() => [...document.querySelectorAll('.toast, [role=status]')].map(t => t.textContent).join(' | ').slice(0, 300)));
const z1 = await page.evaluate(() => document.querySelector('[data-zuse]')?.value); assert.equal(z1, 'retail', 'a new zone starts as retail, its use in the panel');
await draw([m30, m12, C[2], C[3]]);
if (SHOTS) await page.screenshot({ path: SHOTS + '/zones-two.png' }); console.log('toasts 2:', await page.evaluate(() => [...document.querySelectorAll('.toast, [role=status]')].map(t => t.textContent).join(' | ').slice(0, 300)));
await page.selectOption('[data-zuse]', 'multifamily'); await page.waitForTimeout(500);
if (SHOTS) await page.screenshot({ path: SHOTS + '/zones-drawn.png' });
const zones = await page.evaluate(async () => (await window.fsDebug().map.getSource('fs-sp').getData()).features.filter(f => f.properties.k === 'usezone').map(f => f.properties.zu));
console.log('zones on the map:', zones.join(', ')); assert.deepEqual(zones.sort(), ['multifamily', 'retail']);
// Build Layouts
await page.getByRole('button', { name: 'Build', exact: true }).first().click(); await page.waitForSelector('[data-quick="retail"]', { timeout: 30000 });
await page.click('[data-quick="retail"]'); await page.waitForSelector('[data-quick="retail"][aria-pressed="true"]', { timeout: 120000 }).catch(async e => { await page.screenshot({ path: (SHOTS || '/tmp') + '/zones-stuck.png' }); console.log('console:', cons.slice(-15).join('\n')); console.log('errors:', errs.join(' | ')); throw e; });
await page.waitForFunction(() => !document.querySelector('#spRunPill:not([hidden])') && document.querySelectorAll('#spVariants [data-var], #spVariants [data-usevar]').length > 0, null, { timeout: 300000 });
await page.waitForTimeout(1500);
const useBtn = page.locator('#spVariants [data-usevar]').first(); if (await useBtn.count()) { await useBtn.click(); await page.waitForTimeout(1500); }
const got = await page.evaluate(async () => { const fs = (await window.fsDebug().map.getSource('fs-sp').getData()).features; return { uses: [...new Set(fs.filter(f => f.properties.k === 'building').map(f => f.properties.use))], zones: fs.filter(f => f.properties.k === 'usezone').length }; });
console.log('after build:', JSON.stringify(got));
if (SHOTS) await page.screenshot({ path: SHOTS + '/zones-built.png' });
assert.equal(got.zones, 2, 'the zones stay on the plan'); assert.ok(got.uses.length >= 2, 'two uses laid out');
assert.deepEqual(errs, [], 'no page errors');
await browser.close(); console.log('use zones in the browser ok'); process.exit(0);
