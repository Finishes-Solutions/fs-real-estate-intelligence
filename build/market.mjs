// Market context: Census ACS 5-year tract demographics + simplified tract outlines (TIGERweb).
// Refreshed when the newest ACS year changes or the file is missing; failures leave the old file in place.
// Release check (Dec 2026): a vintage is promoted only when the Census API's own dataset metadata
// (api.census.gov/data/<year>/acs/acs5.json) lists the 5-year Detailed Tables for that year. A 404 there is the normal
// answer before the release (the 2021-2025 5-year is due in December 2026) and is reported as "not released yet", not as a
// failure. Only the 5-year dataset is ever used: the 1-year (acs1) covers only areas of 65,000+ people and has no tracts,
// so it is never substituted. A new vintage must also come back complete (every county, about as many tracts as before).
import { fetchRetry, log } from './util.mjs';
import { ACS_BRACKET_VARS } from '../lib/spending.mjs';

const VARS = { pop: 'B01003_001E', inc: 'B19013_001E', hu: 'B25001_001E', vac: 'B25002_003E', rent: 'B25064_001E', val: 'B25077_001E', age: 'B01002_001E', hh: 'B11001_001E' };
// households by income bracket (B19001, 16 brackets): feeds the modeled consumer spending (lib/spending.mjs)
const num = v => { const n = +v; return Number.isFinite(n) && n > -1e8 ? n : null; };

async function acs(year, fips, vars, stats) {
  const out = {};
  for (const f of fips) {
    // documented form: in=state:48%20county:473 (one "in" with space-separated levels)
    const u = `https://api.census.gov/data/${year}/acs/acs5?get=${vars.join(',')}&for=tract:*&in=state:${f.slice(0, 2)}%20county:${f.slice(2)}` + (process.env.CENSUS_KEY ? '&key=' + process.env.CENSUS_KEY : '');
    const txt = await (await fetchRetry(u, { stats, label: 'ACS ' + year }, 3)).text();
    let rows; try { rows = JSON.parse(txt); } catch (e) { throw new Error('non-JSON reply: ' + txt.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140)); }
    const h = rows[0];
    for (const r of rows.slice(1)) { const o = Object.fromEntries(h.map((k, i) => [k, r[i]])); out[o.state + o.county + o.tract] = o; }
  }
  return out;
}

async function tracts(fips) {
  const where = `STATE='${fips[0].slice(0, 2)}' AND COUNTY IN (${fips.map(f => "'" + f.slice(2) + "'").join(',')})`, feats = [];
  for (let off = 0; ; off += 500) {
    const q = new URLSearchParams({ where, outFields: 'GEOID', returnGeometry: 'true', outSR: '4326', geometryPrecision: '4', maxAllowableOffset: '0.0008', f: 'geojson', resultOffset: String(off), resultRecordCount: '500' });
    const d = await (await fetchRetry('https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Tracts_Blocks/MapServer/0/query?' + q, {}, 3)).json();
    feats.push(...(d.features || [])); if ((d.features || []).length < 500) break;
  }
  return feats;
}

export const ACS_META = y => `https://api.census.gov/data/${y}/acs/acs5.json`;
export const vintageLabel = y => `${y - 4}-${y} ACS 5-year`;
// The dataset metadata for one year: { released: true, title, modified } when the 5-year Detailed Tables are published,
// { released: false } on the expected 404. Anything else (network, 5xx, an odd answer) throws: unknown is not "not released".
export async function acsRelease(year, stats) {
  const r = await fetchRetry(ACS_META(year), { accept: [404], stats, label: 'ACS release check' }, { tries: 3, timeout: 30000 });
  if (r.status === 404) return { year, released: false };
  let d; try { d = await r.json(); } catch { throw new Error(`ACS ${year} metadata is not JSON`); }
  const ds = (d.dataset || []).find(x => JSON.stringify(x.c_dataset) === '["acs","acs5"]' && +x.c_vintage === year);
  return ds ? { year, released: true, title: ds.title || '', modified: String(ds.modified || '').slice(0, 10) } : { year, released: false, note: 'metadata has no 5-year Detailed Tables' };
}
// complete: every county answered and (when there was a previous file) at least 90% as many tracts
export function acsComplete(cur, fips, prevCount) {
  const counties = new Set(Object.keys(cur).map(g => g.slice(0, 5))), missing = fips.filter(f => !counties.has(f)), n = Object.keys(cur).length;
  if (missing.length) return `no tracts for ${missing.join(', ')}`;
  if (prevCount && n < prevCount * 0.9) return `${n} tracts vs ${prevCount} before`;
  return '';
}

