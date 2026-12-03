// Data pipeline for the Real Estate Intelligence real estate intelligence map.
//   node build.mjs             full refresh (GitHub Actions): TABS -> geocode -> AI enrichment -> change feed -> market data -> area context, then assemble
//   node build.mjs --assemble  copy src/ + committed data/ into public/ (Vercel build; no network)
// Everything slow is cached under data/cache/ and committed, so weekly runs only fetch what changed.
import fs from 'node:fs/promises';
import path from 'node:path';
import { log, hash, readJSON, writeMap, writeRows, iso, fetchRetry } from './build/util.mjs';
import { listCounty, details, tdlrDown } from './build/tabs.mjs';
import { geocodeRows, cleanStreet, parseCity } from './build/geocode.mjs';
import { buildGeo, buildUsCounties } from './build/geometry.mjs';
import { addTractRisk } from './build/tractrisk.mjs';
import { toFiling, countyCheck } from './build/compact.mjs';
import { checkShrink, classifyRemovals, checkRemovals, pruneCache } from './build/guard.mjs';
import { buildQuality, renderMarkdown, annotations, geocodeStatus } from './build/quality.mjs';
import { enrich, aiFields, aiKey } from './build/enrich.mjs';
import { diff, appendRun } from './build/changes.mjs';
import { buildMarket } from './build/market.mjs';
import { buildArea, mergeJobs } from './build/area.mjs';
import { buildCE } from './build/spending.mjs';
import { buildMarkets } from './build/markets.mjs';
import { mergeSpending } from './lib/spending.mjs';

const KEY = process.env.MAPTILER_KEY || 'vA28jXazwpYesC2b1Ccp';
const D = process.env.DATA_DIR || 'data/', C = D + 'cache/';

