// Data freshness and completeness regressions (Dec 2026), all offline with synthetic fixtures:
//   geocoding  per-attempt timeouts, provider failures vs genuine misses, circuit breaker, kept points, precision labels
//   ACS        release metadata gates a new 5-year vintage; the pre-release 404 is "not released", never a failure; no acs1
//   FEMA NRI   fields picked from the layer schema (IFLD replaced RFLD); last-known-good kept on errors / partial answers
//   removals   the window move Dec 1 2024–Nov 29 2026 → Jan 1 2025–Dec 1 2026; unexpected losses and cache deletions guarded
//   quality    ok / degraded / stale / failed, vintages, retries, last success
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { geocodeRows, overpass, providerState, ProviderError, precisionOf, GEO_V, MISS_V, addrKey } from '../build/geocode.mjs';
import { acsRelease, buildMarket, acsComplete, vintageLabel } from '../build/market.mjs';
import { pickNriFields, addTractRisk, nriRatings } from '../build/tractrisk.mjs';
import { classifyRemovals, checkRemovals, pruneCache } from '../build/guard.mjs';
import { buildQuality, renderMarkdown, annotations, geocodeStatus, worst } from '../build/quality.mjs';

const realLog = console.log; let lines = [];
const quiet = () => { lines = []; console.log = (...a) => lines.push(a.join(' ')); };
const loud = () => { console.log = realLog; };
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });
const FAST = { tries: 2, timeout: 200, baseDelay: 1, maxDelay: 2, sleep: async () => {} };
const BBOX = [-97.6, 28.6, -94.2, 31.4];
const NRI_LAYER = JSON.parse(await fs.readFile(new URL('./fixtures/nri-tracts-layer-2025-12.json', import.meta.url), 'utf8'));

