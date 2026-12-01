// Building card "Site" section: flood zone, traffic counts, special districts, schools, transit, environmental flags,
// crime nearby (Houston), bar and restaurant alcohol sales at the address, county unemployment and ZIP rents.
// Facts come from api/site (live, cached a week) and data/area.json (nightly). Sources are listed only when the
// "Show sources on cards" setting is on (Settings › Appearance), and always in exported reports.
import { getJSON, errorBox } from './reportkit.js';
import { siteLabel } from './lib/sitelabel.mjs';

export function initSite(ctx) {
  let repMi = 1; // radius for the Site section's Crime / FEMA reports, kept while the app is open
  const { esc, fmtN, fmtM } = ctx;
  const cache = new Map();
  ctx.siteAt = (center, addr, zip) => {
    const q = new URLSearchParams({ lat: center[1].toFixed(5), lon: center[0].toFixed(5), ...(addr && zip ? { addr, zip } : {}) }), k = q.toString();
    if (!cache.has(k)) { const p = getJSON('api/site?' + q, { what: 'Site data' }); p.catch(() => cache.delete(k)); cache.set(k, p); }
    return cache.get(k);
  };
  // a 0.5-mile circle (64 points) around a point, for the crime report
  const circle = ([lon, lat], mi) => { const r = mi / 69, k = Math.cos(lat * Math.PI / 180), ring = []; for (let i = 0; i <= 64; i++) { const a = (i % 64) / 64 * 2 * Math.PI; ring.push([lon + r * Math.cos(a) / k, lat + r * Math.sin(a)]); } return { type: 'Polygon', coordinates: [ring] }; };
  const src = s => '<span class="src"> · ' + esc(s) + '</span>';
  const pct = v => v == null ? '' : (v > 0 ? '+' : '') + v + '%';
  const row = (k, v, s) => v ? '<dt>' + k + '</dt><dd>' + v + (s ? src(s) : '') + '</dd>' : '';

  function econRows(area, parcel) {
    const out = [];
    const cn = String(parcel?.county || '').toLowerCase().replace(/\s*county$/, ''), u = area?.unemployment;
    const fips = area?.counties?.find(c => c.name.toLowerCase() === cn)?.fips || Object.entries(u?.counties || {}).find(([, c]) => String(c.name || '').toLowerCase() === cn)?.[0];
    const uc = fips && u?.counties?.[fips];
    if (uc) out.push(row('Unemployment', esc(uc.rate) + '% <span class="sc">' + esc(parcel.county) + ' County, ' + esc(uc.period) + (uc.yearAgo != null ? '; ' + uc.yearAgo + '% a year earlier' : '') + (u.state ? '; Texas ' + u.state.rate + '%' : '') + '</span>', 'BLS LAUS'));
    const z = parcel?.situsZip && area?.rents?.zips?.[parcel.situsZip];
    if (z) out.push(row('Typical rent', fmtM(z.rent) + '/mo <span class="sc">ZIP ' + esc(parcel.situsZip) + ', ' + esc(z.month) + (z.yoy != null ? '; ' + pct(z.yoy) + ' over a year' : '') + '</span>', 'Zillow ZORI'));
    return out.join('');
  }

  ctx.renderSite = async (el, center, parcel, parcels = null) => {
    // a building on several parcels: its reports are for all of them together (parcels: every parcel under it)
    const lots = (parcels || []).filter(p => p?.geometry), many = lots.length > 1 && lots.some(p => p.propId === parcel?.propId), repT = !parcel?.geometry ? null : many ? { parcels: lots, center, label: siteLabel([parcel, ...lots.filter(p => p.propId !== parcel.propId)]) } : { parcels: [parcel], center, label: parcel.situs || '' };
    if (!el) return;
    el.innerHTML = '<div class="lt">Site</div><div class="rnote loading">Checking flood zone, traffic and districts…</div>';
    const addr = /^\d/.test(parcel?.situsStreet || '') ? parcel.situsStreet : '', zip = parcel?.situsZip || '';
    const [d, area] = await Promise.all([ctx.siteAt(center, addr, zip).catch(e => ({ error: e })), ctx.areaData ? ctx.areaData().catch(() => null) : null]);
    if (!el.isConnected) return;
    if (d.error) { el.innerHTML = '<div class="lt">Site</div>'; el.append(errorBox(d.error, () => ctx.renderSite(el, center, parcel, parcels), 'Site data')); if (econRows(area, parcel)) el.insertAdjacentHTML('beforeend', '<dl>' + econRows(area, parcel) + '</dl>'); return; }
    const f = d.flood, t = d.traffic, ds = d.districts || {}, env = d.environment, cr = d.crime, tr = d.transit;
    const flood = f && !f.error && f.zone ? '<b class="' + (f.risk === 'high' ? 'risk-hi' : f.risk === 'moderate' ? 'risk-md' : '') + '">Zone ' + esc(f.zone) + '</b> <span class="sc">' + esc(f.note) + '</span>' : f?.note ? esc(f.note) : '';
    const traffic = t?.roads?.length ? t.roads.map(r => esc(r.road) + ' <b>' + fmtN(r.aadt) + '</b>').join(' · ') + ' <span class="sc">vehicles/day</span>' : t && !t.error ? '<span class="sc">No counted roads within 300 m</span>' : '';
    const water = (Array.isArray(ds.water) ? ds.water : []).filter(x => !x.error).map(x => esc(x.name) + ' <span class="sc">' + esc(x.type) + '</span>').join('<br>');
    const tirz = Array.isArray(ds.tirz) && ds.tirz.length ? ds.tirz.map(esc).join(', ') : '';
    const schools = Array.isArray(ds.schools) && ds.schools.length ? ds.schools.map(esc).join(', ') : '';
    const env1 = env && !env.error ? (env.count ? fmtN(env.total || env.count) + ' regulated facilit' + ((env.total || env.count) === 1 ? 'y' : 'ies') + ' within 0.25 mile' + (env.flaggedCount ? '; <b class="risk-md">' + env.flaggedCount + ' flagged</b>' : '; none flagged') : 'No EPA-regulated facilities within 0.25 mile') : '';
    const envList = env?.flagged?.length ? '<details class="raw"><summary>Flagged facilities</summary>' + env.flagged.map(x => '<div class="pl"><b>' + esc(x.name) + '</b><span>' + esc([x.street, x.flags.join(', ')].filter(Boolean).join(' · ')) + '</span></div>').join('') + '</details>' : '';
    const crime = cr && !cr.error && cr.last12 ? '<b>' + fmtN(cr.last12.total) + '</b> incidents within 0.5 mile in the last 12 months' + (cr.change.total != null ? ' <span class="sc">(' + pct(cr.change.total) + ' vs the year before)</span>' : '') +
      '<br><span class="sc">Violent ' + fmtN(cr.last12.v) + (cr.change.v != null ? ' (' + pct(cr.change.v) + ')' : '') + ' · Property ' + fmtN(cr.last12.p) + (cr.change.p != null ? ' (' + pct(cr.change.p) + ')' : '') + ' · Other ' + fmtN(cr.last12.o) + (cr.latest ? ' · through ' + esc(cr.latest) : '') + '</span>' +
      (cr.partial ? '<br><span class="sc">Outside Houston’s city limits: only the incidents inside the city are counted.</span>' : '') : '';
    const bars = Array.isArray(d.bars) && d.bars.length ? d.bars.slice(0, 5).map(b => esc(b.name) + ' <b>' + fmtM(b.total) + '</b> <span class="sc">' + b.months + ' mo to ' + esc(b.last) + '</span>').join('<br>') : '';
    el.innerHTML = '<div class="lt">Site</div><dl>' +
      row('Flood zone', flood, 'FEMA flood maps') + row('Traffic', traffic, 'TxDOT traffic counts') + row('Crime nearby', crime, 'Houston Police NIBRS') +
      row('Districts', [water, tirz && 'Tax increment zone: ' + tirz, ds.opportunityZone === true ? 'Federal Opportunity Zone' : ''].filter(Boolean).join('<br>'), 'TCEQ, City of Houston, CDFI Fund') +
      (ctx.renderUtilities ? row('Utilities', '<span class="util-slot"></span>', 'OpenStreetMap, PUC Texas, TWDB, EIA, City of Houston') : '') +
      row('School district', schools, 'US Census') + row('Transit', tr && !tr.error && tr.stops != null ? fmtN(tr.stops) + ' METRO bus stop' + (tr.stops === 1 ? '' : 's') + ' within 400 m' : '', 'Houston METRO') +
      row('Environmental', env1 && env1 + envList, 'EPA ECHO') + row('Alcohol sales here', bars && bars + '<br><span class="sc">Mixed beverage gross receipts, last 12 months</span>', 'Texas Comptroller') +
      econRows(area, parcel) + '</dl>' +
      // one-click site reports for this parcel (src/sitereports.js): drawn from its outline, so only with one
      (ctx.siteReportButtons ? '<div class="site-rep" id="siteReports"><div class="fl">Reports for ' + (many ? 'these ' + lots.length + ' parcels' : 'this parcel') + '</div>' + (repT ? ctx.siteReportButtons(repT) + (many ? '<div class="rnote">The building sits on ' + lots.length + ' parcels: one report for all of them as one site.</div>' : '') :
        ctx.siteReportButtons(null, { always: true }) + '<div class="rnote">No free appraisal record here: press Get Regrid Details first, and the reports are drawn from the Regrid parcel.</div>') + '</div>' : '') +
      // area reports for a circle around the site: pick a radius, then Crime Report or FEMA Report
      (ctx.crimeReport || ctx.femaReport || ctx.areaReports?.length ? '<div class="site-rep"><div class="fl">Area reports</div><div class="mi-chips" role="radiogroup" aria-label="Report radius">' +
        [1, 3, 5, 10].map(mi => '<button type="button" class="chip" role="radio" data-mi="' + mi + '" aria-checked="' + (mi === repMi) + '">' + mi + ' mi</button>').join('') + '</div><div class="bacts">' +
        (ctx.crimeReport ? '<button class="btn" type="button" id="siteCrimeRep" data-push>Crime Report</button>' : '') + (ctx.femaReport ? '<button class="btn" type="button" id="siteFemaRep" data-push>FEMA Report</button>' : '') + (ctx.envReport ? '<button class="btn" type="button" id="siteEnvRep" data-push>Environmental Report</button>' : '') + (ctx.areaReports || []).filter(r => !r.noSite).map(r => { const ok = !r.cover || r.cover.test(center); return '<button class="btn" type="button" data-push data-ar="' + r.key + '"' + (ok ? '' : ' disabled title="' + esc(r.cover.why) + '"') + '>' + esc(r.label) + (ok ? '' : ' · ' + esc(r.cover.short)) + '</button>'; }).join('') + '</div>' +
        '<div class="rnote">Crime: City of Houston only (Houston Police). FEMA: flood zones, flood insurance claims, disasters and hazard risk. Environmental: cleanup sites, tanks, wells, pipelines, wetlands and soils around the parcel.</div></div>' : '');
    ctx.renderUtilities?.(el.querySelector('.util-slot'), center, parcel);
    ctx.wireSiteReports?.(el, repT); // (none: the Regrid record, once fetched)
    const where = () => parcel?.situs || center[1].toFixed(4) + ', ' + center[0].toFixed(4), lab = () => repMi + ' mi around ' + where();
    el.querySelectorAll('.mi-chips [data-mi]').forEach(b => b.onclick = () => { repMi = +b.dataset.mi; el.querySelectorAll('.mi-chips [data-mi]').forEach(x => x.setAttribute('aria-checked', x === b)); });
    el.querySelector('#siteCrimeRep')?.addEventListener('click', () => ctx.crimeReport({ geometry: circle(center, repMi), label: lab(), center }));
    el.querySelector('#siteFemaRep')?.addEventListener('click', () => ctx.femaReport({ geometry: circle(center, repMi), label: lab() }));
    // environmental: the parcel itself when we have its outline (records are measured from its edge), else the circle
    el.querySelector('#siteEnvRep')?.addEventListener('click', () => ctx.envReport(parcel?.geometry ? { geometry: parcel.geometry, label: (parcel.situs || where()) + ' (parcel)' } : { geometry: circle(center, repMi), label: lab() }));
    el.querySelectorAll('[data-ar]').forEach(b => b.onclick = () => ctx.runAreaReport(b.dataset.ar, { geometry: circle(center, repMi), label: lab(), center }));
  };

  // sources on cards: off by default (everyone sees the same clean view); Settings › Appearance turns them on
  const KEY = 'fs-show-sources', apply = on => { document.documentElement.dataset.sources = on ? 'on' : 'off'; };
  let on = false; try { on = localStorage.getItem(KEY) === '1'; } catch (e) {}
  apply(on);
  ctx.showSources = v => { if (v === undefined) return on; on = !!v; apply(on); try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (e) {} return on; };
}