async function assemble() {
  await fs.rm('public', { recursive: true, force: true });
  let ready = true; try { await fs.access(D + 'filings.json'); } catch (e) { ready = false; }
  if (!ready) { // first deploy before the data workflow has committed anything: publish a holding page instead of failing
    log('assemble: data/filings.json missing; publishing a holding page until the "Refresh data" workflow commits data');
    await fs.mkdir('public', { recursive: true }); await fs.copyFile('src/logo.png', 'public/logo.png');
    await fs.writeFile('public/index.html', '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Real Estate Intelligence — loading data</title>' +
      '<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,sans-serif;background:#f8f9f9;color:#23282a}main{max-width:460px;padding:24px;text-align:center}img{height:40px}h1{font-size:22px;margin:18px 0 8px}p{color:#6b7174;line-height:1.5}' +
      '@media (prefers-color-scheme:dark){body{background:#16191a;color:#fff}img{filter:brightness(0) invert(1)}}</style></head><body><main><img src="logo.png" alt="Real Estate Intelligence">' +
      '<h1>Construction data is being prepared</h1><p>The first two-year data refresh is still running. This page updates automatically when it finishes (about 90 minutes after it starts).</p></main></body></html>');
    return;
  }
  await fs.mkdir('public/data', { recursive: true }); await fs.mkdir('public/lib', { recursive: true });
  for (const f of await fs.readdir('src')) await fs.copyFile('src/' + f, 'public/' + f);
  for (const f of ['geo.json', 'uscounties.json', 'filings.json', 'changes.json', 'market.json', 'area.json', 'markets.json']) { try { await fs.copyFile(D + f, 'public/data/' + f); } catch (e) { log('assemble: no', f); } }
  for (const f of ['taxonomy.mjs', 'filter.mjs', 'changes.mjs', 'agent-tools.mjs', 'assist-logic.mjs', 'nasa.mjs', 'height.mjs', 'sectors.mjs', 'nearby.mjs', 'reports.mjs', 'demographics.mjs', 'marketcalc.mjs', 'marketstats.mjs', 'spending.mjs', 'nibrs.mjs', 'rulebook.mjs', 'voice-state.mjs', 'aircraft-shapes.mjs', 'aircraft-meshes.mjs', 'flightpath.mjs', 'geomatch.mjs', 'screen.mjs', 'markets.mjs', 'correlate.mjs', 'footprint.mjs', 'cardclick.mjs', 'sitelabel.mjs', 'places.mjs', 'env.mjs', 'siteplan.mjs', 'project.mjs', 'sitecompose.mjs', 'sitelayout.mjs', 'sitefoodtruck.mjs', 'sitefuel.mjs', 'sitestem.mjs', 'sitecommunity.mjs', 'siteparking.mjs', 'sitepad.mjs', 'sitecorner.mjs', 'sitepods.mjs', 'streetnet.mjs', 'rulesheet.mjs', 'streetedit.mjs', 'streetnames.mjs', 'customtypes.mjs', 'btypes.mjs', 'btsite.mjs', 'btlanes.mjs', 'proforma.mjs', 'guardrails.mjs', 'sitesheet.mjs', 'utilities.mjs', 'buildings.mjs', 'siteedit.mjs', 'editread.mjs', 'planview.mjs', 'planstages.mjs', 'planruns.mjs', 'planask.mjs', 'planbrief.mjs', 'sitefiles.mjs', 'aimodels.mjs', 'aiprices.mjs', 'planpick.mjs', 'planmap.mjs', 'sitetools.mjs', 'stalls.mjs', 'layeruse.mjs', 'http.mjs', 'urlstate.mjs', 'maptiler.mjs', 'render.mjs', 'titleblock.mjs', 'planset.mjs', 'plandesign.mjs', 'massing.mjs', 'bimplan.mjs', 'bim.mjs', 'sheetkit.mjs', 'terrain.mjs', 'sitetract.mjs', 'sitecenter.mjs', 'sitegen.mjs', 'sitegencom.mjs', 'sitering.mjs', 'siteparcels.mjs', 'projectstore.mjs', 'enginectx.mjs', 'sha256.mjs', 'layoutbrief.mjs', 'layoutintent.mjs', 'layoutcheck.mjs', 'layoutcaps.mjs', 'bldgtemplates.mjs', 'reftemplates.mjs', 'layoutrun.mjs', 'turning.mjs', 'hydrology.mjs', 'quicklayouts.mjs', 'storagesite.mjs', 'siteev.mjs', 'sitezones.mjs']) await fs.copyFile('lib/' + f, 'public/lib/' + f);
  await fs.mkdir('public/lib/vendor', { recursive: true }); await fs.copyFile('lib/vendor/polyclip.mjs', 'public/lib/vendor/polyclip.mjs'); // the paving union (lib/siteplan.mjs)
  await fs.copyFile('node_modules/pdf-lib/dist/pdf-lib.esm.min.js', 'public/lib/vendor/pdf-lib.esm.min.js'); // plan sets: the pages put together in the browser (src/siteplan.js)
  await fs.mkdir('public/lib/reports', { recursive: true }); for (const f of await fs.readdir('lib/reports')) await fs.copyFile('lib/reports/' + f, 'public/lib/reports/' + f); // report builders shared with the MCP server
  // the feasibility workspace's engine (src/workspace.js), shared with api/feasibility.js; xlsx.mjs is server-only (exceljs)
  await fs.cp('lib/feasibility', 'public/lib/feasibility', { recursive: true, filter: f => !f.endsWith('xlsx.mjs') });
  const feas = (await fs.readdir('public/lib/feasibility', { recursive: true })).filter(f => f.endsWith('.mjs')).map(f => "'lib/feasibility/" + f.split(path.sep).join('/') + "'").concat(["'lib/reports/feasibility.mjs'"]);
  // the service worker: this build's id, and the feasibility modules in its offline list (found here, not typed there)
  await fs.writeFile('public/sw.js', (await fs.readFile('src/sw.js', 'utf8')).replace('__BUILD__', Date.now().toString(36)).replace("'__FEASIBILITY__'", feas.sort().join(', ')));
  await fs.mkdir('public/lib/sheets', { recursive: true }); for (const f of await fs.readdir('lib/sheets')) await fs.copyFile('lib/sheets/' + f, 'public/lib/sheets/' + f); // plan set sheet drawings (lib/planset.mjs)
  // public Supabase settings for the browser (read-only publishable key; row level security limits it to public tables)
  const E = process.env, sbUrl = E.SUPABASE_URL || E.NEXT_PUBLIC_SUPABASE_URL || 'https://ytsxkipkobvcgysylfzc.supabase.co';
  const sbKey = E.SUPABASE_PUBLISHABLE_KEY || E.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || E.SUPABASE_ANON_KEY || E.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
  await fs.writeFile('public/config.json', JSON.stringify(sbKey ? { supabase: { url: sbUrl.replace(/\/$/, ''), key: sbKey } } : {}));
  log('assemble: supabase config', sbKey ? 'on (' + sbUrl + ')' : 'off (no publishable key in env)');
  log('assembled public/');
}

