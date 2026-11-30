// The plain site reports (lib/reports/parcelmap.mjs, topo.mjs, siteenv.mjs, rings.mjs) on a real parcel: 15514 Elgin St,
// Channelview (Harris County parcel 0760590050022, its Regrid outline), lidar-like ground, the environmental and flood
// records as the endpoints return them, and the census tracts and filings in data/.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const PM = await import('../lib/reports/parcelmap.mjs'), TP = await import('../lib/reports/topo.mjs'), EV = await import('../lib/reports/siteenv.mjs'), RG = await import('../lib/reports/rings.mjs'), PL = await import('../lib/reports/plain.mjs');
const { pngDataUrl } = await import('../lib/reports/png.mjs'), { frame } = await import('../lib/siteplan.mjs'), TR = await import('../lib/terrain.mjs');

const geom = [[-95.130465, 29.789887], [-95.129958, 29.7903835], [-95.1298675, 29.790472], [-95.1306225, 29.791454], [-95.131033, 29.7910775], [-95.130465, 29.789887]];
const parcel = { id: '0760590050022', owner: 'AGUIRRE RAUL & VANESSA Y', mail: '5322 NAUTILUS LN, BAYTOWN TX 77521-7924', situs: '15514 ELGIN ST', city: 'CHANNELVIEW', county: 'Harris', state: 'TX', zip: '77530', landUse: 'Res Vacant Table Value',
  zoning: 'NZ', zoningDesc: 'No Zoning', acres: 2.2926, gisAcres: 2.4099, sqft: 99868, land: 446165, improv: 0, total: 446165, legal: 'LTS 21 & 22 BLK 5 WEST ACRES', lastSale: '2009-04-23', yearBuilt: '1975', bldgSf: 2175, geom };

// ---------- plain kit ----------
assert.equal(PL.bearing([0, 0], [1, 1]), 'N 45°00\'00" E'); assert.equal(PL.bearing([0, 0], [-1, -1]), 'S 45°00\'00" W'); assert.equal(PL.bearing([0, 0], [0, -5]), 'S 00°00\'00" E');
assert.equal(PL.esc('<a & "b">'), '&lt;a &amp; &quot;b&quot;&gt;');
assert.equal(PL.ringAreaFt([[0, 0], [10, 0], [10, 20], [0, 20]]), 200);

