// Utilities on real Waller sites (lib/utilities.mjs, api/utilities.js), offline: the answers in
// test/fixtures/real/waller-utilities.json were captured from the live services on 2026-12-01.
//  - 41119 Old Houston Hwy (Waller CAD 10687): built, just outside the City of Waller's mapped water system, wells round it
//  - Waller CAD 152030 (43.6 acres, built): a registered domestic well inside the parcel
//  - a rural point north of Waller in G & W WSC: only TWDB's copy of the water CCN map has it (Harris County's is empty)
import assert from 'node:assert/strict';
import fs from 'node:fs';
const U = await import('../lib/utilities.mjs');
const X = JSON.parse(fs.readFileSync(new URL('./fixtures/real/waller-utilities.json', import.meta.url)));
const centre = g => { const r = g.coordinates[0]; return [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length]; };

// ---- names ----
assert.equal(U.parseCCN([{ attributes: { UTILITY: 'CITY OF WALLER', CCN_NO: '10859' } }])[0].utility, 'City of Waller');
assert.equal(U.parseCCN([{ attributes: { UTILITY: 'BROOKSHIRE MWD', CCN_NO: '10978' } }])[0].utility, 'Brookshire MWD');
assert.deepEqual(U.mergeCCN([{ ccn: '1', utility: 'A' }], [{ ccn: '1', utility: 'A' }, { ccn: '2', utility: 'B' }]).map(c => c.ccn), ['1', '2'], 'one row per CCN across copies');

// ---- electric: the county list, without the city system drawn from a Census urban area ----
const E = U.parseElectric(X.electric);
assert.ok(E.some(e => e.name === 'CenterPoint Energy' && e.type === 'investor-owned'), JSON.stringify(E));
assert.ok(E.some(e => e.name === 'San Bernard Electric Co-op' && e.type === 'co-op'));
assert.ok(!E.some(e => /hempstead/i.test(e.name)), 'Hempstead’s urban-area outline spills over Waller: left out');

// ---- 41119 Old Houston Hwy: water systems, wells, signs of service ----
const P = X.parcel, site = U.siteShape(X.center, P.geometry);
assert.equal(X.pwsOnSite.length, 0, 'the parcel is outside every mapped water system');
const sys = U.parsePWS(X.pwsNear, site);
assert.equal(sys[0].name, 'City of Waller'); assert.equal(sys[0].id, 'TX2370003'); assert.ok(sys[0].ft > 0 && sys[0].ft < 100, 'the city’s system is just past the parcel edge: ' + sys[0].ft);
const W = U.parseWells(X.wells, site);
assert.ok(W.length >= 10 && W.every(w => w.ft > 0), 'wells round it, none on it');
assert.ok(W[0].ft <= W[W.length - 1].ft && W[0].use, 'nearest first');
let d = { center: X.center, power: { error: 'timed out' }, water: { ccn: [], systems: sys, systemsSearchedFt: 10560, lines: [], mains: [] }, sewer: { ccn: [], mains: [] }, wells: { list: W }, electric: { utilities: E } };
d.notes = U.providerNotes(sys.filter(x => x.ft <= 2640).map(x => x.name));
assert.match(d.notes[0], /City of Waller supplies water, sewer and natural gas/);
d.onSite = U.onSiteSignals(d, P.properties.imprv_val);
assert.equal(d.onSite.verdict, 'likely', 'built: likely served'); assert.match(d.onSite.signals[0].text, /\$220,850 of improvements/);
let S = U.summaryLines(d);
assert.ok(S.some(t => /^Not inside a public water system; nearest: City of Waller, \d+ ft away$/.test(t)), S.join(' | '));
assert.ok(S.some(t => /^Nearest registered water well: \d+ ft/.test(t)));
assert.ok(S.some(t => /^Electric utilities in this area: .*CenterPoint Energy.*ask which serves the address/.test(t)));
assert.ok(S.some(t => /City Hall \(936-372-3880\)/.test(t)));
// with no building and the power lookup down, the verdict stays unknown rather than "no service"
assert.equal(U.onSiteSignals(d, 0).verdict, 'unknown', 'never "no service" while a source is down');

