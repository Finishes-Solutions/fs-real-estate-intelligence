// Per-tract numbers for the Filters panel's "match everything" mode, added to data/market.json by the nightly build:
//   aadt  the busiest counted road through the tract (TxDOT annual average daily traffic, current year)
//   fl    FEMA National Risk Index flood rating, the higher of inland (formerly "riverine") and coastal (1 very low …
//         5 very high; null: no rating / not applicable)
// Both change about once a year, so each is refreshed every 30 days (or when tracts change); a failure or an incomplete
// answer keeps the last good values, and market.risk records each source's status, version and dates.
//
// FEMA schema (checked against the live layer metadata, 2 Dec 2026): the NRI "December 2025" release (layer
// NRI_CensusTracts_Prod, id 0, data last edited 2025-12-16, 469 fields) replaced Riverine Flooding (RFLD_*) with Inland
// Flooding (IFLD_*). RFLD_RISKR no longer exists, so the old query was refused: "Cannot perform query. Invalid query
// parameters. 'outFields' parameter is invalid". TRACTFIPS, IFLD_RISKR, CFLD_RISKR and NRI_VER are strings; ratings are
// Very Low / Relatively Low / Relatively Moderate / Relatively High / Very High, plus No Rating and Not Applicable.
// The fields are now picked from the layer's own metadata on every refresh (pickNriFields), so a rename is reported as a
// schema problem instead of a silent "flood kept".
import { fetchRetry, log } from './util.mjs';
import { prepare, contains } from '../lib/geomatch.mjs';

const AADT = 'https://services.arcgis.com/KTcxiTD9dsQw4r7Z/arcgis/rest/services/TxDOT_AADT/FeatureServer/0';
const NRI = 'https://services.arcgis.com/XG15cJAlne2vxtgt/arcgis/rest/services/National_Risk_Index_Census_Tracts/FeatureServer/0';
export const RATING = { 'Very Low': 1, 'Relatively Low': 2, 'Relatively Moderate': 3, 'Relatively High': 4, 'Very High': 5 };
export const NO_RATING = new Set(['No Rating', 'Not Applicable', 'Insufficient Data', '', null, undefined]);
export const INLAND = ['IFLD_RISKR', 'RFLD_RISKR'], COASTAL = ['CFLD_RISKR'];
// the higher of the inland and coastal ratings; accepts either the current (IFLD) or the pre-2025 (RFLD) field names
export const floodScore = (a, fields = [...INLAND, ...COASTAL]) => Math.max(0, ...fields.map(f => RATING[a?.[f]] || 0)) || null;

// From the layer metadata (GET <layer>?f=json): the fields to ask for, or an Error saying what is wrong with the schema.
export function pickNriFields(meta) {
  if (!meta || meta.error) throw new Error('NRI layer metadata: ' + (meta?.error?.message || 'no answer'));
  if (meta.type && meta.type !== 'Feature Layer') throw new Error('NRI layer is a ' + meta.type + ', not a Feature Layer');
  const F = new Map((meta.fields || []).map(f => [f.name, f])), str = n => F.get(n)?.type === 'esriFieldTypeString';
  if (!str('TRACTFIPS')) throw new Error('NRI layer has no string TRACTFIPS field');
  const inland = INLAND.find(str), coastal = COASTAL.find(str);
  if (!inland && !coastal) throw new Error('NRI layer has no flood rating field (looked for ' + [...INLAND, ...COASTAL].join(', ') + ')');
  const formats = String(meta.supportedQueryFormats || 'JSON');
  if (!/\bJSON\b/i.test(formats)) throw new Error('NRI layer does not answer JSON queries');
  return { id: 'TRACTFIPS', inland: inland || null, coastal: coastal || null, version: str('NRI_VER') ? 'NRI_VER' : null,
    maxRecords: Math.max(1, +meta.maxRecordCount || 1000), edited: meta.editingInfo?.dataLastEditDate ? new Date(meta.editingInfo.dataLastEditDate).toISOString().slice(0, 10) : null };
}