// ---------- parcel map ----------
{ const G = PM.geometryOf([parcel]), g = G.list[0], L = g.courses.map(c => Math.round(c.len));
  assert.deepEqual(L, [469, 189, 430, 43, 242], 'the five lines as the county sheet dimensions them (242, 43, 431, 189, 470 rounded there), read clockwise from its corner 1 as the page says'); assert.equal(g.corners.length, 5, 'a clean five-corner outline keeps every corner, the slight 43 ft bend too');
  assert.ok(Math.abs(g.area / 43560 - 2.2926) < 0.02, 'the outline measures the roll\'s 2.29 acres, not Regrid\'s 2.41 GIS acres (' + (g.area / 43560).toFixed(3) + ')');
  assert.match(g.courses[0].brg, /^N \d\d°\d\d'\d\d" W$/); assert.ok(g.box.w > 250 && g.box.w < 300 && g.box.d > 480 && g.box.d < 520, 'fits a box about 276 x 501 ft');
  const flags = PM.recordFlags(parcel, g.area / 43560); assert.equal(flags.length, 1, 'one check: the building on a vacant, $0-improvement record'); assert.match(flags[0], /2,175 sf, built 1975/);
  assert.match(PM.recordFlags({ ...parcel, bldgSf: 0, yearBuilt: '' }, 2.6)[0], /measures 2\.60 ac against 2\.29 ac/, 'an outline 13% off the roll is flagged');
  const html = PM.parcelReport({ title: '15514 Elgin Street', area: 'Harris County, TX', date: '2026-10-30', parcels: [parcel], site: { flood: { zone: 'X', risk: 'minimal' }, schools: ['Channelview ISD'], near: ['Houston'] } });
  for (const s of ['241.8&#39;', '430.0&#39;', '189.0&#39;', '0760590050022', '$446,165', 'Area check', 'Site at a glance', 'Channelview ISD', 'Unincorporated', 'Parcel 1 of 1']) assert.ok(html.includes(s), 'the report shows ' + s);
  assert.ok(!/Finishes/i.test(html), 'unbranded');
  // two parcels: numbered, totals summed, one boundary block each
  const p2 = { ...parcel, id: 'B', total: 100000, land: 100000, acres: 1, geom: geom.map(([x, y]) => [x + 0.004, y]) }, h2 = PM.parcelReport({ title: 'Two', parcels: [parcel, p2] });
  assert.ok(h2.includes('$546,165') && h2.includes('Parcel 2 of 2') && h2.includes('3.29 ac total'), 'two parcels: totals and a page each'); }

// ---------- topography ----------
const origin = [-95.130476, 29.790686], F = frame(origin), ring = geom.slice(0, -1).map(p => F.toFt(p));
const spec = TR.gridSpec([[-600, -600], [600, -600], [600, 600], [-600, 600]], { maxPts: TR.MAX_POINTS, minCell: 3, margin: 0 }), z = [];
for (let j = 0; j < spec.ny; j++) for (let i = 0; i < spec.nx; i++) { const x = spec.x0 + i * spec.cell, y = spec.y0 + j * spec.cell; z.push(29 + 0.012 * x + 0.001 * y - 3 * Math.exp(-((x + 300) ** 2) / 800)); } // (falls west, a ditch at x = -300)
const T = { ...spec, z, source: 'USGS 3DEP', detail: '1 m lidar', resM: 1 };
{ const C1 = TP.contourLines(T, 1); assert.ok(C1.length >= 12 && C1.every(c => c.lines.length), 'a contour every foot'); const c29 = C1.find(c => c.z === 29);
  assert.ok(c29.lines.some(l => l.length > 50), 'segments joined into long lines'); for (const p of c29.lines[0].filter((_, k) => k % 10 === 0)) assert.ok(Math.abs(TR.zAt(T, p) - 29) < 0.05, 'on the 29 ft contour');
  const s = TR.summary(T, ring), e = TP.earthwork(T, ring, s.mean); assert.ok(Math.abs(e.cut - e.fill) / e.cut < 0.05, 'level at the average: cut and fill balance (' + Math.round(e.cut) + ' / ' + Math.round(e.fill) + ')');
  const hi = TP.earthwork(T, ring, s.max + 1); assert.equal(Math.round(hi.cut), 0); assert.ok(hi.net > 0, 'above the highest ground: all fill, an import');
  const sec = TP.section(T, ring, [0, 0], 0, 500); assert.ok(sec.some(q => q.inside) && sec.some(q => !q.inside) && sec[0].z < sec[sec.length - 1].z, 'a west-east section rises to the east');
  const sl = TP.slopeGrid(T); assert.ok(Math.abs(sl[Math.floor(spec.ny / 2) * spec.nx + spec.nx - 5] - Math.hypot(1.2, 0.1)) < 0.05, 'slope in percent away from the ditch');
  const html = TP.topoReport({ title: 'Elgin', date: '2026-10-30', terrain: T, ring, origin, png: pngDataUrl });
  assert.ok(html.includes('data:image/png;base64,') && html.includes('falls west') && html.includes('Earthwork to level the whole site') && html.includes('A–A') && html.includes('balanced'), 'map, sections and earthwork');
  assert.ok(html.includes(Number(spec.nx * spec.ny).toLocaleString('en-US') + ' points'), 'says how many points');
  assert.ok(html.includes('Topography · 3D view') && /Heights stretched [\d.]+× so the shape of gentle ground shows/.test(html), 'a 3D page, heights stretched on gentle ground and said so');
  assert.ok(html.indexOf('3D view') < html.indexOf('slope &amp; drainage') || html.indexOf('3D view') < html.indexOf('slope & drainage'), 'the 3D page comes second'); }
// the 3D view: right way round (a first draw had east and west swapped), hills higher on screen, hidden ground known
{ const D = await import('../lib/reports/terrain3d.mjs'), nx = 61, ny = 61, cell = 20, zz = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) zz[j * nx + i] = 500 + 120 * Math.exp(-(((i - 45) / 8) ** 2 + ((j - 45) / 8) ** 2)); // a hill in the north-east
  const T3 = { nx, ny, cell, x0: -600, y0: -600, z: zz }, sq = [[-200, -200], [200, -200], [200, 200], [-200, 200]];
  const S = D.view3d(T3, sq, { W: 360, H: 240, azimuth: 180, ss: 1 }); // standing in the south, looking north
  const [ex, ey] = S.P([500, 0, 500]), [wx] = S.P([-500, 0, 500]), [, ny0] = S.P([0, -500, 500]), [, ny1] = S.P([0, 500, 500]);
  assert.ok(ex > wx, 'looking north, east is on the right'); assert.ok(ny1 < ny0, 'farther ground is higher on the page');
  assert.ok(Math.abs(S.north) < 1, 'north points up the page: ' + S.north);
  const N = D.view3d(T3, sq, { W: 360, H: 240, azimuth: 90, ss: 1 }); assert.ok(Math.abs(N.north - 90) < 1, 'standing in the east looking west, north is on the right (the arrow turned 90°): ' + N.north);
  const [, hy] = S.P([300, 300, 620]), [, gy] = S.P([300, 300, 500]); assert.ok(hy < gy, 'the hilltop stands above its foot');
  assert.equal(S.P([300, 500])[2], false, 'ground behind the hill, looking from the south, is hidden'); assert.equal(S.P([0, -500])[2], true, 'the near ground is in sight');
  assert.equal(D.autoExaggeration({ ...T3, z: zz.map(v => 500 + (v - 500) / 100) }), 5, 'nearly flat ground: stretched the most (5×)'); assert.equal(D.autoExaggeration(T3), 2, 'a 120 ft hill on 1,200 ft: 2×'); assert.equal(D.autoExaggeration({ ...T3, z: zz.map(v => 500 + (v - 500) * 4) }), 1, 'a 480 ft mountain: true to scale');
  assert.equal(S.w * S.h * 4, S.rgba.length); }