// ---------------------------------------------------------------- geocoding
// One configurable mock for every geocoding provider. `cfg` says how each one answers.
function geoMock(cfg) {
  const calls = [];
  globalThis.fetch = async (url, opts = {}) => {
    const u = new URL(String(url)); calls.push({ host: u.host, path: u.pathname, signal: opts.signal, aborted: !!opts.signal?.aborted });
    if (u.pathname.endsWith('/addressbatch')) {
      if (cfg.batch === 'down') return new Response('busy', { status: 503 });
      const csv = await opts.body.get('addressFile').text();
      return new Response(csv.split('\n').map(l => { const id = l.split(',')[0].replace(/"/g, ''); const m = (cfg.batchHits || {})[id]; return m ? `"${id}","x","Match","${m.exact ? 'Exact' : 'Non_Exact'}","x, TX, ${m.zip}","${m.c.join(',')}"` : `"${id}","x","No_Match"`; }).join('\n'));
    }
    if (u.pathname.endsWith('/onelineaddress')) return cfg.oneline === 400 ? new Response('bad', { status: 400 }) : json({ result: { addressMatches: [] } });
    if (u.host === 'nominatim.openstreetmap.org') return cfg.osm === 429 ? new Response('slow down', { status: 429 }) : json([]);
    if (u.host === 'api.maptiler.com') return cfg.maptiler === 503 ? new Response('x', { status: 503 }) : json({ features: cfg.street ? [cfg.street] : [] });
    if (u.host === 'overpass-api.de') {
      if (cfg.overpass === 406) return new Response('Not Acceptable', { status: 406 });
      if (cfg.overpass === 'remark') return json({ elements: [], remark: 'runtime error: Query timed out in "query" at line 1 after 25 seconds.' });
      return json({ elements: cfg.overpass || [] });
    }
    return json({ features: [] });
  };
  return calls;
}
const opts = extra => ({ key: 'k', bbox: BBOX, places: [['Rosenberg', -95.80, 29.56], ['Waller', -95.93, 30.06]], addressPoints: false, budget: { nominatim: 10 }, retry: FAST, sleep: async () => {}, ...extra });
quiet();
try {
  // 1. the shared expiring signal: each Overpass attempt now gets its own time limit, so the retry is a real one
  {
    const sigs = []; let n = 0;
    globalThis.fetch = async (url, o = {}) => {
      sigs.push({ s: o.signal, abortedAtStart: !!o.signal?.aborted }); n++;
      // (AbortSignal.timeout timers don't hold the process open: a plain timer does, until the abort)
      if (n === 1) return new Promise((_, rej) => { const hold = setTimeout(() => {}, 5000); o.signal.addEventListener('abort', () => { clearTimeout(hold); rej(o.signal.reason); }); });
      return json({ elements: [{ type: 'node', lat: 29.5, lon: -95.7 }] });
    };
    const ctx = { P: providerState(), cfg: () => ({ tries: 2, timeout: 40, baseDelay: 1, maxDelay: 1, sleep: async () => {} }), sleep: async () => {} };
    const els = await overpass(ctx, 'node(1);out;');
    assert.equal(els.length, 1, 'the second attempt answered');
    assert.equal(sigs.length, 2); assert.notEqual(sigs[0].s, sigs[1].s, 'a new signal per attempt');
    assert.equal(sigs[1].abortedAtStart, false, 'the retry did not start already aborted');
    assert.equal(ctx.P.overpass.retries, 1, 'the retry is counted');
  }
  // 2. an Overpass "runtime error" remark is a failure, not an empty answer
  {
    geoMock({ overpass: 'remark' });
    const ctx = { P: providerState(), cfg: () => FAST, sleep: async () => {} };
    await assert.rejects(overpass(ctx, 'x'), e => e instanceof ProviderError && e.provider === 'overpass' && /runtime error/.test(e.message));
  }
  // 3. junction and street-only rows with Overpass refusing (406): errored, never cached as 60-day misses
  {
    geoMock({ overpass: 406 });
    const cache = {}, stats = {};
    const rows = [{ ProjectNumber: 'J1', st: 'Intersection of Spacek Rd', street: 'Intersection of Spacek Rd. and Evergreen Falls Dr.', city: 'Rosenberg', zip: '77469' },
      { ProjectNumber: 'S1', st: 'Bevis Street', street: 'Bevis Street', city: 'Waller', zip: '77484' }];
    await geocodeRows(rows, cache, opts({ stats }));
    for (const r of rows) assert.equal(cache[addrKey(r)], undefined, r.ProjectNumber + ': a provider failure is not cached as a miss');
    assert.equal(stats.errored, 2); assert.equal(stats.missed, 0); assert.equal(stats.erroredBy.overpass, 2);
    assert.equal(geocodeStatus(stats).status, 'degraded');
  }
  // 4. Nominatim 429 and a MapTiler 503 are failures too (before: silently a miss)
  {
    geoMock({ osm: 429, maptiler: 503 });
    const cache = {}, stats = {}, r = { ProjectNumber: 'N1', st: '123 Nowhere Ln', street: '123 Nowhere Ln', city: 'Waller', zip: '77484' };
    await geocodeRows([r], cache, opts({ stats }));
    assert.equal(cache[addrKey(r)], undefined); assert.equal(stats.errored, 1);
    assert.ok(stats.erroredBy.osm && stats.erroredBy.maptiler);
    assert.ok(stats.providers.osm.retries >= 1, 'bounded retries recorded');
  }
  // 5. a genuine miss (every provider answered "no") is cached, with the miss version
  {
    geoMock({});
    const cache = {}, stats = {}, r = { ProjectNumber: 'M1', st: '123 Nowhere Ln', street: '123 Nowhere Ln', city: 'Waller', zip: '77484' };
    await geocodeRows([r], cache, opts({ stats }));
    assert.deepEqual({ c: cache[addrKey(r)].c, mv: cache[addrKey(r)].mv }, { c: null, mv: MISS_V }); assert.equal(stats.missed, 1); assert.equal(stats.errored, 0);
    assert.equal(geocodeStatus(stats).status, 'ok');
  }
  // 6. a Census one-line 400 (address it can't parse) is "no match for that spelling", not a failure
  {
    geoMock({ oneline: 400 });
    const cache = {}, stats = {}, r = { ProjectNumber: 'O1', st: '12 Odd Rd', street: '12 Odd Rd', city: 'Waller', zip: '77484' };
    await geocodeRows([r], cache, opts({ stats }));
    assert.equal(stats.erroredBy.oneline, undefined); assert.equal(cache[addrKey(r)].c, null);
  }
  // 7. valid cached coordinates are kept: an old-version entry that now misses keeps its point; one that errors is untouched
  {
    const r1 = { ProjectNumber: 'K1', st: '1 Kept Rd', street: '1 Kept Rd', city: 'Waller', zip: '77484' }, r2 = { ProjectNumber: 'K2', st: '2 Kept Rd', street: '2 Kept Rd', city: 'Waller', zip: '77484' };
    const old = c => ({ c, src: 'census', at: '2025-06-01', v: GEO_V - 1 });
    geoMock({});
    const cache = { [addrKey(r1)]: old([-95.9, 30.0]) }, stats = {};
    const out = await geocodeRows([r1], cache, opts({ stats }));
    assert.deepEqual(out.K1.c, [-95.9, 30.0]); assert.equal(out.K1.kept, true);
    assert.equal(cache[addrKey(r1)].v, GEO_V, 'revalidated'); assert.ok(cache[addrKey(r1)].kept && cache[addrKey(r1)].rc); assert.equal(stats.retained, 1);
    geoMock({ batch: 'down', osm: 429, maptiler: 503 });
    const cache2 = { [addrKey(r2)]: old([-95.8, 30.1]) };
    const out2 = await geocodeRows([r2], cache2, opts({ retry: { ...FAST, tries: 1 } }));
    assert.deepEqual(cache2[addrKey(r2)], old([-95.8, 30.1]), 'errored: the old entry stays exactly as it was (retried next run)');
    assert.deepEqual(out2.K2.c, [-95.8, 30.1], 'and its point is still published');
  }
  // 8. circuit breaker: a dead provider is switched off after BREAKER failures; later rows are errored without requests
  {
    const calls = geoMock({ overpass: 406 });
    const rows = Array.from({ length: 12 }, (_, i) => ({ ProjectNumber: 'B' + i, st: `Road${i} Street`, street: `Road${i} Street`, city: 'Waller', zip: '77484' }));
    const stats = {};
    await geocodeRows(rows, {}, opts({ stats, breaker: 3, budget: { nominatim: 100 } }));
    const op = calls.filter(c => c.host === 'overpass-api.de').length;
    assert.ok(op <= 4, `overpass asked ${op} times, not once per row`); // 3 to trip it (+1 in flight with 2 workers)
    assert.ok(stats.providersDown.includes('overpass')); assert.equal(stats.errored, 12); assert.equal(stats.missed, 0);
  }
  // 9. precision labels: exact / address / street / city, counted per filing
  {
    geoMock({ batchHits: { 0: { exact: true, zip: '77484', c: [-95.9, 30.05] }, 1: { exact: false, zip: '77484', c: [-95.91, 30.05] } },
      street: { place_type: ['address'], text: 'Waxwing Drive', place_name: 'Waxwing Drive, Waller, Texas 77484, United States', center: [-95.92, 30.06], context: [{ id: 'postal_code.1', text: '77484' }] } });
    const rows = [{ ProjectNumber: 'P0', st: '10 Exact St', street: '10 Exact St', city: 'Waller', zip: '77484' }, { ProjectNumber: 'P1', st: '11 Loose St', street: '11 Loose St', city: 'Waller', zip: '77484' },
      { ProjectNumber: 'P2', st: '0 Waxwing Dr', street: '0 Waxwing Dr', city: 'Waller', zip: '77484' }, { ProjectNumber: 'P3', st: 'nowhere', street: 'nowhere', city: 'Waller', zip: '77484' }];
    const stats = {}, out = await geocodeRows(rows, {}, opts({ stats }));
    assert.deepEqual(rows.map(r => out[r.ProjectNumber]?.precision), ['exact', 'address', 'street', 'city']);
    assert.deepEqual(stats.precision, { exact: 1, address: 1, street: 1, intersection: 0, city: 1, unmapped: 0 });
    assert.equal(precisionOf({ c: [0, 0], src: 'census', ex: false }), 'address'); assert.equal(precisionOf({ c: null }), null);
  }
} finally { loud(); }
console.log('geocode freshness ok');

// ---------------------------------------------------------------- ACS 5-year release gate
const FIPS = ['48201', '48473'], REGIONS = { counties: FIPS.map(f => ({ fips: f })) };
const prevMarket = { year: 2024, baseYear: 2020, tracts: [{ g: '48201000100', ib: [1], pop: 5 }, { g: '48473000100', ib: [1], pop: 6 }] };
const meta = (y, ds = ['acs', 'acs5']) => ({ dataset: [{ c_dataset: ['acs', 'acs5', 'profile'], c_vintage: y, title: 'profile' }, { c_dataset: ds, c_vintage: y, title: 'ACS 5-Year Detailed Tables', modified: `${y + 1}-12-10 10:00:00.0` }] });
function acsMock({ released = [], missing = [], metaFail = false }) {
  const urls = [];
  globalThis.fetch = async url => {
    const u = new URL(String(url)); urls.push(u.pathname);
    const m = u.pathname.match(/^\/data\/(\d{4})\/acs\/acs5\.json$/);
    if (m) { if (metaFail) return new Response('down', { status: 503 }); return released.includes(+m[1]) ? json(meta(+m[1])) : new Response('<html>404</html>', { status: 404 }); }
    const d = u.pathname.match(/^\/data\/(\d{4})\/acs\/acs5$/);
    if (d) {
      const county = u.searchParams.get('in').split('county:')[1], get = u.searchParams.get('get').split(',');
      if (missing.includes('48' + county)) return json([[...get, 'state', 'county', 'tract']]);
      return json([[...get, 'state', 'county', 'tract'], [...get.map(() => '100'), '48', county, '000100'], [...get.map(() => '120'), '48', county, '000200']]);
    }
    if (u.host === 'tigerweb.geo.census.gov') return json({ features: ['48201000100', '48201000200', '48473000100', '48473000200'].map(g => ({ properties: { GEOID: g }, geometry: { type: 'Point', coordinates: [0, 0] } })) });
    return new Response('?', { status: 404 });
  };
  return urls;
}
quiet();
try {
  // the pre-release 404 is an answer: no "answered 404" failure line, released: false
  acsMock({ released: [2024] });
  assert.deepEqual(await acsRelease(2025), { year: 2025, released: false });
  assert.ok(!lines.some(l => /404/.test(l)), 'the expected 404 is not logged as an HTTP failure');
  assert.equal((await acsRelease(2024)).released, true);
  // only the 5-year Detailed Tables count (a profile-only or a 1-year listing is not a release)
  globalThis.fetch = async () => json({ dataset: [{ c_dataset: ['acs', 'acs1'], c_vintage: 2025 }] });
  assert.equal((await acsRelease(2025)).released, false);

  // 2025 not released: keep 2024 with its vintage labelled, status ok, no data download and never acs1
  let urls = acsMock({ released: [2024] }), rep = {};
  let m = await buildMarket(REGIONS, prevMarket, { now: new Date('2026-12-02T08:00:00Z'), report: rep });
  assert.equal(m.year, 2024); assert.equal(m.acs.vintage, '2020-2024 ACS 5-year'); assert.equal(m.acs.dataset, 'acs/acs5');
  assert.deepEqual(m.acs.pending, { year: 2025, vintage: '2021-2025 ACS 5-year', status: 'not released' });
  assert.equal(rep.status, 'ok'); assert.match(rep.detail, /not released yet/);
  assert.deepEqual(urls, ['/data/2025/acs/acs5.json'], 'only the release check: no data queries, nothing from acs1');
  assert.equal(vintageLabel(2025), '2021-2025 ACS 5-year');

  // 2025 released and complete: promoted
  urls = acsMock({ released: [2024, 2025] }); rep = {};
  m = await buildMarket(REGIONS, prevMarket, { now: new Date('2026-12-20T08:00:00Z'), report: rep });
  assert.equal(m.year, 2025); assert.equal(m.tracts.length, 4); assert.equal(m.acs.vintage, '2021-2025 ACS 5-year'); assert.equal(m.acs.modified, '2026-12-10');
  assert.equal(rep.status, 'ok'); assert.ok(rep.promoted); assert.ok(!urls.some(p => /acs1/.test(p)));

  // 2025 released but a county came back empty: not promoted, 2024 kept, reported stale
  acsMock({ released: [2024, 2025], missing: ['48473'] }); rep = {};
  m = await buildMarket(REGIONS, prevMarket, { now: new Date('2026-12-20T08:00:00Z'), report: rep });
  assert.equal(m.year, 2024); assert.equal(rep.status, 'stale'); assert.match(rep.detail, /no tracts for 48473/);

  // release check itself failing: keep what we have, stale (unknown is not "not released")
  acsMock({ metaFail: true }); rep = {};
  m = await buildMarket(REGIONS, prevMarket, { now: new Date('2026-12-02T08:00:00Z'), report: rep });
  assert.equal(m.year, 2024); assert.equal(rep.status, 'stale');
  assert.equal(acsComplete({ '48201000100': {} }, FIPS, 0), 'no tracts for 48473');
} finally { loud(); }
console.log('ACS release gate ok');

// ---------------------------------------------------------------- FEMA NRI schema and last-known-good
{
  const F = pickNriFields(NRI_LAYER);
  assert.deepEqual([F.id, F.inland, F.coastal, F.version, F.maxRecords, F.edited], ['TRACTFIPS', 'IFLD_RISKR', 'CFLD_RISKR', 'NRI_VER', 2000, '2025-12-16']);
  assert.ok(!NRI_LAYER.fields.some(f => f.name === 'RFLD_RISKR'), 'fixture: the December 2025 layer has no RFLD_RISKR');
  const legacy = { ...NRI_LAYER, fields: NRI_LAYER.fields.map(f => f.name === 'IFLD_RISKR' ? { ...f, name: 'RFLD_RISKR' } : f) };
  assert.equal(pickNriFields(legacy).inland, 'RFLD_RISKR', 'an older layer still works');
  assert.throws(() => pickNriFields({ ...NRI_LAYER, fields: NRI_LAYER.fields.filter(f => !/FLD_RISKR/.test(f.name)) }), /no flood rating field/);
  assert.throws(() => pickNriFields({ ...NRI_LAYER, fields: NRI_LAYER.fields.map(f => f.name === 'TRACTFIPS' ? { ...f, type: 'esriFieldTypeInteger' } : f) }), /TRACTFIPS/);
  assert.throws(() => pickNriFields({ error: { code: 400, message: 'Invalid URL' } }), /Invalid URL/);
}
function nriMock(answer) {
  const bodies = [];
  globalThis.fetch = async (url, o = {}) => {
    const u = new URL(String(url));
    if (u.pathname.includes('TxDOT_AADT')) return json({ features: [] }); // no segments: traffic fails, flood is judged alone
    if (u.pathname.includes('National_Risk_Index') && !u.pathname.endsWith('/query')) return json(NRI_LAYER);
    const b = new URLSearchParams(o.body); bodies.push(Object.fromEntries(b)); return answer(b);
  };
  return bodies;
}
const tractsOf = () => [{ g: '48201000100', fl: 3, aadt: 9000 }, { g: '48201000200', fl: 2, aadt: 8000 }, { g: '48201000300', fl: null, aadt: null }];
quiet();
try {
  // the corrected query: outFields come from the schema; ratings mapped; source dates recorded
  let bodies = nriMock(() => json({ features: [{ attributes: { TRACTFIPS: '48201000100', IFLD_RISKR: 'Very High', CFLD_RISKR: 'Not Applicable', NRI_VER: 'December 2025' } },
    { attributes: { TRACTFIPS: '48201000200', IFLD_RISKR: 'Relatively Low', CFLD_RISKR: 'Relatively High', NRI_VER: 'December 2025' } }, { attributes: { TRACTFIPS: '48201000300', IFLD_RISKR: 'No Rating', CFLD_RISKR: 'No Rating', NRI_VER: 'December 2025' } }] }));
  let mk = { tracts: tractsOf() }, rep = {};
  await addTractRisk(mk, BBOX, { now: Date.parse('2026-12-02'), report: rep });
  assert.equal(bodies[0].outFields, 'TRACTFIPS,IFLD_RISKR,CFLD_RISKR,NRI_VER'); assert.match(bodies[0].where, /^TRACTFIPS IN \('48201000100',/);
  assert.deepEqual(mk.tracts.map(t => t.fl), [5, 4, null]);
  assert.equal(rep.flood.status, 'ok'); assert.equal(rep.flood.version, 'December 2025'); assert.equal(rep.flood.dataEdited, '2025-12-16'); assert.equal(rep.flood.coverage, 1);
  assert.equal(rep.traffic.status, 'failed', 'TxDOT returned nothing and there were no earlier values on record');

  // the production failure (Dec 2 2026): FEMA refuses the query -> the last good ratings stay, status stale with the error and date
  nriMock(() => json({ error: { code: 400, message: 'Cannot perform query. Invalid query parameters.', details: ["'outFields' parameter is invalid"] } }));
  mk = { tracts: tractsOf(), risk: { flood: { status: 'ok', built: '2026-10-01T07:00:00.000Z', version: 'March 2023' } } }; rep = {};
  await addTractRisk(mk, BBOX, { now: Date.parse('2026-12-02'), report: rep });
  assert.deepEqual(mk.tracts.map(t => t.fl), [3, 2, null], 'last-known-good flood ratings kept');
  assert.equal(rep.flood.status, 'stale'); assert.equal(rep.flood.lastGood, '2026-10-01T07:00:00.000Z'); assert.equal(rep.flood.version, 'March 2023');
  assert.match(rep.flood.error, /outFields' parameter is invalid/);

  // an incomplete answer (1 of 3 tracts) is not published either
  nriMock(() => json({ features: [{ attributes: { TRACTFIPS: '48201000100', IFLD_RISKR: 'Very Low', CFLD_RISKR: 'Very Low' } }] }));
  mk = { tracts: tractsOf(), risk: { flood: { status: 'ok', built: '2026-10-01T07:00:00.000Z' } } }; rep = {};
  await addTractRisk(mk, BBOX, { now: Date.parse('2026-12-02'), report: rep });
  assert.deepEqual(mk.tracts.map(t => t.fl), [3, 2, null]); assert.equal(rep.flood.status, 'stale'); assert.match(rep.flood.error, /incomplete: 1 of 3/);

  // an unknown rating word (schema drift) is refused, not mapped to "no rating"
  nriMock(() => json({ features: tractsOf().map(t => ({ attributes: { TRACTFIPS: t.g, IFLD_RISKR: 'Extreme' } })) }));
  await assert.rejects(nriRatings(tractsOf().map(t => t.g)), /not recognised: Extreme/);

  // no earlier flood values at all (the state of data/market.json on Dec 2 2026): failed, not stale
  nriMock(() => json({ error: { code: 400, message: 'Cannot perform query. Invalid query parameters.' } }));
  mk = { tracts: tractsOf().map(({ fl, ...t }) => t) }; rep = {};
  await addTractRisk(mk, BBOX, { now: Date.parse('2026-12-02'), report: rep });
  assert.equal(rep.flood.status, 'failed'); assert.ok(mk.tracts.every(t => !('fl' in t)));
} finally { loud(); }
console.log('FEMA NRI schema ok');

// ---------------------------------------------------------------- removals and cache pruning (the PR #113 window move)
{
  const W = { start: '2025-01-01', end: '2026-12-01' };
  // 462 filings registered in December 2024 left with the window move, as in PR #113: all expected, nothing else
  const dec = Array.from({ length: 462 }, (_, i) => ({ id: 'TABS2025' + String(i).padStart(6, '0'), reg: '2024-12-' + String(1 + i % 31).padStart(2, '0'), county: 'Harris' }));
  const stay = Array.from({ length: 3000 }, (_, i) => ({ id: 'TABS2026' + String(i).padStart(6, '0'), reg: '2026-0' + (1 + i % 9) + '-15', county: 'Harris' }));
  const rows = stay.map(f => ({ ProjectNumber: f.id, ProjectCreatedOn: f.reg + 'T00:00:00' }));
  let r = classifyRemovals([...dec, ...stay], rows, new Set(stay.map(f => f.id)), W);
  assert.equal(r.agedOut.length, 462); assert.equal(r.vanished.length + r.lostLocation.length + r.unknownDate.length, 0);
  assert.equal(checkRemovals(r, dec.length + stay.length, {}).unexpected, 0);
  // inside-window losses: vanished from TDLR, or listed but no longer mapped; a missing date is unexpected too
  const gone = stay.slice(0, 100), lost = stay.slice(100, 105), goneIds = new Set(gone.map(g => g.id));
  r = classifyRemovals([...dec, ...stay, { id: 'X1', reg: '', county: 'Waller' }], rows.filter(x => !goneIds.has(x.ProjectNumber)), new Set(stay.slice(105).map(f => f.id)), W);
  assert.deepEqual([r.agedOut.length, r.vanished.length, r.lostLocation.length, r.unknownDate.length], [462, 100, 5, 1]);
  assert.deepEqual(lost.map(f => f.id), r.lostLocation.map(x => x.id));
  const N = dec.length + stay.length + 1; // limit: max(25, 2% of 3463) = 70
  assert.throws(() => checkRemovals(r, N, {}), e => e.message.includes('106 filings would disappear from inside the window (vanished 100, lost location 5, no date 1; limit 70)'));
  assert.equal(checkRemovals(r, N, { ALLOW_SHRINK: '1' }).unexpected, 106, 'ALLOW_SHRINK forces it');
  assert.doesNotThrow(() => checkRemovals({ ...r, vanished: r.vanished.slice(0, 10) }, N, {}), 'a few (16 ≤ 70) are reported, not fatal');

  // cache pruning: aged-out deleted, inside-window kept, undated deleted only when few, mass deletion held, stale AI keys dropped
  const regs = Object.fromEntries([...dec, ...stay].map(f => [f.id, f.reg]));
  const mk = () => Object.fromEntries([...dec, ...stay].map(f => [f.id, { street: 'x' }]));
  let c = mk(); const live = new Set(stay.slice(5).map(f => f.id)); // 5 in-window entries not in this run's list
  let p = pruneCache(c, live, { regOf: id => regs[id], start: W.start });
  assert.equal(p.deleted, 462); assert.equal(p.keptInWindow.length, 5); assert.ok(stay.slice(0, 5).every(f => c[f.id]), 'in-window entries never deleted');
  c = { ...mk(), U1: {}, U2: {} }; p = pruneCache(c, live, { regOf: id => regs[id] || null, start: W.start, unknownMax: 1 });
  assert.equal(p.unknownDate.length, 2); assert.ok(c.U1 && c.U2, 'too many undated entries: kept and reported');
  c = mk(); p = pruneCache(c, new Set(), { regOf: () => '2024-01-01', start: W.start });
  assert.match(p.held, /nothing deleted/); assert.equal(Object.keys(c).length, dec.length + stay.length, 'a mass deletion is held');
  c = { 'A:1': {}, 'A:2': {}, 'B:1': {} }; p = pruneCache(c, new Set(['A', 'B']), { regOf: () => '2026-01-01', start: W.start, liveKeys: new Set(['A:2', 'B:1']), maxRatio: 1 });
  assert.deepEqual(Object.keys(c).sort(), ['A:2', 'B:1']); assert.equal(p.superseded, 1);
}
console.log('removals and cache guards ok');

// ---------------------------------------------------------------- quality report
{
  assert.equal(worst(['ok', 'stale', 'degraded']), 'stale');
  const prev = { sources: { flood: { status: 'ok', lastSuccess: '2026-10-01T07:00:00.000Z' }, acs: { lastSuccess: '2026-11-30T07:00:00.000Z' } } };
  const g = { lookups: 1127, missed: 800, errored: 156, erroredBy: { overpass: 150, osm: 6 }, skipped: 0, retained: 3, retries: 40, providers: { overpass: { requests: 20, retries: 8, failures: 9, down: true, downReason: '8 failures in a row' } }, providersDown: ['overpass'],
    precision: { exact: 7000, address: 1800, street: 850, intersection: 0, city: 1171, unmapped: 81 } };
  const q = buildQuality({ built: '2026-12-02T07:52:00.000Z', period: { start: '2025-01-01', end: '2026-12-01' }, prev,
    sources: { tabs: { status: 'ok' }, geocode: { ...geocodeStatus(g), retries: 40 }, acs: { status: 'ok', vintage: '2020-2024 ACS 5-year' }, flood: { status: 'stale', error: 'Invalid query parameters', lastGood: '2026-10-01T07:00:00.000Z' }, area: { status: 'failed', error: 'x' } },
    geocode: g, removals: { agedOut: new Array(462), vanished: [], lostLocation: [], unknownDate: [], window: { from: '2024-12-01 → 2026-11-29', to: '2025-01-01 → 2026-12-01' } } });
  assert.equal(q.overall, 'failed'); assert.equal(q.sources.geocode.status, 'degraded'); assert.equal(q.sources.flood.lastSuccess, '2026-10-01T07:00:00.000Z');
  assert.equal(q.sources.area.lastSuccess, null); assert.equal(q.sources.acs.lastSuccess, '2026-12-02T07:52:00.000Z');
  assert.equal(q.locations.approximate, 2021); assert.equal(q.removals.agedOut, 462);
  const md = renderMarkdown(q);
  assert.match(md, /\| flood \| STALE \|/); assert.match(md, /462 left the window \(2024-12-01 → 2026-11-29 → 2025-01-01 → 2026-12-01\); 0 unexpected/);
  assert.match(md, /1171 at the town center/); assert.match(md, /overpass 20 req \/ 8 retries/);
  const ann = annotations(q); assert.equal(ann.length, 3); assert.ok(ann.every(a => a.startsWith('::warning title=Data quality: ')));
}
console.log('data quality report ok');