// ---- CAD 152030: a registered well inside the parcel ----
const Q = X.wellParcel.parcel, s2 = U.siteShape(centre(Q.geometry), Q.geometry), W2 = U.parseWells(X.wellParcel.wells, s2);
const on = W2.filter(w => w.ft === 0); assert.ok(on.length >= 1, 'a well on the parcel');
const d2 = { power: { nearest: {} }, water: { ccn: [], systems: [], lines: [], mains: [] }, sewer: { ccn: [], mains: [] }, wells: { list: W2 } };
const os2 = U.onSiteSignals(d2, 0);
assert.equal(os2.verdict, 'likely'); assert.ok(os2.signals.some(x => x.k === 'well' && /registered water well/.test(x.text)), JSON.stringify(os2));
d2.onSite = os2; assert.ok(U.summaryLines(d2).some(t => /^\d+ registered water wells? on the site/.test(t)));
// nothing anywhere: "none", and the summary says so
const bare = { power: { nearest: {}, lines: [] }, water: { ccn: [], systems: [], lines: [], mains: [] }, sewer: { ccn: [], mains: [] }, wells: { list: [] } };
bare.onSite = U.onSiteSignals(bare, 0); assert.equal(bare.onSite.verdict, 'none');
assert.ok(U.summaryLines(bare).some(t => /No public water system within 2\.00 mi: expect a well/.test(t)) && U.summaryLines(bare).some(t => /No sign of existing utility service/.test(t)));
// a distribution line crossing the site, and a transmission line that is only an easement
const tx = { ...bare, power: { nearest: { transmission: { ft: 0 } }, lines: [] } };
assert.equal(U.onSiteSignals(tx, 0).signals[0].k, 'power-tx'); assert.equal(U.onSiteSignals(tx, 0).verdict, 'nearby');
assert.equal(U.onSiteSignals({ ...bare, power: { nearest: { distribution: { ft: 40 } } } }, 0).verdict, 'likely');

// ---- the API: both water CCN copies asked and merged (Harris County's is empty here, TWDB's has G & W WSC) ----
const R = X.rural, fc = features => ({ ok: true, status: 200, json: async () => ({ features }) });
const seen = [];
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url), body = String(opts.body || ''); seen.push(u);
  if (u.includes('interpreter')) throw new Error('fetch failed'); // OpenStreetMap down: the rest still answers
  if (u.includes('PUC_CCN_Sewer_Water/MapServer/1/')) return fc(R.ccnHctx);
  if (u.includes('Public_Utility_Commission_CCN_Water/MapServer/0/')) return fc(R.ccnTwdb);
  if (u.includes('PUC_CCN_Sewer_Water/MapServer/2/') || u.includes('PUC_CCN_Sewer_Water/MapServer/0/')) return fc([]);
  if (u.includes('Public_Water_Service_Areas')) return fc(/esriGeometryPolygon/.test(body) ? [] : R.pws);
  if (u.includes('WellReports')) { assert.ok(!/DateOfWellCompletion/.test(body), 'that field fails the whole query'); return fc(X.wells); }
  if (u.includes('Electric_Service_Territories')) return fc(X.electric);
  return { ok: false, status: 404, json: async () => ({}) };
};
const A = await import('../api/utilities.js');
d = await A.utilitiesNear(R.point, null);
assert.equal(d.water.ccn[0]?.utility, 'G & W WSC', 'found in the statewide copy: ' + JSON.stringify(d.water));
assert.equal(d.water.systems[0].name, 'G & W WSC'); assert.equal(d.water.systems[0].ft, 0);
assert.ok(d.power.error && d.wells.list.length && d.electric.utilities.length, 'power down, the rest answers');
assert.ok(d.summary.some(t => /^Public water system: G & W WSC \(TX2370063\)$/.test(t)), d.summary.join(' | '));
assert.equal(d.onSite.verdict, 'nearby', 'inside a water system, nothing on the site itself');
// a parcel: the improvement value comes in the POST and shows as a sign
const res = () => { const r = { code: 200, headers: {}, status(c) { r.code = c; return r; }, json(o) { r.body = o; return r; }, setHeader(k, v) { r.headers[k] = v; } }; return r; };
const r = res(); await A.default({ method: 'POST', body: { geometry: P.geometry, improvement: 220850 }, query: {}, headers: { host: 'x', origin: 'https://x' }, socket: { remoteAddress: '5.6.7.8' } }, r);
assert.equal(r.code, 200, JSON.stringify(r.body)); assert.equal(r.body.onSite.verdict, 'likely'); assert.ok(r.body.summary.some(t => /Signs of service on the site: Buildings on the appraisal roll/.test(t)));
// the map layer: wells and water systems in the view
const rb = res(); await A.default({ method: 'GET', query: { box: '-95.95,30.05,-95.92,30.07', z: '15' }, headers: { host: 'x', origin: 'https://x' }, socket: { remoteAddress: '5.6.7.9' } }, rb);
const ks = new Set(rb.body.features.map(f => f.properties.k)); assert.ok(ks.has('well') && ks.has('pws'), [...ks].join());
console.log('utilities (Waller) ok');