// ---------- a densely traced rural outline (2481 Happy Hollow Rd, Sevier County TN, 2026-10-30: 772 points, listed as 772
// courses of a foot or two that ran off the page, and the corner dots merged into a grey band along the creek) ----------
{ const C3 = await import('../lib/reports/courses.mjs'), o = [-83.69115, 35.72452], F3 = frame(o), pts = [], jit = i => Math.sin(i * 12.9898) * 0.25;
  pts.push([-560, 120], [-80, 130], [700, 300], [690, -80]); // the north and east deed lines: four clean corners
  for (let i = 0; i <= 600; i++) { const x = 690 - i * 2.25, y = -300 + 70 * Math.sin(x / 160) + jit(i); pts.push([x, y]); } // the creek, every ~2.5 ft, S-bends
  for (let i = 1; i < 150; i++) { const t = i / 150, x = -660 + 100 * Math.sin(t * Math.PI), y = -300 + 420 * t + jit(i + 900); pts.push([x, y]); } // the road frontage, a long bend
  const geomTN = pts.map(p => F3.toLL(p)).concat([F3.toLL(pts[0])]);
  const { corners, courses } = C3.boundaryCourses(pts.map(p => p));
  assert.ok(pts.length > 700 && courses.length <= 40 && corners.length === courses.length, pts.length + ' points read as ' + courses.length + ' courses');
  assert.ok(courses.filter(c => c.type === 'curve').length >= 3, 'the creek\'s S-bends and the road\'s bend read as curves');
  for (const k of [0, 1, 2]) assert.ok(corners.some(q => Math.hypot(q[0] - pts[k][0], q[1] - pts[k][1]) < 0.01), 'the deed corners are kept exactly');
  const per = courses.reduce((s, c) => s + (c.arc || c.len), 0), full = pts.reduce((s, p, i) => s + Math.hypot(pts[(i + 1) % pts.length][0] - p[0], pts[(i + 1) % pts.length][1] - p[1]), 0);
  assert.ok(Math.abs(per / full - 1) < 0.02, 'the courses (arcs for curves) add up to the perimeter: ' + per.toFixed(0) + ' vs ' + full.toFixed(0));
  for (const c of courses.filter(c => c.type === 'curve')) assert.ok(c.arc >= c.len && c.radius > 0 && c.delta > 0 && c.delta < 360, 'a curve has an arc longer than its chord, a radius and an angle');
  const html = PM.parcelReport({ title: '2481 Happy Hollow Rd', date: '2026-10-30', parcels: [{ id: '122 00500 000', owner: 'HAPPY HALLOW CABINS LLC', situs: '2481 HAPPY HOLLOW RD', acres: 30.04, geom: geomTN }] });
  const bpages = html.split('<section class="pg"').filter(x => x.includes('Parcel map · boundary'));
  for (const pg of bpages) assert.ok((pg.match(/<tr>/g) || []).length <= 46, 'no boundary page holds more rows than fit: ' + (pg.match(/<tr>/g) || []).length);
  assert.ok(html.includes('Points in the outline') && html.includes('GeoJSON export') && /Curve (right|left) · arc/.test(html), 'says the outline was summarised, and where to get all of it');
  // the GeoJSON export: every point of the outline, the record, every Regrid field, the measures and the courses
  const GJ = await import('../lib/reports/geojson.mjs'), poly = { type: 'Polygon', coordinates: [geomTN] };
  const fc = GJ.parcelGeoJSON([{ propId: '122 00500 000', owner: 'HAPPY HALLOW CABINS LLC', acres: 30.04, landValue: 190600, geometry: poly, raw: { x: 1 } }], { regrid: { fields: [['Acres', '30.0669'], ['Owner', 'HAPPY HALLOW CABINS LLC']], more: [['ll_uuid', '07f96ea9'], ['topography', '2 MOUNTAINOUS']] }, label: '2481 Happy Hollow Rd' });
  const f0 = fc.features[0]; assert.equal(fc.type, 'FeatureCollection'); assert.equal(f0.geometry, poly, 'the outline exactly as drawn, not thinned');
  assert.equal(f0.properties.outline.points, pts.length); assert.equal(f0.properties.landValue, 190600); assert.equal(f0.properties.regrid.topography, '2 MOUNTAINOUS'); assert.ok(!('raw' in f0.properties) && !('geometry' in f0.properties));
  assert.ok(Math.abs(f0.properties.outline.area_sqft - Math.abs(PL.ringAreaFt(pts))) / f0.properties.outline.area_sqft < 0.001, 'its area');
  assert.equal(f0.properties.courses.length, courses.length, 'the courses as the Parcel Map lists them'); assert.ok(f0.properties.courses.some(c => c.type === 'curve' && c.arc_ft > c.distance_ft && c.radius_ft > 0));
  assert.ok(JSON.parse(JSON.stringify(fc)).features[0].geometry.coordinates[0].length === geomTN.length, 'survives JSON');
  assert.equal(GJ.parcelGeoJSON([{ propId: 'x' }]).features.length, 0, 'no outline, no feature');
  const dots = (html.split('<section class="pg"')[1].match(/r="2.2"/g) || []).length; assert.ok(dots <= 45, 'the map marks the corners, not every point: ' + dots); }