// pure: the highest count on any segment that has a vertex inside each tract. segments: [{ aadt, paths: [[[x, y], …], …] }]
export function maxAadtByTract(tracts, segments) {
  const prep = tracts.map(t => prepare(t.geom)), out = Object.fromEntries(tracts.map(t => [t.g, 0]));
  // a coarse grid over the tracts' bounding boxes so each vertex is only tested against nearby tracts
  const G = .05, cells = new Map(), key = (x, y) => Math.floor(x / G) + ',' + Math.floor(y / G);
  prep.forEach((p, i) => { if (!p) return; const [x0, y0, x1, y1] = p.box; for (let x = Math.floor(x0 / G); x <= Math.floor(x1 / G); x++) for (let y = Math.floor(y0 / G); y <= Math.floor(y1 / G); y++) { const k = x + ',' + y; (cells.get(k) || cells.set(k, []).get(k)).push(i); } });
  for (const s of segments) {
    const hit = new Set();
    for (const path of s.paths || []) for (const pt of path) for (const i of cells.get(key(pt[0], pt[1])) || []) if (!hit.has(i) && contains(prep[i], pt)) hit.add(i);
    for (const i of hit) if (s.aadt > out[tracts[i].g]) out[tracts[i].g] = s.aadt;
  }
  return out;
}
async function arc(url, params, stats) {
  const r = await fetchRetry(url + '/query', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ f: 'json', ...params }), stats }, 3);
  const d = await r.json(); if (d.error) throw new Error([d.error.message || 'query failed', ...(d.error.details || [])].join(' ')); return d;
}
async function trafficSegments(bbox, stats) {
  const out = [];
  for (let off = 0; off < 400000; off += 2000) {
    const d = await arc(AADT, { where: 'AADT_CUR > 0', geometry: JSON.stringify({ xmin: bbox[0], ymin: bbox[1], xmax: bbox[2], ymax: bbox[3], spatialReference: { wkid: 4326 } }), geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects',
      outFields: 'AADT_CUR', returnGeometry: 'true', outSR: '4326', maxAllowableOffset: '0.0005', geometryPrecision: '4', resultOffset: String(off), resultRecordCount: '2000', orderByFields: 'OBJECTID' }, stats);
    for (const f of d.features || []) if (f.geometry?.paths) out.push({ aadt: +f.attributes.AADT_CUR || 0, paths: f.geometry.paths });
    if (!d.exceededTransferLimit && (d.features || []).length < 2000) break;
  }
  return out;
}
// Flood ratings for the tract ids. Checks the schema first, asks in chunks no larger than the layer allows, and checks the
// answer: every returned row must carry a requested id, and at least `minCoverage` of the ids must come back (the NRI and
// the tract outlines are both 2020 census tracts, so a big gap means a truncated or failed answer, not missing tracts).
export async function nriRatings(ids, { stats, minCoverage = 0.9 } = {}) {
  const meta = await (await fetchRetry(NRI + '?f=json', { stats, label: 'NRI metadata' }, 3)).json();
  const F = pickNriFields(meta), want = new Set(ids), out = {}, versions = new Set(), unknown = new Set();
  const outFields = [F.id, F.inland, F.coastal, F.version].filter(Boolean).join(','), ratingFields = [F.inland, F.coastal].filter(Boolean);
  const size = Math.min(100, F.maxRecords);
  for (let i = 0; i < ids.length; i += size) {
    const chunk = ids.slice(i, i + size);
    const d = await arc(NRI, { where: F.id + ' IN (' + chunk.map(g => "'" + String(g).replace(/'/g, "''") + "'").join(',') + ')', outFields, returnGeometry: 'false' }, stats);
    if (d.exceededTransferLimit) throw new Error('NRI answer truncated (exceededTransferLimit)');
    for (const f of d.features || []) {
      const a = f.attributes || {}, g = a[F.id]; if (!want.has(g)) throw new Error('NRI answered a tract that was not asked for: ' + g);
      for (const k of ratingFields) if (!(a[k] in RATING) && !NO_RATING.has(a[k])) unknown.add(a[k]);
      if (F.version && a[F.version]) versions.add(a[F.version]);
      out[g] = floodScore(a, ratingFields);
    }
  }
  const got = Object.keys(out).length, coverage = ids.length ? got / ids.length : 1;
  if (unknown.size) throw new Error('NRI ratings not recognised: ' + [...unknown].slice(0, 5).join(', '));
  if (coverage < minCoverage) throw new Error(`NRI answer incomplete: ${got} of ${ids.length} tracts`);
  return { ratings: out, coverage: Math.round(coverage * 1000) / 1000, version: [...versions].join(', ') || null, edited: F.edited, fields: ratingFields };
}
const DAY = 864e5, FRESH = 30 * DAY;
// report (optional): filled with { traffic: {...}, flood: {...} }, each { status: ok|stale|failed, built, error?, ... }
export async function addTractRisk(market, bbox, { now = Date.now(), force = !!process.env.REBUILD_RISK, report = {} } = {}) {
  if (!market?.tracts?.length) return market;
  const risk = market.risk || (market.risk = {}), when = new Date(now).toISOString();
  // a pre-Dec-2026 file only has riskBuilt (set when both succeeded): it counts for both parts
  for (const k of ['traffic', 'flood']) if (!risk[k] && market.riskBuilt) risk[k] = { status: 'ok', built: market.riskBuilt };
  const has = { traffic: market.tracts.every(t => 'aadt' in t), flood: market.tracts.every(t => 'fl' in t) };
  const due = k => force || !has[k] || risk[k]?.status !== 'ok' || !risk[k]?.built || now - Date.parse(risk[k].built) >= FRESH;
  // last-known-good: the values on the tracts stay; the status says they are old (stale) or that there never were any (failed)
  const fail = (k, e) => {
    const was = risk[k] || {}, good = was.status === 'ok' ? was.built : was.lastGood, lastGood = has[k] && good ? good : null;
    const { status: _s, built: _b, error: _e, ...keep } = was;
    risk[k] = { ...keep, status: lastGood ? 'stale' : 'failed', error: String(e.message || e).slice(0, 200), attempted: when, ...(lastGood ? { lastGood } : {}) };
    log('tract risk:', k, lastGood ? 'kept the values from ' + lastGood.slice(0, 10) : 'no earlier values to keep', '-', risk[k].error);
  };
  if (due('traffic')) {
    const stats = { requests: 0, retries: 0 };
    try {
      const segs = await trafficSegments(bbox, stats); if (!segs.length) throw new Error('TxDOT returned no road segments');
      const aadt = maxAadtByTract(market.tracts, segs); for (const t of market.tracts) t.aadt = aadt[t.g] || null;
      risk.traffic = { status: 'ok', built: when, segments: segs.length, source: 'TxDOT AADT (current year counts)', retries: stats.retries };
      log('tract risk:', segs.length, 'road segments');
    } catch (e) { fail('traffic', e); risk.traffic.retries = stats.retries; }
  }
  if (due('flood')) {
    const stats = { requests: 0, retries: 0 };
    try {
      const r = await nriRatings(market.tracts.map(t => t.g), { stats });
      for (const t of market.tracts) t.fl = r.ratings[t.g] ?? null;
      risk.flood = { status: 'ok', built: when, source: 'FEMA National Risk Index', version: r.version, dataEdited: r.edited, fields: r.fields, coverage: r.coverage, retries: stats.retries };
      log('tract risk: NRI', r.version || '', '|', Object.keys(r.ratings).length, 'tracts, coverage', r.coverage);
    } catch (e) { fail('flood', e); risk.flood.retries = stats.retries; }
  }
  if (risk.traffic?.status === 'ok' && risk.flood?.status === 'ok') market.riskBuilt = [risk.traffic.built, risk.flood.built].sort()[0];
  if (risk.traffic?.status === 'failed' && risk.flood?.status === 'failed' && due('traffic') && due('flood')) log('tract risk: TxDOT and FEMA both unavailable');
  Object.assign(report, { traffic: risk.traffic, flood: risk.flood });
  return market;
}