// report (optional): filled with { status: ok|degraded|stale|failed, year, vintage, released, pending, checked, detail, retries }
export async function buildMarket(regions, prev, { now = new Date(), report = {}, rebuild = !!process.env.REBUILD_MARKET } = {}) {
  const fips = regions.counties.map(c => c.fips), yr = now.getUTCFullYear(), stats = { requests: 0, retries: 0 }, checked = now.toISOString().slice(0, 10);
  const prevOk = prev && prev.year && prev.tracts?.length && prev.tracts.some(t => Array.isArray(t.ib));
  const label = (m, extra) => ({ ...m, acs: { dataset: 'acs/acs5', year: m.year, vintage: vintageLabel(m.year), checked, ...(extra || {}) } });
  const done = (status, m, detail, extra = {}) => { Object.assign(report, { status, year: m?.year ?? null, vintage: m?.year ? vintageLabel(m.year) : null, checked, detail, retries: stats.retries, ...extra }); return m; };
  // newest published 5-year vintage, newest first; an unknown answer stops the search (never guess past it)
  const pending = []; let rel = null, checkErr = '';
  for (let y = yr - 1; y >= yr - 5 && !rel; y--) {
    if (prevOk && y <= prev.year && !rebuild) break; // nothing newer than what we have
    try { const r = await acsRelease(y, stats); if (r.released) rel = r; else { pending.push(y); log(`market: ACS ${vintageLabel(y)} not released yet${r.note ? ' (' + r.note + ')' : ''}`); } }
    catch (e) { checkErr = e.message.slice(0, 160); log('market: ACS release check for', y, 'failed:', checkErr); break; }
  }
  const pend = pending.length ? { pending: { year: pending[0], vintage: vintageLabel(pending[0]), status: 'not released' } } : {};
  if (!rel) {
    if (prevOk) {
      const m = label(prev, { ...(prev.acs?.title ? { title: prev.acs.title, modified: prev.acs.modified } : {}), ...pend });
      return checkErr ? done('stale', m, 'release check failed (' + checkErr + '); keeping ' + vintageLabel(prev.year), pend) : done('ok', m, vintageLabel(prev.year) + ' is the newest published' + (pend.pending ? '; ' + pend.pending.vintage + ' not released yet' : ''), pend);
    }
    throw new Error('no published ACS 5-year vintage found' + (checkErr ? ': ' + checkErr : ''));
  }
  const year = rel.year;
  // same ACS year: reuse, unless the file predates a field the app now needs (income brackets for spending)
  if (prevOk && prev.year === year && !rebuild) { log('market: ACS', year, 'unchanged, reusing'); return done('ok', label(prev, { title: rel.title, modified: rel.modified, ...pend }), vintageLabel(year) + ' unchanged', pend); }
  let cur;
  try {
    cur = await acs(year, fips, [...Object.values(VARS), ...ACS_BRACKET_VARS], stats);
    const gap = acsComplete(cur, fips, prevOk ? prev.tracts.length : 0); if (gap) throw new Error('incomplete ' + vintageLabel(year) + ': ' + gap);
  } catch (e) {
    if (prevOk) { log('market: not promoting', vintageLabel(year), '-', e.message.slice(0, 160), '- keeping', vintageLabel(prev.year)); return done('stale', label(prev, { ...(prev.acs || {}), year: prev.year, vintage: vintageLabel(prev.year), checked }), `${vintageLabel(year)} is published but could not be loaded completely (${e.message.slice(0, 120)}); keeping ${vintageLabel(prev.year)}`, { newer: year }); }
    throw e;
  }
  let base = null, baseYear = null;
  for (const y of [year - 5, year - 4, year - 3]) {
    try { const b = await acs(y, fips, [VARS.pop], stats); const match = Object.keys(cur).filter(g => b[g]).length; if (match / Object.keys(cur).length > 0.8) { base = b; baseYear = y; break; } } catch (e) {}
  }
  const geo = await tracts(fips);
  const out = geo.map(f => {
    const g = f.properties.GEOID, o = cur[g]; if (!o) return null;
    const v = Object.fromEntries(Object.entries(VARS).map(([k, code]) => [k, num(o[code])]));
    const bp = base && num(base[g]?.[VARS.pop]);
    const ib = ACS_BRACKET_VARS.map(code => num(o[code]) ?? 0);
    return { g, ...v, ib, vacr: v.hu ? Math.round(v.vac / v.hu * 1000) / 10 : null, gr: bp && v.pop != null ? Math.round((v.pop - bp) / bp * 1000) / 10 : null, geom: f.geometry };
  }).filter(Boolean);
  log('market: ACS', year, 'vs', baseYear, '|', out.length, 'tracts');
  return done('ok', label({ year, baseYear, tracts: out }, { title: rel.title, modified: rel.modified, ...pend }), 'promoted ' + vintageLabel(year), { promoted: true, ...pend });
}