// ---------- site environmental ----------
{ const kinds = { lpst: { label: 'Leaking petroleum storage tank (TCEQ LPST)', search_mi: 0.5, count: 2, onsite: 0, nearest: [{ name: 'SHELDON ROAD TEXACO', addr: '817 SHELDON RD', mi: 0.28, dir: 'E' }, { name: 'OLD CHEVRON', mi: 0.38, dir: 'SE' }] },
    npl: { label: 'EPA Superfund', search_mi: 1, count: 0, onsite: 0, nearest: [] }, wells: { label: 'Oil & gas wells', search_mi: 0.25, count: 0, onsite: 0, nearest: [] }, wetlands: { label: 'Wetlands', search_mi: 0.1, error: 'Failed to execute query.' } };
  const env = { kinds, soils: { list: [{ name: 'Bernard-Urban land complex', drainage: 'Somewhat poorly drained', hydrologic_group: 'D', small_commercial: 'Very limited', water_table_cm: 46 }] } };
  assert.equal(EV.verdict(env), 'review', 'tanks nearby, none on the site');
  assert.equal(EV.verdict({ kinds: { ...kinds, lpst: { ...kinds.lpst, onsite: 1 } } }), 'flag'); assert.equal(EV.verdict({ kinds: { npl: kinds.npl } }), 'clear');
  assert.equal(EV.verdict({ kinds: { lpst: { ...kinds.lpst, nearest: [{ name: 'X', mi: 0.2, dir: 'N' }] } } }), 'flag', 'a cleanup case within ¼ mile');
  const fema = { flood_zones: { shares: { minimal: 99, high: 1 }, zones: [{ zone: 'X', pct: 99 }] }, nfip_claims: { claims: 8, paid: 219153, top_events: [{ event: 'Hurricane Harvey', claims: 4, paid: 168540 }] }, risk_index: { hazards: [{ hazard: 'Tornado', eal: 734500, rating: 'Very High' }], by_tract: [{ tract: '48201252306', risk_rating: 'Relatively High', risk_score: 89.3, eal: 2963904 }] }, disasters: { list: [{ date: '2017-08-25', title: 'HURRICANE HARVEY', kind: 'Major disaster' }] } };
  const html = EV.siteEnvReport({ title: 'Elgin', env, fema, flood: { zone: 'X', subtype: 'AREA OF MINIMAL FLOOD HAZARD' } });
  for (const s of ['Records nearby, none on the site', 'SHELDON ROAD TEXACO', '0.3 mi E', 'Bernard-Urban land complex', 'Wetlands', 'didn\'t answer', 'Hurricane Harvey', 'Relatively High', 'not a Phase I']) assert.ok(html.includes(s), 'the report shows ' + s);
  assert.ok(!/Finishes/i.test(html)); }

// ---------- area rings ----------
{ const M = JSON.parse(readFileSync(new URL('../data/market.json', import.meta.url))), Fl = JSON.parse(readFileSync(new URL('../data/filings.json', import.meta.url)));
  const sq = (c, d) => ({ type: 'Polygon', coordinates: [[[c[0] - d, c[1] - d], [c[0] + d, c[1] - d], [c[0] + d, c[1] + d], [c[0] - d, c[1] + d], [c[0] - d, c[1] - d]]] });
  const t = { g: 'x', pop: 1000, hu: 400, vac: 40, hh: 360, inc: 50000, geom: sq([-95, 30], 0.05) };
  const half = RG.shareInside(t, [-95, 30 - 0.05], 3); assert.ok(half > 0.3 && half < 0.5, 'a ring through a tract takes part of it (' + half.toFixed(2) + ')'); assert.equal(RG.shareInside(t, [-95, 30], 30), 1); assert.equal(RG.shareInside(t, [-94, 31], 1), 0);
  assert.ok(RG.suspect({ cost: 6488893438, sqft: 871200 }) && !RG.suspect({ cost: 21.6e6, sqft: 2000 }) && !RG.suspect({ cost: 5e6, sqft: 50000 }), 'only an implausible nine-figure cost is left out');
  const R = RG.ringData({ center: origin, tracts: M.tracts, filings: Fl.filings, rings: [1, 3, 5, 10] });
  for (let k = 1; k < R.length; k++) assert.ok(R[k].sum.population > R[k - 1].sum.population, 'more people in each wider ring');
  assert.ok(R[0].sum.population < 30000 && R[0].sum.population > 3000, 'the 1-mile ring counts slices of its tracts (' + Math.round(R[0].sum.population) + ')');
  assert.ok(R.every(r => r.cover > 0.9), 'the rings round Channelview are in the app\'s counties');
  assert.ok(R[3].odd.some(f => /Garth Road/.test(f.name)), 'the $6.5B road filing is caught'); assert.ok(R[3].value < 5e9, 'and kept out of the total');
  const mix = RG.incomeMix(R[1].list); assert.ok(Math.abs(mix.reduce((s, [, v]) => s + v, 0) - 100) < 0.01, 'the income mix adds to 100%');
  const html = RG.ringsReport({ title: 'Elgin', center: origin, site: geom.slice(0, -1), tracts: M.tracts, filings: Fl.filings, period: Fl.period });
  for (const s of ['1 mile', '10 miles', 'Median household income', 'Consumer spending', 'Largest projects within 5 miles', 'likely a typo']) assert.ok(html.includes(s), 'the report shows ' + s); }