async function refresh() {
  const regions = await readJSON(D + 'regions.json');
  await fs.mkdir(C, { recursive: true });
  const ONLY = (process.env.ONLY || '').split(',').filter(Boolean);
  const counties = regions.counties.filter(c => !ONLY.length || ONLY.includes(c.name));
  const now = new Date();
  const endD = process.env.PERIOD_END ? new Date(process.env.PERIOD_END) : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1));
  const startD = process.env.PERIOD_START ? new Date(process.env.PERIOD_START) : new Date(Date.UTC(endD.getUTCFullYear(), endD.getUTCMonth() - (regions.months - 1), 1));
  log('period', iso(startD), '→', iso(endD), '|', counties.map(c => c.name).join(', '));

  // geometry (rebuilt only when regions change)
  const GEO_V = 2; // bump to rebuild geo.json (2: TIGER/Line county outlines)
  const rHash = hash(JSON.stringify(regions) + GEO_V);
  let geo = await readJSON(D + 'geo.json');
  if (!geo || geo._regions !== rHash || process.env.REBUILD_GEO) { geo = { ...(await buildGeo(regions)), _regions: rHash }; await fs.writeFile(D + 'geo.json', JSON.stringify(geo)); }
  // US county lines: the boundaries don't change, so built once (or with REBUILD_GEO / REBUILD_USCO); a failure never stops the run
  if (!(await fs.stat(D + 'uscounties.json').catch(() => null)) || process.env.REBUILD_GEO || process.env.REBUILD_USCO) {
    try { await fs.writeFile(D + 'uscounties.json', JSON.stringify(await buildUsCounties(regions))); } catch (e) { log('us counties failed:', e.message); }
  }

  // 1-6. construction filings from TDLR TABS. The state's site goes down for hours at a time (503s, maintenance pages,
  // a collapsed list): then the filings are left exactly as they were (last good data, no change-feed entry) and the
  // rest of the refresh (markets, area context, spending, tract risk) still runs, instead of the whole night failing.
  const prevFile = await readJSON(D + 'filings.json', { filings: [] });
  let rows = [], fresh = [], filings = prevFile.filings, feed = null, items = [], tabsCache = {}, aiCache = {}, geoCache = {}, tdlrSkipped = '';
  // data-quality report (build/quality.mjs): every source's status, vintage and retries; written even when a source failed
  const sources = {}, gstats = {}; let removals = null, cacheRep = null;
  try {
    // 1. TABS list
    for (const c of counties) { const r = await listCounty(c.name, c.tabsId, startD, endD); log(c.name, r.length); rows = rows.concat(r); }
    const seen = new Set(); rows = rows.filter(r => !seen.has(r.ProjectNumber) && seen.add(r.ProjectNumber));
    const prevHere = prevFile.filings.filter(f => counties.some(c => c.name === f.county));
    // a collapsed list (in total or in any one county) is a failed source, not news: stop here and keep the last good data
    for (const p of checkShrink(prevFile.filings, rows, counties)) log('shrink forced past:', p);
    sources.tabs = { status: 'ok', vintage: 'registered ' + iso(startD) + ' → ' + iso(endD), detail: rows.length + ' filings listed' };

    // 2. detail pages (cached)
    tabsCache = await readJSON(C + 'tabs.json', {});
    await details(rows, tabsCache);
    rows.forEach(r => { const pc = parseCity(r.cityLine || ''); r.city = pc.city; r.zip = pc.zip; r.st = cleanStreet(r.street || ''); });

    // 3. geocoding (cached)
    geoCache = await readJSON(C + 'geocode.json', {});
    const outlines = Object.fromEntries(geo.counties.map(c => [c.name, { type: 'MultiPolygon', coordinates: c.outline }]));
    const loc = await geocodeRows(rows, geoCache, { key: KEY, bbox: regions.bbox, places: geo.places, check: countyCheck(outlines), budget: { nominatim: +(process.env.NOMINATIM_MAX || 2500) }, stats: gstats });
    sources.geocode = { ...geocodeStatus(gstats), retries: gstats.retries };

    // 4. AI enrichment (cached)
    aiCache = await readJSON(C + 'ai.json', {});
    try { await enrich(rows, aiCache); } catch (e) { log('enrich stopped:', e.message); }

    // 5. compact filings
    const cg = outlines;
    const inBox = c => c && c[0] > regions.bbox[0] && c[0] < regions.bbox[2] && c[1] > regions.bbox[1] && c[1] < regions.bbox[3];
    fresh = rows.filter(r => inBox(loc[r.ProjectNumber]?.c)).map(r => toFiling(r, loc[r.ProjectNumber], aiFields(r, aiCache), cg[r._county]));
    const other = prevFile.filings.filter(f => !counties.some(c => c.name === f.county));
    filings = fresh.concat(other).sort((a, b) => b.cost - a.cost);
    log('mapped', fresh.length, 'of', rows.length, '| approx', fresh.filter(f => f.approx).length, '| enriched', fresh.filter(f => f.use).length);
    // every filing leaving the list must have left the window; anything else (vanished from TDLR inside the window, or
    // lost its location) is reported, and too many of them stop the run with data/ untouched (build/guard.mjs)
    removals = classifyRemovals(prevHere, rows, new Set(fresh.map(f => f.id)), { start: iso(startD), end: iso(endD) });
    if (prevFile.period) removals.window = { from: prevFile.period.start + ' → ' + prevFile.period.end, to: iso(startD) + ' → ' + iso(endD) };
    const rc = checkRemovals(removals, prevHere.length);
    log('removed', removals.agedOut.length, 'filings that left the window' + (rc.unexpected ? ' | UNEXPECTED: ' + rc.message : ''));

    // 6. change feed
    items = diff(prevHere, fresh);
    feed = appendRun(await readJSON(D + 'changes.json'), { built: now.toISOString(), items });
    log('changes', items.length);
  } catch (e) {
    if (!tdlrDown(e)) throw e;
    tdlrSkipped = String(e.message || e).slice(0, 300);
    log('TDLR TABS is down; filings skipped this run, last good data kept:', tdlrSkipped);
    rows = []; fresh = []; filings = prevFile.filings; feed = null; items = [];
    sources.tabs = { status: 'stale', error: tdlrSkipped, lastGood: prevFile.built || null };
  }

  // 7. market context (best effort)
  let market = null; const mrep = {};
  try { market = await buildMarket(regions, await readJSON(D + 'market.json'), { report: mrep }); sources.acs = { status: mrep.status, vintage: mrep.vintage, detail: mrep.detail, retries: mrep.retries }; }
  catch (e) { log('market skipped:', e.message); market = await readJSON(D + 'market.json'); sources.acs = { status: market ? 'stale' : 'failed', vintage: market?.year ? `${market.year - 4}-${market.year} ACS 5-year` : '', error: e.message }; }

  // 8. area context: jobs (LODES), housing permits, new businesses, area news (best effort, see build/area.mjs)
  if (!ONLY.length || process.env.AREA) {
    try {
      const prev = await readJSON(D + 'area.json', {}), prevJobs = await readJSON(C + 'jobs.json');
      const area = await buildArea(regions, filings, { ...prev, jobs: prevJobs, places: geo.places });
      if (area.jobs) { await fs.writeFile(C + 'jobs.json', JSON.stringify(area.jobs)); market = mergeJobs(market, area.jobs); area.jobs = { year: area.jobs.year, baseYear: area.jobs.baseYear }; }
      await fs.writeFile(D + 'area.json', JSON.stringify(area));
      sources.area = { status: 'ok' };
    } catch (e) { log('area skipped:', e.message); sources.area = { status: 'stale', error: e.message }; }
  }
  // 8b. markets: stocks, ETFs, crypto, oil and gas, construction costs, rates, Houston metro statistics (best effort)
  if (!ONLY.length || process.env.MARKETS) {
    try { await fs.writeFile(D + 'markets.json', JSON.stringify(await buildMarkets(await readJSON(D + 'markets.json', {})))); sources.markets = { status: 'ok' }; } catch (e) { log('markets skipped:', e.message); sources.markets = { status: 'stale', error: e.message }; }
  }
  // 9. modeled consumer spending per tract: ACS income brackets × BLS Consumer Expenditure Survey (best effort)
  if (market?.tracts?.some(t => Array.isArray(t.ib))) {
    try { const ce = await buildCE(await readJSON(C + 'ce.json')); await fs.writeFile(C + 'ce.json', JSON.stringify(ce)); market = mergeSpending(market, ce); log('spending:', market.spendTracts, 'tracts, CE', ce.year); sources.spending = { status: 'ok', vintage: 'BLS CE ' + ce.year }; }
    catch (e) { log('spending skipped:', e.message); sources.spending = { status: 'stale', error: e.message }; }
  }
  // 10. per-tract busiest road and flood rating for the Filters panel's matching (best effort, monthly)
  if (market?.tracts?.length) {
    const rrep = {};
    try { market = await addTractRisk(market, regions.bbox, { report: rrep }); } catch (e) { log('tract risk skipped:', e.message); }
    const part = r => r ? { status: r.status, retries: r.retries, error: r.error, lastGood: r.lastGood } : { status: 'failed', error: 'not run' };
    sources.traffic = { ...part(rrep.traffic), vintage: rrep.traffic?.built ? 'TxDOT AADT, fetched ' + rrep.traffic.built.slice(0, 10) : '' };
    sources.flood = { ...part(rrep.flood), vintage: rrep.flood?.version ? `FEMA NRI ${rrep.flood.version} (data edited ${rrep.flood.dataEdited || '?'})` : '' };
  }
  if (market) await fs.writeFile(D + 'market.json', JSON.stringify(market));

  // write data + caches (caches pruned to filings still in the window); a run that skipped TDLR leaves all of them as they were
  if (!tdlrSkipped) {
    // pruned only when an entry provably left the window (build/guard.mjs pruneCache); its date comes from this run's
    // rows, the last published filings, or the date stored in the TABS cache entry
    const live = new Set(rows.map(r => r.ProjectNumber));
    const regs = new Map(prevFile.filings.map(f => [f.id, f.reg])); for (const r of rows) if (r.ProjectCreatedOn) regs.set(r.ProjectNumber, String(r.ProjectCreatedOn).slice(0, 10));
    const regOf = id => regs.get(id) || tabsCache[id]?.reg || null;
    if (!ONLY.length) {
      const opts = { regOf, start: iso(startD) }, summary = c => ({ deleted: c.deleted, agedOut: c.agedOut, ...(c.superseded ? { superseded: c.superseded } : {}), keptInWindow: c.keptInWindow.length, unknownDate: c.unknownDate.length, ...(c.held ? { held: c.held } : {}) });
      const ai = pruneCache(aiCache, live, { ...opts, liveKeys: new Set(rows.map(aiKey)) }), tabs = pruneCache(tabsCache, live, opts); // AI first: it reads dates from the TABS cache
      cacheRep = { tabs: summary(tabs), ai: summary(ai) };
      log('cache prune: tabs', JSON.stringify(cacheRep.tabs), '| ai', JSON.stringify(cacheRep.ai));
    }
    await writeMap(C + 'tabs.json', tabsCache); await writeMap(C + 'geocode.json', geoCache); await writeMap(C + 'ai.json', aiCache);
    await writeRows(D + 'filings.json', { period: { start: iso(startD), end: iso(endD) }, built: now.toISOString(), unmapped: rows.length - fresh.length }, 'filings', filings);
    await fs.writeFile(D + 'changes.json', JSON.stringify(feed));
  }

  // data-quality report: data/quality.json + data/quality.md, the job summary, and a warning for every source that isn't ok
  const prevQ = await readJSON(D + 'quality.json');
  const q = buildQuality({ built: now.toISOString(), period: { start: iso(startD), end: iso(endD) }, prev: prevQ, sources, geocode: sources.geocode ? gstats : null, removals, cache: cacheRep });
  const md = renderMarkdown(q);
  await fs.writeFile(D + 'quality.json', JSON.stringify(q, null, 1) + '\n'); await fs.writeFile(D + 'quality.md', md);
  console.log(md);
  if (process.env.GITHUB_STEP_SUMMARY) await fs.appendFile(process.env.GITHUB_STEP_SUMMARY, md).catch(() => {});
  if (process.env.GITHUB_ACTIONS) for (const a of annotations(q)) console.log(a);
  if (process.env.QUALITY_STRICT && q.overall !== 'ok') throw new Error('data quality is ' + q.overall + ' (QUALITY_STRICT is set)');

  // optional weekly digest to a Zapier catch hook
  if (process.env.ZAPIER_DIGEST_WEBHOOK && items.length) {
    const byId = Object.fromEntries(filings.map(f => [f.id, f])), nu = items.filter(x => x.k === 'new').map(x => byId[x.id]).filter(Boolean).sort((a, b) => b.cost - a.cost);
    try { await fetchRetry(process.env.ZAPIER_DIGEST_WEBHOOK, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
      built: now.toISOString(), newCount: nu.length, newValue: nu.reduce((s, f) => s + f.cost, 0), changed: items.length - nu.length,
      top: nu.slice(0, 15).map(f => ({ id: f.id, name: f.name, county: f.county, city: f.city, type: f.type, use: f.use || '', cost: f.cost, start: f.ts, link: 'https://www.tdlr.texas.gov/TABS/Projects/' + f.id })) }) }, 2); log('digest posted'); }
    catch (e) { log('digest failed:', e.message); }
  }
}

const assembleOnly = process.argv.includes('--assemble'), marketsOnly = process.argv.includes('--markets');
(assembleOnly ? assemble() : marketsOnly ? buildMarkets(await readJSON(D + 'markets.json', {})).then(m => fs.writeFile(D + 'markets.json', JSON.stringify(m))) : refresh().then(assemble)).catch(e => { console.error(e); process.exit(1); });
