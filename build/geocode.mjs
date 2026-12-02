// Address geocoding with a persistent cache. Most precise source first, every hit validated:
//   1. census   US Census batch geocoder; Exact matches are accepted as is
//   2. txaddr   Texas 911 address points (TxGIO) for everything Census couldn't match exactly: the actual site point
//               (Census Non_Exact matches in the same zip are kept only when no address point is found)
//   3. osm      Nominatim structured search; only house-level results in the same zip / city
//   4. maptiler strict address match
//   5. census one-line, with spelling variants of highway names ("Interstate 45" -> "I-45", "Highway 6" -> "State Highway 6")
//   6. street        no source knows the house number (new subdivisions, addresses filed as "0 Main St" or just a street
//                    name): a point on that street in the filing's ZIP from MapTiler, when the street name and ZIP both
//                    agree (flagged prec 'street'). Probe 2026-10-02: Census and the Texas address points had no house
//                    for most of the misses, while MapTiler found the right street in the right ZIP for nearly all.
//   7. intersection  "A and B" / "Intersection of A and B": the junction node of the two roads in OpenStreetMap (Overpass;
//                    it often times out from cloud runners, so it is only used for junctions and has a hard timeout)
//   8. city     jittered town-center fallback (flagged approximate, not cached)
// No match vs. provider failure: every provider function returns null for a genuine "no such address" answer and throws
// for a failure (timeout, network error, 429/5xx, a refused query, an Overpass "runtime error" remark). A row is cached as
// a miss (retried after RETRY_MISS_DAYS) only when every provider it reached answered; a row any provider failed on is
// left uncached and tried again on the next run. Each provider has its own per-attempt timeout and a bounded number of
// tries (GEO_RETRY), and a circuit breaker: after BREAKER_LIMIT failures in a row it is skipped for the rest of the run
// (the rows it would have seen count as errored, not missed).
// Address-point and Census hits are trusted (they match house number, street and zip). Weaker sources (osm, maptiler, city)
// are rejected when opts.check(row, [lon, lat]) says the point is implausible (e.g. far outside the filed county).
// Cache entries: { c: [lon, lat] | null, src, at, v, ex? }. ex: false marks a Census match that was not Exact (interpolated).
// Entries from older versions are re-geocoded, but a valid coordinate is never thrown away: when the new lookup misses or
// fails, the old point is kept (with rc: the day it was rechecked).
// Output precision (opts.stats and each result's `precision`): exact (address point / exact Census match), address (a
// house-number match from an interpolating geocoder), street, intersection, city (approximate: the town center).
import { fetchRetry, pool, log, sleep } from './util.mjs';

export const GEO_V = 3;
// per-provider fetch settings: tries and the time limit of EACH attempt (ms). Overridable per call (opts.retry) for tests.
export const GEO_RETRY = {
  census: { tries: 3, timeout: 120000 }, oneline: { tries: 2, timeout: 20000 }, txaddr: { tries: 2, timeout: 20000 },
  osm: { tries: 2, timeout: 20000 }, maptiler: { tries: 2, timeout: 15000 }, overpass: { tries: 2, timeout: 35000, maxDelay: 10000 },
};
export const BREAKER_LIMIT = 8;
// Overpass and Nominatim ask for an identifying, non-browser User-Agent (Overpass answers 406 to some generic ones)
const BOT_UA = { 'User-Agent': 'RealEstateIntelligence-filings-map/1.0 (nightly build)' };
export const APPROX = new Set(['street', 'intersection', 'city']);

// A provider failure (as opposed to "no match"). `provider` names the source for the report.
export class ProviderError extends Error {
  constructor(provider, message, cause) { super(provider + ': ' + message, cause ? { cause } : undefined); this.name = 'ProviderError'; this.provider = provider; }
}
// per-run provider state: request / retry / failure counters and the circuit breaker
export function providerState(names = Object.keys(GEO_RETRY), limit = BREAKER_LIMIT) {
  return Object.fromEntries(names.map(n => [n, { requests: 0, retries: 0, failures: 0, run: 0, down: false, downReason: '', lastError: '', limit }]));
}
async function guarded(P, name, fn) {
  const p = P[name]; if (p.down) { const e = new ProviderError(name, 'skipped (' + p.downReason + ')'); e.skipped = true; throw e; }
  try { const v = await fn(p); p.run = 0; return v; }
  catch (e) {
    p.failures++; p.run++; p.lastError = String(e?.message || e).slice(0, 160);
    if (e?.permanent || p.run >= p.limit) { if (!p.down) { p.down = true; p.downReason = e?.permanent ? 'refused: ' + p.lastError : `${p.run} failures in a row; last: ${p.lastError}`; log(`geocode: ${name} off for the rest of the run (${p.downReason})`); } }
    throw e instanceof ProviderError ? e : new ProviderError(name, p.lastError, e);
  }
}
// misses recorded before MISS_V are retried once (v4: smaller Census batches, one-line variants, intersections, streets)
export const MISS_V = 5; // v5: street-level placement from MapTiler