// Sevier County, TN (2026-10-30, 2481 Happy Hollow Rd): rural tracts many miles across. A lattice over the tract missed the
// 1-mile ring, which came out empty, and the report failed ("Cannot read properties of undefined (reading 'mi')").
{ const c = [-83.69115, 35.72452], mx = 1 / (69.172 * Math.cos(c[1] * Math.PI / 180)), my = 1 / 69.0;
  const box = (w, s, e, n) => ({ type: 'Polygon', coordinates: [[[c[0] + w * mx, c[1] + s * my], [c[0] + e * mx, c[1] + s * my], [c[0] + e * mx, c[1] + n * my], [c[0] + w * mx, c[1] + n * my], [c[0] + w * mx, c[1] + s * my]]] });
  const big = { g: '47155080901', pop: 6000, inc: 45698, hu: 3400, vac: 900, rent: 900, val: 260000, age: 48, hh: 2400, ib: Array(16).fill(150), geom: box(-9, -7, 8, 6) }; // 17 x 13 miles
  const f1 = RG.shareInside(big, c, 1); assert.ok(Math.abs(f1 - Math.PI / (17 * 13)) < 0.002, 'a 1-mile slice of a 221 sq mi tract: ' + f1);
  assert.ok(Math.abs(RG.shareInside(big, c, 5) - 25 * Math.PI / 221) < 0.01, '5 miles');
  assert.equal(RG.shareInside({ ...big, geom: box(-0.2, -0.2, 0.2, 0.2) }, c, 1), 1, 'a small tract wholly inside');
  const R = RG.ringData({ center: c, tracts: [big], filings: [], rings: [1, 3, 5, 10] });
  assert.ok(R[0].sum.population > 60 && R[0].sum.population < 160, 'the 1-mile ring has its share of people: ' + R[0].sum.population);
  const html = RG.ringsReport({ title: '2481 Happy Hollow Rd', center: c, tracts: [big], filings: [], period: null, filingsNote: 'Texas only' });
  assert.ok(html.includes('Densest ring') && html.includes('1 mile'));
  // no tract data at all in a ring: the report still renders, with a dash
  const none = RG.ringsReport({ title: 'Nowhere', center: c, tracts: [], filings: [], period: null, filingsNote: 'Texas only' });
  assert.ok(none.includes('Densest ring'), 'renders with no tracts'); }
// ---------- the one-click endpoint (api/sitereport.js): the card's record in, the right report out ----------
{ const API = await import('../api/sitereport.js'), card = { propId: '0760590050022', owner: parcel.owner, situs: '15514 Elgin St, Channelview', situsStreet: '15514 Elgin St', situsCity: 'Channelview', situsZip: '77530', county: 'Harris',
    landUse: parcel.landUse, marketValue: 446165, landValue: 446165, improvementValue: 0, area: '2.29 acres', acquired: '2009-04-23', geometry: { type: 'Polygon', coordinates: [geom] } };
  const r = API.toRecord(card); assert.equal(r.id, '0760590050022'); assert.equal(r.acres, 2.29); assert.equal(r.sqft, 99752); assert.equal(r.total, 446165); assert.equal(r.situs, '15514 Elgin St'); assert.equal(r.geom.length, 6);
  assert.equal(r.state, 'TX', 'an appraisal record in Texas'); assert.equal(API.toRecord({ ...card, geometry: { type: 'Polygon', coordinates: [[[-83.6912, 35.7245], [-83.690, 35.7245], [-83.690, 35.726], [-83.6912, 35.7245]]] } }).state, null, 'a Tennessee parcel is not marked TX');
  const multi = API.toRecord({ ...card, geometry: { type: 'MultiPolygon', coordinates: [[geom.slice(0, 4).concat([geom[0]])], [geom]] } }); assert.equal(multi.geom.length, 6, 'a multipolygon: its biggest piece');
  const box = API.topoBox(ring), w = box[1][0] - box[0][0], h = box[2][1] - box[1][1]; assert.ok(Math.abs(w / h - 720 / 560) < 1e-6 && w > 800, 'the ground fetched is the page\'s shape, the site plus 300 ft');
  const html = await API.buildHtml('area', { parcels: [card], center: origin, label: '15514 Elgin St' }); assert.ok(html.includes('Area report') && html.includes('10 miles') && html.includes('ZIP 77530'), 'the area report from the card');
  // Tennessee: tracts and figures fetched live (TIGERweb and the Census API, mocked here), with modeled spending like the app's own tracts
  { const c = [-83.69115, 35.72452], mx = 1 / (69.172 * Math.cos(c[1] * Math.PI / 180)), my = 1 / 69.0, real = globalThis.fetch;
    const ring = [[c[0] - 9 * mx, c[1] - 7 * my], [c[0] + 8 * mx, c[1] - 7 * my], [c[0] + 8 * mx, c[1] + 6 * my], [c[0] - 9 * mx, c[1] + 6 * my], [c[0] - 9 * mx, c[1] - 7 * my]];
    const ACSV = ['B01003_001E', 'B19013_001E', 'B25001_001E', 'B25002_003E', 'B25064_001E', 'B25077_001E', 'B01002_001E', 'B11001_001E', ...Array.from({ length: 16 }, (_, i) => 'B19001_' + String(i + 2).padStart(3, '0') + 'E')];
    globalThis.fetch = async (u, o) => { const h = new URL(String(u)).host;
      if (h === 'tigerweb.geo.census.gov') return new Response(JSON.stringify({ features: [{ attributes: { GEOID: '47155080901', STATE: '47', COUNTY: '155' }, geometry: { rings: [ring] } }] }));
      if (h === 'api.census.gov') return new Response(JSON.stringify([[...ACSV, 'state', 'county', 'tract'], ['6000', '45698', '3400', '900', '900', '260000', '48', '2400', ...Array(16).fill('150'), '47', '155', '080901']]));
      return real(u, o); };
    try { const tn = await API.buildHtml('area', { parcels: [{ propId: '122 00500 000', county: 'Sevier', state: 'TN', geometry: { type: 'Polygon', coordinates: [[[c[0], c[1]], [c[0] + 0.002, c[1]], [c[0] + 0.002, c[1] + 0.002], [c[0], c[1]]]] } }], center: c, label: '2481 Happy Hollow Rd' });
      assert.ok(tn.includes('Sevier County, TN') && !tn.includes(', TX'), 'labelled Tennessee');
      assert.match(tn, /Groceries<\/span><\/td><td class="n">\$[\d.]+[KM]</, 'modeled spending for live tracts');
    } finally { globalThis.fetch = real; } }
  const res = { code: 0, status(c) { res.code = c; return res; }, json(o) { res.body = o; return res; }, setHeader() {} };
  await API.default({ method: 'POST', body: { kind: 'nope', parcels: [card], center: origin }, headers: { 'x-forwarded-for': '7.7.7.1' } }, res); assert.equal(res.code, 400);
  await API.default({ method: 'POST', body: { kind: 'parcel', parcels: [], center: origin }, headers: { 'x-forwarded-for': '7.7.7.2' } }, res); assert.equal(res.code, 400); assert.match(res.body.error, /Open a parcel/); }
// ---------- the environmental map pages (lib/reports/envmaps.mjs) and their layers ----------
{ const E = await import('../lib/env.mjs'), M = await import('../lib/reports/envmaps.mjs'), API = await import('../api/sitereport.js');
  assert.equal(E.fieldVal({ 'Wetlands.WETLAND_TYPE': 'Freshwater Pond' }, 'Wetlands.WETLAND_TYPE'), 'Freshwater Pond'); assert.equal(E.fieldVal({ WETLAND_TYPE: 'Riverine' }, 'Wetlands.WETLAND_TYPE'), 'Riverine', 'the field without its old prefix');
  assert.equal(E.fieldVal({ wetland_type: 'Lake' }, 'Wetlands.WETLAND_TYPE'), 'Lake'); assert.equal(E.fieldsOf(E.KINDS.wetlands), '*', 'wetlands ask for every field');
  const F = frame(origin), wkt = 'MULTIPOLYGON (((-95.1310 29.7895, -95.1300 29.7895, -95.1300 29.7905, -95.1310 29.7905, -95.1310 29.7895)), ((-95.1299 29.7905, -95.1290 29.7905, -95.1290 29.7915, -95.1299 29.7915, -95.1299 29.7905)))';
  const polys = API.wktPolys(wkt, F); assert.equal(polys.length, 2); assert.ok(polys[0][0].every(p => Math.abs(p[0]) < 800 && Math.abs(p[1]) < 800), 'in the parcel\'s feet');
  // two soils splitting the parcel down the middle (east and west of its centre line)
  const xs = ring.map(p => p[0]), mx = (Math.min(...xs) + Math.max(...xs)) / 2, half = (a, b) => [[[a, -900], [b, -900], [b, 900], [a, 900]]];
  const soils = [{ mukey: '1', name: 'Bernard-Urban land complex', rings: half(-900, mx) }, { mukey: '2', name: 'Verland-Urban land complex', rings: half(mx, 900) }];
  const sh = M.soilShares(ring, soils.map(x => ({ ...x, key: x.name }))), tot = [...sh.values()].reduce((a, b) => a + b, 0); assert.ok(Math.abs(tot - 100) < 0.5 && [...sh.values()].every(v => v > 20 && v < 80), 'the shares cover the parcel (' + [...sh.values()].map(v => v.toFixed(0)).join(' + ') + ')');
  const box = API.topoBox(ring), layers = { box: [box[0], box[2]], flood: [{ zone: 'AE', rings: [[[-900, -900], [-300, -900], [-300, -400], [-900, -400]]] }, { zone: 'X', rings: [[[-900, -900], [900, -900], [900, 900], [-900, 900]]] }], wetlands: [{ type: 'Freshwater Emergent Wetland', code: 'PEM1C', rings: [[[100, 100], [160, 100], [160, 160], [100, 160]]] }], soils, terrain: T, errors: {} };
  const head = { kicker: 'Site environmental', title: 'Elgin' }, pages = M.envMapPages({ head, foot: '', ring, origin, F, layers, soilInfo: [{ name: 'Bernard-Urban land complex', drainage: 'Somewhat poorly drained', hydrologic_group: 'D', small_commercial: 'Very limited' }], png: pngDataUrl });
  assert.equal(pages.length, 3, 'constraints, soils, and topography & slope'); const all = pages.join('');
  for (const t of ['Parcel outline', '1% annual chance (A zones)', 'Mapped wetlands (NWI)', 'Bernard-Urban land complex', 'Verland-Urban land complex', 'Somewhat poorly drained', 'Lidar contours', 'Slope on the parcel', 'data:image/png;base64,']) assert.ok(all.includes(t), 'the map pages show ' + t);
  assert.ok(!all.includes('0.2% annual chance'), 'zone X (minimal) is not drawn as a hazard');
  const gone = M.envMapPages({ head, foot: '', ring, origin, F, layers: { ...layers, wetlands: [], terrain: null, errors: { wetlands: 'Failed to execute query.', terrain: 'timed out' } }, png: pngDataUrl }).join('');
  assert.match(gone, /The wetlands map didn't load/); assert.match(gone, /a blank is not "none"/); assert.match(gone, /Detailed ground elevations didn't load/); }