export function cleanStreet(s) {
  s = s.split(/;|,|\s#|\s(?:Suite|Ste\.?|STE|Bldg\.?|Building|BLDG|Unit|Level|Lvl|Room|Rm\.?|Floors?|Fl\.?)\b/i)[0];
  return s.replace(/\s*&\s*\d+/, '').replace(/(\d+)\s*1\/2/, '$1').replace(/^(\d+)-\d+/, '$1').trim();
}
export function parseCity(line) { const m = line.match(/^(.*?),?\s*(?:TX|Texas)\s*(\d{5})?/i); return m ? { city: m[1].trim(), zip: m[2] || '' } : { city: '', zip: '' }; }

// ---- street parsing ----
const DIRS = new Set(['N', 'S', 'E', 'W', 'NE', 'NW', 'SE', 'SW', 'NORTH', 'SOUTH', 'EAST', 'WEST']);
const TYPES = new Set(['RD', 'ROAD', 'ST', 'STREET', 'DR', 'DRIVE', 'AVE', 'AVENUE', 'BLVD', 'LN', 'LANE', 'PKWY', 'PARKWAY', 'HWY', 'HIGHWAY', 'FWY', 'FREEWAY', 'CT', 'CIR', 'WAY', 'TRL', 'PL', 'LOOP', 'EXPY', 'SQ', 'TER', 'PLZ', 'CV', 'XING', 'RUN', 'PASS', 'BND', 'FM', 'CR', 'SH', 'US', 'IH', 'I', 'SPUR', 'RM', 'TX', 'STATE']);
// "1234 W Little York Rd" -> { num: '1234', core: 'LITTLE YORK' }; numbered highways keep their number ("FM 529" -> "529")
export function splitStreet(st) {
  const m = String(st || '').toUpperCase().replace(/[.,']/g, ' ').match(/^(\d+)[A-Z]?\s+(.+)$/); if (!m) return null;
  const toks = m[2].split(/\s+/).filter(Boolean), core = toks.filter(t => !DIRS.has(t) && !TYPES.has(t));
  if (!core.length) return null;
  return { num: m[1], core: core.slice(0, 2).join(' ') };
}
// Texas 911 address points (TxGIO StratMap): site-level points by house number + street name, same zip or city.
// (The StratMap parcel layer only answers map-click "identify" requests, so it can't be searched by address.)
const ADDR_PTS = process.env.ADDRESS_POINTS_SERVICE || 'https://feature.geographic.texas.gov/arcgis/rest/services/Address_Points/stratmap_address_points_48_most_recent/MapServer/0';
const q = s => String(s).replace(/'/g, "''");
async function addressPoint(ctx, r) {
  const s = splitStreet(r.st); if (!s) return null;
  const words = s.core.split(' ').filter(w => w.length > 1 || /\d/.test(w)).slice(0, 2); if (!words.length) return null;
  const where = [`add_number = '${q(s.num)}'`, ...words.map(w => `UPPER(st_name) LIKE '%${q(w)}%'`)];
  const area = [r.zip && `post_code = '${q(r.zip)}'`, r.city && `UPPER(post_comm) = '${q(r.city.toUpperCase())}'`].filter(Boolean);
  if (!area.length) return null; where.push('(' + area.join(' OR ') + ')');
  const p = new URLSearchParams({ where: where.join(' AND '), outFields: 'add_number', returnGeometry: 'true', outSR: '4326', resultRecordCount: '8', f: 'json' });
  return guarded(ctx.P, 'txaddr', async st => {
    const d = await (await fetchRetry(ADDR_PTS + '/query?' + p, { stats: st }, ctx.cfg('txaddr'))).json();
    if (d.error) { const e = new Error('query refused: ' + (d.error.message || 'error ' + d.error.code)); e.permanent = /not supported|invalid/i.test(d.error.message || ''); throw e; }
    const cs = (d.features || []).map(x => x.geometry && [x.geometry.x, x.geometry.y]).filter(c => c && isFinite(c[0])); if (!cs.length) return null;
    // the same address can have several points (units, buildings): accept only when they sit together (~300 m)
    const c = [cs.reduce((a, b) => a + b[0], 0) / cs.length, cs.reduce((a, b) => a + b[1], 0) / cs.length];
    return cs.every(p2 => Math.hypot(p2[0] - c[0], p2[1] - c[1]) < 0.003) ? c : null;
  });
}

// ---- clean-up, variants, intersections, street-only ----
// highway spellings the Census street index knows them by
export function streetVariants(st) {
  const s = String(st || '').replace(/\s+/g, ' ').trim(), out = [s];
  const R = [[/\b(?:Interstate|IH|I)[\s-]*(\d+)\b/i, 'I-$1'], [/\b(?:Interstate|IH|I)[\s-]*(\d+)\b/i, 'Interstate Highway $1'],
    [/\b(?:State\s+)?(?:Highway|Hwy|SH)\s*(\d+)\b/i, 'State Highway $1'], [/\b(?:Highway|Hwy)\s*(\d+)\b/i, 'US Highway $1'], [/\bUS\s*(?:Hwy\s*)?(\d+)\b/i, 'US Highway $1'],
    [/\bFM\s*(\d+)(?:\s+(?:Road|Rd))?\b/i, 'FM $1'], [/\bFM\s*(\d+)(?:\s+(?:Road|Rd))?\b/i, 'Farm to Market Road $1'], [/\bRM\s*(\d+)\b/i, 'Ranch to Market Road $1'],
    [/\bLoop\s*(\d+)\b/i, 'State Loop $1'], [/\bSpur\s*(\d+)\b/i, 'State Spur $1'], [/\b(?:CR|County Road)\s*(\d+)\b/i, 'County Road $1'],
    [/\bFwy\b/i, 'Freeway'], [/\bPkwy\b/i, 'Parkway'], [/\bSam Houston (?:Tollway|Pkwy|Parkway)\b/i, 'Sam Houston Pkwy']];
  for (const [re, to] of R) if (re.test(s)) out.push(s.replace(re, to));
  return [...new Set(out)].slice(0, 6);
}
const STREETY = /\b(Street|St|Road|Rd|Drive|Dr|Lane|Ln|Boulevard|Blvd|Avenue|Ave|Way|Parkway|Pkwy|Court|Ct|Circle|Cir|Trail|Trl|Place|Pl|Highway|Hwy|Freeway|Fwy|Loop|Expressway|Expy|Crossing|Xing|Bend|Cove|Run|Pass|FM\s*\d+|SH\s*\d+|US\s*\d+|IH?[-\s]*\d+)\b\.?/i;
const tidy = t => t.replace(/[.]+$/, '').replace(/\s+/g, ' ').trim();
// "Intersection of Spacek Rd. and Evergreen Falls Dr." / "Kingsland Blvd and Pappas Dr." / "Shepherd and 9th St." -> [a, b]
export function parseCross(raw) {
  const t = String(raw || '').replace(/^\s*(?:at\s+)?(?:the\s+)?(?:intersection|corner)\s+of\s+/i, '').replace(/\s+/g, ' ').trim();
  if (/^\d+\s+[A-Za-z]/.test(t) || /,.*,/.test(t) || /\b(from|to|between|multiple|various|throughout)\b/i.test(t)) return null;
  const m = t.match(/^([A-Za-z0-9 .'-]{3,40}?)\s+(?:and|&|at|@|\/)\s+([A-Za-z0-9 .'-]{3,40})$/i); if (!m) return null;
  const a = tidy(m[1]), b = tidy(m[2]);
  return STREETY.test(a) || STREETY.test(b) ? [a, b] : null;
}
// a street with no (or a zero) house number: "Bevis Street", "0 Mason Road", "Rustic Timbers Dr."
export function parseStreetOnly(raw) {
  const t = tidy(String(raw || '').replace(/^\s*0+\s+/, '').split(/,|;/)[0]);
  return /^[A-Za-z][A-Za-z0-9 .'-]{2,40}$/.test(t) && STREETY.test(t) && !/\b(and|&|from|to)\b/i.test(t) ? t : null;
}
// OpenStreetMap name pattern for a street ("Evergreen Falls Dr." -> "Evergreen Falls"); null for bare numbered highways
function nameRe(st) {
  const toks = String(st).toUpperCase().replace(/[.,']/g, ' ').split(/\s+/).filter(Boolean), core = toks.filter(t => !DIRS.has(t) && !TYPES.has(t));
  if (!core.length || core.every(t => /^\d+$/.test(t))) return null;
  return core.slice(0, 3).map(w => w.replace(/[^A-Z0-9]/g, '')).filter(Boolean).join('.*');
}
const OVERPASS = process.env.OVERPASS_URL || 'https://overpass-api.de/api/interpreter';
// Each attempt gets its own time limit (fetchRetry's `timeout`). (Before Dec 2026 one AbortSignal.timeout(30000) was shared
// by every attempt: once the first attempt used up the 30 s the retry was aborted before it started.)
// Overpass reports a server-side timeout or memory limit as a 200 with a "runtime error" remark and no elements: that is
// a failure, not an empty answer.
export async function overpass(ctx, ql) {
  return guarded(ctx.P, 'overpass', async st => {
    await (ctx.sleep || sleep)(600);
    const r = await fetchRetry(OVERPASS, { method: 'POST', body: new URLSearchParams({ data: ql }), headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...BOT_UA }, stats: st, label: 'overpass' }, ctx.cfg('overpass'));
    const d = await r.json();
    if (d.remark && /runtime error|timed? ?out|out of memory|rate_limited|too busy/i.test(d.remark)) throw new Error('Overpass: ' + String(d.remark).slice(0, 120));
    return d.elements || [];
  });
}
const box = (c, d) => [c[1] - d, c[0] - d * 1.15, c[1] + d, c[0] + d * 1.15].map(v => v.toFixed(4)).join(',');
const nearest = (pts, c) => pts.sort((p, q2) => Math.hypot(p[0] - c[0], p[1] - c[1]) - Math.hypot(q2[0] - c[0], q2[1] - c[1]))[0] || null;
async function crossing(ctx, [a, b], center) {
  const ra = nameRe(a), rb = nameRe(b); if (!ra || !rb) return null;
  const els = await overpass(ctx, `[out:json][timeout:25];way["highway"]["name"~"${ra}",i](${box(center, .14)})->.a;way["highway"]["name"~"${rb}",i](${box(center, .14)})->.b;node(w.a)(w.b);out 20;`);
  return nearest(els.filter(e => e.lat != null).map(e => [e.lon, e.lat]), center);
}
async function streetPoint(ctx, st, center) {
  const r = nameRe(st); if (!r) return null;
  const els = await overpass(ctx, `[out:json][timeout:25];way["highway"]["name"~"^${r}",i](${box(center, .12)});out geom 60;`);
  const ways = els.filter(e => e.geometry?.length).map(e => e.geometry.map(g => [g.lon, g.lat]));
  if (!ways.length) return null;
  // the run of the street closest to town: middle vertex of the nearest way
  const w = ways.sort((x, y) => Math.min(...x.map(p => Math.hypot(p[0] - center[0], p[1] - center[1]))) - Math.min(...y.map(p => Math.hypot(p[0] - center[0], p[1] - center[1]))))[0];
  return w[Math.floor(w.length / 2)];
}
// a 400 is the Census answer to an address it cannot parse: no match for that spelling, not a service failure
async function censusOne(ctx, r) {
  return guarded(ctx.P, 'oneline', async st => {
    for (const v of streetVariants(r.st)) {
      const u = 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?' + new URLSearchParams({ address: v + ', ' + r.city + ', TX ' + (r.zip || ''), benchmark: 'Public_AR_Current', format: 'json' });
      const res = await fetchRetry(u, { stats: st, accept: [400] }, ctx.cfg('oneline')); if (res.status === 400) continue;
      const d = await res.json(), m = d.result?.addressMatches?.[0];
      if (!m) continue;
      const zip = m.addressComponents?.zip; if (r.zip && zip && zip !== r.zip) continue;
      return [m.coordinates.x, m.coordinates.y];
    }
    return null;
  });
}

// ---- 2. census ----
async function censusBatch(ctx, items, failed = new Set()) {
  const res = {};
  for (let k = 0; k < items.length; k += 250) {
    const csv = items.slice(k, k + 250).map(x => [x.id, x.street, x.city, 'TX', x.zip].map(v => '"' + String(v || '').replace(/"/g, '') + '"').join(',')).join('\n');
    const fd = new FormData(); fd.append('addressFile', new Blob([csv], { type: 'text/csv' }), 'a.csv'); fd.append('benchmark', 'Public_AR_Current');
    try {
      const t = await guarded(ctx.P, 'census', async st => (await fetchRetry('https://geocoding.geo.census.gov/geocoder/locations/addressbatch', { method: 'POST', body: fd, stats: st }, ctx.cfg('census'))).text());
      for (const line of t.split('\n')) {
        const c = line.match(/"([^"]*)"/g); if (!c || c.length < 6) continue; const v = c.map(x => x.slice(1, -1));
        if (v[2] !== 'Match' || !v[5]) continue;
        const [lon, lat] = v[5].split(',').map(Number), zip = (v[4].match(/(\d{5})\s*$/) || [])[1] || '';
        res[v[0]] = { c: [lon, lat], exact: v[3] === 'Exact', zip };
      }
    } catch (e) { log('census batch failed', e.message); items.slice(k, k + 250).forEach(x => failed.add(x.id)); }
  }
  return res;
}

// ---- 3. nominatim (max 1 request/second per usage policy) ----
// (before Dec 2026 a 429/5xx or a timeout here was silently a "miss" and cached for 60 days)
async function nominatim(ctx, r) {
  const p = new URLSearchParams({ format: 'jsonv2', addressdetails: '1', limit: '3', countrycodes: 'us', street: r.st, city: r.city, state: 'Texas' }); if (r.zip) p.set('postalcode', r.zip);
  return guarded(ctx.P, 'osm', async st => {
    await (ctx.sleep || sleep)(1100);
    const d = await (await fetchRetry('https://nominatim.openstreetmap.org/search?' + p, { headers: BOT_UA, stats: st, label: 'nominatim' }, ctx.cfg('osm'))).json();
    for (const x of Array.isArray(d) ? d : []) {
      const a = x.address || {}, sameZip = r.zip && a.postcode && a.postcode.slice(0, 5) === r.zip;
      const sameCity = [a.city, a.town, a.village, a.hamlet, a.suburb].some(v => v && v.toLowerCase() === r.city.toLowerCase());
      if (a.house_number && (sameZip || sameCity)) return [+x.lon, +x.lat];
    }
    return null;
  });
}
// strict: a house-level address match. Otherwise (town-center fallback) only a town or city: "Austin, Texas" must not land
// on Austin County (filers often write the county name as the city; e.g. City of Austin projects filed under Austin County)
const TOWNISH = /^(municipality|municipal_district|joint_municipality|place|locality)$/;
// Any failure throws (a refused key, a timeout, a 5xx): none of them is "no match", so the caller must not cache a miss.
export async function maptiler(key, bbox, q2, strict, fopts = {}, retry = GEO_RETRY.maptiler) {
  const u = 'https://api.maptiler.com/geocoding/' + encodeURIComponent(q2) + '.json?key=' + key + '&country=us&limit=' + (strict ? 1 : 5) + '&bbox=' + bbox.join(',');
  const d = await (await fetchRetry(u, fopts, retry)).json(), fs = d.features || [];
  if (strict) { const f = fs[0]; return f && f.address && (f.relevance || 0) >= 0.9 ? f.center : null; }
  const f = fs.find(x => [].concat(x.place_type || []).some(t => TOWNISH.test(t))); return f ? f.center : null;
}
// MapTiler refused the key (quota used up, suspended): fetchRetry throws "<url> 401/403", or "failed <url>" after 429s
export const keyRefused = e => /api\.maptiler\.com/.test(e?.message || '') && /( 40[13]$|^failed )/.test(e.message);

// the street part of an address, without the house number ("12907-A Fry Rd" -> "Fry Rd", "0 Mason Road" -> "Mason Road")
export const streetName = st => String(st || '').replace(/^\s*\d+[a-z]?(?:-\w+)?\s+/i, '').trim();
const TYPE_OF = { RD: 'ROAD', ROAD: 'ROAD', ST: 'STREET', STREET: 'STREET', DR: 'DRIVE', DRIVE: 'DRIVE', AVE: 'AVENUE', AV: 'AVENUE', AVENUE: 'AVENUE', BLVD: 'BOULEVARD', BOULEVARD: 'BOULEVARD',
  LN: 'LANE', LANE: 'LANE', PKWY: 'PARKWAY', PARKWAY: 'PARKWAY', CT: 'COURT', COURT: 'COURT', CIR: 'CIRCLE', CIRCLE: 'CIRCLE', WAY: 'WAY', TRL: 'TRAIL', TRAIL: 'TRAIL',
  PL: 'PLACE', PLACE: 'PLACE', LOOP: 'LOOP', TER: 'TERRACE', TERRACE: 'TERRACE', CV: 'COVE', COVE: 'COVE', XING: 'CROSSING', CROSSING: 'CROSSING', BND: 'BEND', BEND: 'BEND', PASS: 'PASS', RUN: 'RUN' };
const streetType = st => { const t = String(st || '').toUpperCase().replace(/[.,']/g, ' ').split(/\s+/).filter(Boolean).filter(w => !DIRS.has(w)); return TYPE_OF[t[t.length - 1]] || null; };
const coreTokens = st => String(st).toUpperCase().replace(/[.,']/g, ' ').split(/\s+/).filter(t => t && !DIRS.has(t) && !TYPES.has(t));
// a MapTiler result that is the filing's street (every core word of the name) in the filing's ZIP (or town when no ZIP)
export function streetMatch(f, r, name) {
  if (!f || !Array.isArray(f.center)) return false;
  const types = [].concat(f.place_type || []); if (!types.some(t => /address|street|road/.test(t))) return false;
  const core = coreTokens(name); if (!core.length) return false;
  const text = String(f.text || '').toUpperCase().replace(/[.,']/g, ' ').split(/\s+/);
  if (!core.every(w => text.includes(w) || (/^\d+$/.test(w) && text.some(t => t.replace(/\D/g, '') === w)))) return false;
  // "Jebbia Court" is not "Jebbia Ln": when both name a street type, it has to be the same one
  const ta = streetType(name), tb = streetType(f.text); if (ta && tb && ta !== tb) return false;
  const zip = (f.context || []).find(c => /^postal_code/.test(c.id || ''))?.text || (String(f.place_name || '').match(/\b(7\d{4})\b/) || [])[1];
  if (r.zip) return zip === r.zip;
  return String(f.place_name || '').toLowerCase().includes(String(r.city || '').toLowerCase());
}
export async function maptilerStreet(key, bbox, r, fopts = {}, retry = GEO_RETRY.maptiler) {
  const name = streetName(r.street && /^\s*0*\s*[a-z]/i.test(r.street) ? r.street.split(/,|;/)[0] : r.st); if (!name || !coreTokens(name).length) return null;
  const u = 'https://api.maptiler.com/geocoding/' + encodeURIComponent(name + ', ' + r.city + ', TX ' + (r.zip || '')) + '.json?key=' + key + '&country=us&limit=3&bbox=' + bbox.join(',');
  const d = await (await fetchRetry(u, fopts, retry)).json();
  const f = (d.features || []).find(x => streetMatch(x, r, name)); return f ? f.center : null;
}

export const RETRY_MISS_DAYS = 60;
export const addrKey = r => (r.st + '|' + r.city + '|' + r.zip).toLowerCase().replace(/\s+/g, ' ');
// how precise a cached point is: exact | address | street | intersection (null for a miss)
export function precisionOf(e) {
  if (!e?.c) return null;
  if (e.src === 'txaddr' || (e.src === 'census' && e.ex !== false)) return 'exact';
  return e.src === 'street' || e.src === 'intersection' ? e.src : 'address';
}

// rows need st, city, zip, ProjectNumber. Returns { [ProjectNumber]: { c:[lon,lat], src:'address'|'city', via, precision, kept? } }.
// budget (optional, shared across calls): { nominatim: max lookups left }. Addresses skipped for budget are not cached as misses.
// stats (optional): filled with counts for the data-quality report (lookups, found per source, misses, errored, retained,
// per-provider requests / retries / failures / breaker, and how many rows ended exact / address / street / intersection / city / unmapped).
// retry (optional): overrides merged into every provider's GEO_RETRY entry (tests pass a no-wait sleep); sleep: the politeness delay.
export async function geocodeRows(rows, cache, { key, bbox, places, budget, check = () => true, addressPoints = true, stats, retry, sleep: zzz, breaker = BREAKER_LIMIT }) {
  const P = providerState(Object.keys(GEO_RETRY), breaker), cfg = name => ({ ...GEO_RETRY[name], ...(retry || {}) }), ctx = { P, cfg, sleep: zzz };
  const inBox = c => c && c[0] > bbox[0] && c[0] < bbox[2] && c[1] > bbox[1] && c[1] < bbox[3];
  const ok = (r, c) => inBox(c) && check(r, c), strong = (r, c) => inBox(c);
  const trusted = (r, e) => e?.c && (e.src === 'txaddr' || e.src === 'census' || check(r, e.c));
  const today = new Date(), stale = e => !e || e.v !== GEO_V || (!e.c && ((e.mv || 0) < MISS_V || !e.at || (today - new Date(e.at)) / 864e5 > RETRY_MISS_DAYS));
  const out = {}, need = new Map(), prior = new Map(); // prior: the valid point a stale entry already had (never thrown away)
  for (const r of rows) {
    if (!r.st || !r.city) continue;
    const k = addrKey(r), e = cache[k];
    if (!stale(e)) { if (trusted(r, e)) out[r.ProjectNumber] = { c: e.c, src: 'address', via: e.src, precision: precisionOf(e), ...(e.kept ? { kept: true } : {}) }; continue; }
    if (e?.c && !prior.has(k)) prior.set(k, e);
    if (!need.has(k)) need.set(k, r);
  }
  const todo = [...need.entries()], stamp = today.toISOString().slice(0, 10);
  const put = (k, c, src, extra = {}) => { cache[k] = { c, src, at: stamp, v: GEO_V, ...(c ? extra : { mv: MISS_V }) }; };
  log('geocode: cached', rows.length - todo.length, 'lookup', todo.length);
  const found = { census: 0, oneline: 0, txaddr: 0, osm: 0, maptiler: 0, street: 0, intersection: 0 };
  const skipped = new Set(), errored = new Map(); // errored: address key -> providers that failed on it
  const markErr = (k, e) => { const n = e?.provider || 'unknown'; (errored.get(k) || errored.set(k, new Set()).get(k)).add(n); };
  const fresh = k => cache[k] && cache[k].at === stamp && cache[k].v === GEO_V && cache[k].c;
  const mtCall = (fn) => guarded(P, 'maptiler', async st => { try { return await fn(st); } catch (e) { if (keyRefused(e)) e.permanent = true; throw e; } });

  // 1. Census batch (a failed batch marks its rows errored)
  const failedIds = new Set(), census = await censusBatch(ctx, todo.map(([k, r], i) => ({ id: String(i), street: r.st, city: r.city, zip: r.zip })), failedIds);
  todo.forEach(([k], i) => { if (failedIds.has(String(i))) markErr(k, { provider: 'census' }); });
  const loose = new Map();
  todo.forEach(([k, r], i) => { const m = census[i]; if (!m || !strong(r, m.c)) return; if (m.exact) { put(k, m.c, 'census'); found.census++; } else if (r.zip && m.zip === r.zip) loose.set(k, m.c); });
  // 2. Texas address points
  if (addressPoints) await pool(todo.filter(([k]) => !fresh(k)), 6, async ([k, r]) => {
    try { const c = await addressPoint(ctx, r); if (c && strong(r, c)) { put(k, c, 'txaddr'); found.txaddr++; } } catch (e) { markErr(k, e); } });
  for (const [k, c] of loose) if (!fresh(k)) { put(k, c, 'census', { ex: false }); found.census++; }
  // 3. Census one-line with highway spellings
  await pool(todo.filter(([k, r]) => !fresh(k) && /^\d*[1-9]\d*\s/.test(r.st)), 4, async ([k, r]) => {
    try { const c = await censusOne(ctx, r); if (c && strong(r, c)) { put(k, c, 'census', { ex: false }); found.oneline++; } } catch (e) { markErr(k, e); } });
  // 4. Nominatim (budgeted)
  for (const [k, r] of todo) {
    if (fresh(k)) continue;
    if (budget && budget.nominatim <= 0) { skipped.add(k); continue; }
    if (budget) budget.nominatim--;
    try { const c = await nominatim(ctx, r); if (c && ok(r, c)) { put(k, c, 'osm'); found.osm++; } } catch (e) { markErr(k, e); }
  }
  // 5. MapTiler strict address
  await pool(todo.filter(([k]) => !fresh(k) && !skipped.has(k)), 4, async ([k, r]) => {
    try { const c = await mtCall(st => maptiler(key, bbox, `${r.st}, ${r.city}, TX ${r.zip}`, true, { stats: st }, cfg('maptiler'))); if (c && ok(r, c)) { put(k, c, 'maptiler'); found.maptiler++; } } catch (e) { markErr(k, e); } });
  // 6. no source knows the house: a point on the filing's street in its ZIP (street name and ZIP must both match)
  await pool(todo.filter(([k, r]) => !fresh(k) && !parseCross(r.street || r.st)), 4, async ([k, r]) => {
    try { const c = await mtCall(st => maptilerStreet(key, bbox, r, { stats: st }, cfg('maptiler'))); if (c && ok(r, c)) { put(k, c, 'street'); found.street++; } } catch (e) { markErr(k, e); }
  });
  // 7. "A and B": the junction of the two named roads, near the town (OpenStreetMap Overpass); a lone street name it
  // couldn't place above gets one more try on Overpass too. An Overpass failure (406, timeout, runtime-error remark) is
  // a provider failure for both kinds: the row is retried next run, never cached as a 60-day miss.
  const town = r => { const pl = places.find(p => p[0].toLowerCase() === (r.city || '').toLowerCase()); return pl ? [pl[1], pl[2]] : null; };
  await pool(todo.filter(([k]) => !fresh(k)), 2, async ([k, r]) => {
    const center = town(r); if (!center) return;
    const raw = r.street || r.st, cross = parseCross(raw), only = !cross && parseStreetOnly(raw);
    if (!cross && !only) return;
    try {
      const c = cross ? await crossing(ctx, cross, center) : await streetPoint(ctx, only, center);
      if (c && ok(r, c)) { put(k, c, cross ? 'intersection' : 'street'); found[cross ? 'intersection' : 'street']++; }
    } catch (e) { markErr(k, e); }
  });
  // what's left: a genuine miss (every provider answered) is cached; an errored or budget-skipped row is not. Either way a
  // valid point the entry already had is kept: a miss re-validates it (v, kept, rc); an error leaves the entry untouched.
  let missed = 0, retained = 0, nErr = 0, nSkip = 0;
  for (const [k] of todo) {
    if (fresh(k)) continue;
    const was = prior.get(k);
    if (skipped.has(k)) { nSkip++; if (was) retained++; continue; }
    if (errored.has(k)) { nErr++; if (was) { cache[k] = was; retained++; } continue; }
    if (was) { cache[k] = { ...was, v: GEO_V, kept: true, rc: stamp }; retained++; continue; }
    put(k, null, null); missed++;
  }
  const down = Object.entries(P).filter(([, p]) => p.down).map(([n]) => n);
  log('geocode: census', found.census, '(one-line', found.oneline + ')', 'address points', found.txaddr, 'nominatim', found.osm, 'maptiler', found.maptiler, 'intersections', found.intersection, 'streets', found.street, 'missed', missed,
    nSkip ? '| nominatim budget used up, ' + nSkip + ' left for a later run' : '', nErr ? '| ' + nErr + ' errored (provider failures), retried next run' : '', retained ? '| ' + retained + ' kept their earlier point' : '', down.length ? '| providers off: ' + down.join(', ') : '');
  for (const r of rows) { if (out[r.ProjectNumber] || !r.st || !r.city) continue; const e = cache[addrKey(r)]; if (trusted(r, e)) out[r.ProjectNumber] = { c: e.c, src: 'address', via: e.src, precision: precisionOf(e), ...(e.kept || prior.get(addrKey(r)) === e ? { kept: true } : {}) }; }

  // town-center fallback, jittered by project number so markers don't stack
  const cityCache = {}; let cityFail = 0;
  for (const r of rows) {
    if (out[r.ProjectNumber] || !r.city) continue;
    const ck = r.city.toLowerCase();
    if (!(ck in cityCache)) { const pl = places.find(p => p[0].toLowerCase() === ck); cityCache[ck] = pl ? [pl[1], pl[2]] : await mtCall(st => maptiler(key, bbox, r.city + ', Texas', false, { stats: st }, cfg('maptiler'))).catch(() => { cityFail++; return null; }); }
    const c = cityCache[ck]; if (!c || !ok(r, c)) continue;
    let h = 0; for (const ch of r.ProjectNumber) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    out[r.ProjectNumber] = { c: [c[0] + ((h % 1000) / 1000 - 0.5) * 0.02, c[1] + (((h >> 10) % 1000) / 1000 - 0.5) * 0.02], src: 'city', via: 'city', precision: 'city' };
  }
  if (stats) {
    const ids = [...new Set(rows.map(r => r.ProjectNumber))], precision = { exact: 0, address: 0, street: 0, intersection: 0, city: 0, unmapped: 0 };
    for (const id of ids) precision[out[id]?.precision || 'unmapped']++;
    const providers = Object.fromEntries(Object.entries(P).filter(([, p]) => p.requests || p.failures).map(([n, p]) => [n, { requests: p.requests, retries: p.retries, failures: p.failures, ...(p.down ? { down: true, downReason: p.downReason } : {}), ...(p.lastError ? { lastError: p.lastError } : {}) }]));
    const errBy = {}; for (const [k, set] of errored) if (!fresh(k)) for (const n of set) errBy[n] = (errBy[n] || 0) + 1;
    Object.assign(stats, { filings: ids.length, cached: rows.length - todo.length, lookups: todo.length, found, missed, errored: nErr, erroredBy: errBy, skipped: nSkip, retained,
      kept: ids.filter(id => out[id]?.kept).length, cityLookupFailed: cityFail, retries: Object.values(P).reduce((a, p) => a + p.retries, 0), providers, providersDown: down, precision });
  }
  return out;
}