// ---------- several parcels as one site (lib/reports/sitering.mjs): three real Waller County parcels that adjoin (OP-0046, 41119 Old
// Houston Hwy: 9.36 + 0.93 + 5.88 ac, outlines as the appraisal district draws them, with the slivers and overlaps between) ----------
{ const SR = await import('../lib/reports/sitering.mjs'), API = await import('../api/sitereport.js');
  const cards = JSON.parse(readFileSync(new URL('../build/projects/op-0046.parcels.json', import.meta.url), 'utf8')), recs = cards.map(API.toRecord);
  const S = SR.siteOutline(recs), ac = S.areaSf / 43560, sum = recs.reduce((t, r) => t + r.acres, 0);
  assert.equal(S.inSite.length, 3, 'every parcel picked is in the site'); assert.equal(S.left.length, 0); assert.equal(S.lots.length, 3, 'the three parcel lines, to draw inside the outline');
  assert.ok(Math.abs(ac / sum - 1) < 0.02, 'the merged outline measures the three parcels together (' + ac.toFixed(2) + ' ac against ' + sum.toFixed(2) + ' on the roll), not the first one alone');
  const F1 = frame(S.center), site = S.ring.map(F1.toFt), inR = (p, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > p[1]) !== (yj > p[1]) && p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi) c = !c; } return c; };
  for (const r of recs) { const ft = r.geom.slice(0, -1).map(F1.toFt), c = [ft.reduce((t, p) => t + p[0], 0) / ft.length, ft.reduce((t, p) => t + p[1], 0) / ft.length]; assert.ok(inR(c, site), 'parcel ' + r.id + ' lies inside the site outline'); }
  assert.match(SR.siteNote(S), /^The site is 3 parcels together, measured as one outline of 16\.\d\d acres\.$/);
  assert.equal(SR.siteNote(SR.siteOutline([recs[0]])), '', 'one parcel: nothing to say'); assert.equal(SR.siteOutline([recs[0]]).ring.length, recs[0].geom.length - 1, 'one parcel keeps its own outline, every point');
  // a parcel across a road (60 ft away) is joined, the road's strip counted in and said so; one a mile off is left out and named
  const mx = 1 / (364000 * Math.cos(30.057 * Math.PI / 180)), xs = recs.flatMap(r => r.geom.map(p => p[0])), ys = recs.flatMap(r => r.geom.map(p => p[1])), e = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const lot = (id, dx) => ({ ...recs[1], id, geom: [[e + dx * mx, y0], [e + (dx + 300) * mx, y0], [e + (dx + 300) * mx, y1], [e + dx * mx, y1], [e + dx * mx, y0]] });
  const S2 = SR.siteOutline([...recs, lot('ACROSS', 60), lot('FAR', 5400)]);
  assert.deepEqual(S2.left.map(r => r.id), ['FAR'], 'only the parcel a mile away is left out'); assert.equal(S2.inSite.length, 4); assert.ok(S2.gaps >= 1 && S2.areaSf > S.areaSf + 300 * 1000, 'the lot across the road is part of the site');
  assert.match(SR.siteNote(S2), /4 parcels together.*ground between them.*One parcel \(FAR\) of the 5 picked lies more than 200 ft from the rest and is not in this report/);
  // the reports: topography measured on the whole site (not parcel 1), the parcel lines drawn, the note on the page
  const ring3 = site, box = API.topoBox(ring3), sp = TR.gridSpec(box, { maxPts: TR.MAX_POINTS, minCell: 3, margin: 0 }), zz = [];
  for (let j = 0; j < sp.ny; j++) for (let i = 0; i < sp.nx; i++) zz.push(250 + 0.006 * (sp.x0 + i * sp.cell));
  const T3 = { ...sp, z: zz, source: 'USGS 3DEP', detail: '1 m lidar', resM: 1 }, inside = k => { let n = 0; for (let j = 0; j < sp.ny; j++) for (let i = 0; i < sp.nx; i++) if (inR([sp.x0 + i * sp.cell, sp.y0 + j * sp.cell], k)) n++; return n; };
  const th = TP.topoReport({ title: '3 parcels', terrain: T3, ring: ring3, origin: S.center, png: pngDataUrl, lots: S.lots.map(l => l.map(F1.toFt)), note: SR.siteNote(S) });
  assert.ok(th.includes(inside(ring3).toLocaleString('en-US') + '</') && inside(ring3) > 1.6 * inside(recs[0].geom.slice(0, -1).map(F1.toFt)), 'points counted over all three parcels');
  assert.equal((th.match(/stroke-dasharray="4 3"/g) || []).length, 3, 'three parcel lines inside the site'); assert.ok(th.includes('The site is 3 parcels together') && th.includes('dashed: the parcel lines inside it'));
  assert.ok(!TP.topoReport({ title: 'One', terrain: T3, ring: ring3, origin: S.center, png: pngDataUrl }).includes('dashed'), 'one parcel: as before');
  // the endpoint: all three in the Parcel Map; the Area Report measured from the middle of the site with its merged outline
  const pm = await API.buildHtml('parcel', { parcels: cards, center: cards[0].center || S.center, label: '3 parcels at 41119 Old Houston Hwy' });
  assert.ok(pm.includes('Parcel 3 of 3') && pm.includes('3 parcels at 41119 Old Houston Hwy') && pm.includes('10680'), 'the parcel map lists all three');
  const far = [-95.90, 30.09], ar = await API.buildHtml('area', { parcels: cards, center: far, label: '3 parcels' });
  assert.ok(ar.includes('Rings measured from ' + S.center[1].toFixed(5) + ', ' + S.center[0].toFixed(5)), 'rings from the middle of the site, not from the first pick'); assert.ok(ar.includes('The site is 3 parcels together') && ar.includes('measured from the middle of the site'));
  const one = await API.buildHtml('area', { parcels: [cards[0]], center: far, label: 'One' }); assert.ok(one.includes('Rings measured from ' + far[1].toFixed(5)) && !one.includes('parcels together'), 'one parcel: measured from where it was asked, no note'); }

// ---------- four real parcels on the Waller / Harris county line as the card hands them over (exported 2026-11-30): one with no
// street on the roll (", TX 77484"), one with no values, one with no acreage, counties written three ways ----------
{ const API = await import('../api/sitereport.js'), { siteLabel, streetOf } = await import('../lib/sitelabel.mjs'), B = await import('../api/building.js');
  const four = JSON.parse(readFileSync(new URL('./fixtures/real/waller-harris-line-4-parcels.json', import.meta.url), 'utf8'));
  assert.equal(streetOf(', TX 77484'), '', 'a state and ZIP is not a street'); assert.equal(streetOf('FM 362, TX 77484'), 'FM 362'); assert.equal(streetOf('0 FIELDS STORE RD, WALLER, TX 77484'), '0 FIELDS STORE RD');
  assert.equal(siteLabel(four), '4 parcels at FM 362', 'named from the first parcel that has a street, never "4 parcels at "'); assert.equal(siteLabel([four[0], four[3]]), '2 parcels near Waller'); assert.equal(siteLabel([four[0]]), '12675');
  assert.equal(siteLabel([{ propId: 'A', owner: 'ACME LLC' }, { propId: 'B', owner: 'ACME LLC' }]), '2 parcels · ACME LLC'); assert.equal(siteLabel([{ propId: 'A' }, { propId: 'B' }]), '2 parcels');
  assert.deepEqual(four.map(p => API.toRecord(p).situs), [null, 'FM 362', '0 FIELDS STORE RD', null]);
  const n = B.normalizeParcel({ SITUS_ADDR: ', TX 77484', PROP_ID: '12675' }, null); assert.equal(n.situs, null, 'the roll\'s ", TX 77484" is no address'); assert.equal(n.situsStreet, null);
  assert.equal(B.normalizeParcel({ SITUS_ADDR: 'FM 362, TX 77484' }, null).situsStreet, 'FM 362');
  const h = await API.buildHtml('parcel', { parcels: four, center: [-95.929, 30.078], label: '4 parcels at ' });
  assert.ok(h.includes('<title>Parcel map · 4 parcels</title>') || />4 parcels</.test(h), 'an old label with a dangling "at" is cleaned'); assert.ok(!/4 parcels at\s*</.test(h) && !h.includes(', TX 77484') && !h.includes('TX, 77484, TX'), 'no stray commas or doubled state and ZIP');
  assert.ok(h.includes('Waller County, Harris County, TX') && !h.includes('WALLER County') && !h.includes('Harris County, Harris'), 'each county once, in one spelling');
  assert.ok(h.includes('47.66*') && h.includes('145.67 ac total') && h.includes('No acreage on this record'), 'the parcel with no acreage is measured from its outline and counted in the total');
  assert.ok(h.includes('Parcel 3 has no appraised value on this record'), 'a parcel left out of the value totals is named');
  const badges = [...h.matchAll(/font-weight="600" fill="#fff" text-anchor="middle">(\d+)<\/text>/g)].map(m => +m[1]); assert.deepEqual(badges.slice(-4), [1, 2, 3, 4], 'each parcel\'s own page carries its own number (' + badges.join(',') + ')');
  const many = four.concat(four).concat(four).map((p, i) => ({ ...p, propId: 'P' + i })), hm = await API.buildHtml('parcel', { parcels: many, center: [-95.929, 30.078], label: '12 parcels' });
  assert.ok(hm.includes('Parcel map · parcels') && hm.includes('Parcel 12 of 12'), 'more than four parcels: the table has its own page'); }

console.log('sitereports ok');
