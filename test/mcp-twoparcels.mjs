// The MCP site plan tools on two adjoining parcels planned as one site: 2314 Brazeal Street, Waller (Waller CAD 10784,
// about 1.0 ac with 118 ft on Brazeal St, and 268126, about 0.37 ac behind it with no street of its own; together an L
// of about 1.38 ac). The fixture holds the two outlines as the county layer gives them and the road lines beside them
// (test/fixtures/real/brazeal-two-parcels.json). Three defects found on this site on Dec 15, 2026:
//   1. site_plan with both APNs asked whether to use the "landlocked" parcel, then laid the site out parcel by parcel
//      (NOT READY: the entry outside the lot, a drive cut off), while the same ground as one outline passed. And an
//      outline with the county's rounded points along the frontage (118 ft as three pieces) had a front of 57 ft; in
//      layout_run, access from "edge 0" failed where access from all three pieces passed.
//   2. a request nothing fits answered "Nothing fits that request on this site. [object Object]".
//   3. two 12,000 sf apartment buildings of a 24-unit plan were each labelled "11 units".
// Every outside service is stood in for (the county layer, the road lines, the city limits, the AI): no network.
import assert from 'node:assert/strict';
import fs from 'node:fs';
delete process.env.OPENAI_API_KEY; delete process.env.ANTHROPIC_API_KEY;
const SP = await import('../lib/siteplan.mjs'), T = await import('../lib/mcp/siteplan.mjs'), LR = await import('../lib/mcp/layoutrun.mjs'), PL = await import('../lib/mcp/plans.mjs'), ST = await import('../lib/mcp/store.mjs');
const { planSVG } = await import('../lib/sitesheet.mjs'), TOOLS = await import('../lib/sitetools.mjs');
const { PDFDocument } = await import('pdf-lib');
const FX = JSON.parse(fs.readFileSync(new URL('./fixtures/real/brazeal-two-parcels.json', import.meta.url)));

const J = d => new Response(JSON.stringify(d), { status: 200, headers: { 'Content-Type': 'application/json' } });
globalThis.fetch = async (u0) => { const u = new URL(String(u0));
  if (u.host === 'tigerweb.geo.census.gov' && u.pathname.endsWith('/Transportation/MapServer')) return J({ layers: [{ id: 2, name: 'Primary Roads' }, { id: 4, name: 'Secondary Roads' }, { id: 8, name: 'Local Roads' }] });
  if (u.host === 'tigerweb.geo.census.gov' && /\/Transportation\/MapServer\/8\/query/.test(u.pathname)) return J({ features: FX.roads.map(r => ({ attributes: { NAME: r.name }, geometry: { paths: [r.coords] } })) });
  if (u.host === 'tigerweb.geo.census.gov' && /Places_CouSub_ConCity_SubMCD\/MapServer\/4\/query/.test(u.pathname)) return J({ features: [{ attributes: { BASENAME: 'Waller', NAME: 'Waller city' } }] }); // (the site is inside the City of Waller)
  if (u.host === 'tigerweb.geo.census.gov') return J({ features: [] });
  if (/WallerCADWebService/.test(u.pathname)) { const m = /prop_id(?:_text)? = '?(\d+)'?/.exec(u.searchParams.get('where') || ''), p = m && FX.parcels.find(q => q.key === m[1]); return J({ features: p ? [{ attributes: p.attributes, geometry: { rings: p.geometry.coordinates } }] : [] }); }
  return new Response('not here', { status: 404 }); };
T.hooks.render = async (html, { title }) => { const d = await PDFDocument.create(); d.setTitle(title); d.addPage(); return Buffer.from(await d.save()); };
T.hooks.snapshots = async svgs => svgs.map(() => 'data:image/jpeg;base64,AAAA');
// The AI stood in for, behaving as it did: shown a landlocked parcel it asks which parcels to use; it reads the request's
// numbers, and `extra` is what it added of its own (36 walk-ups read as 3 buildings).
const ai = { calls: [], extra: {} };
T.hooks.ai = async b => { ai.calls.push(b);
  if (b.mode === 'strategy') return { status: 200, model: 'stub', body: { pick: 0, why: '', strategies: [{ name: 'Buildings round a court', settings: {} }] } };
  if (b.mode === 'review') return { status: 200, model: 'stub', body: { reviews: b.options.map((x, i) => ({ option: i, score: 80 - i, verdict: 'Works.', strengths: [], problems: [] })), ranking: b.options.map((_, i) => i), revise: false, program: null, params: null, why: '', summary: 'ok' } };
  const land = (b.site.parcels || []).some(p => p.landlocked);
  return { status: 200, model: 'stub', body: { program: { ...SP.guessProgram(b.prompt), ...ai.extra }, setbacks: {}, summary: '', assumptions: [], ...(land ? { questions: ['Should the apartments use both the 1-acre parcel fronting a street and the 0.37-acre landlocked parcel, or only the street-fronting parcel?'] } : {}) } }; };
const APNS = { apns: ['10784', '268126'], county: 'Waller' };
const run = async args => { ai.calls.length = 0; const r = await T.sitePlanTool({ effort: 'medium', ...args }); return typeof r === 'string' ? { text: r, r } : { text: r.content[0].text, r }; };
const ready = (text, what) => { assert.match(text, /Quality check: READY( WITH NOTES)? \(0 failed/, what + ': the quality check passes:\n' + text.split('\n').filter(l => /Quality check|✗|^\| /.test(l)).join('\n'));
  assert.match(text, /✓ access: One way in, from the street/, what); assert.match(text, /✓ access: Every drive is reached from the entry/, what); assert.doesNotMatch(text.split('## Quality check')[1].split('\n\n')[0], /✗ /, what + ': nothing failed'); };
const unitsOf = text => +(/· ([\d,]+) units \(/.exec(text.split('## Picked')[1] || '') || [])[1];

// ---------- 1. two APNs that touch are one site ----------
{ const recs = (await T.parcelsFor(APNS)).recs; assert.equal(recs.length, 2); assert.ok(Math.abs(recs[0].acres - 1.0) < 0.03 && Math.abs(recs[1].acres - 0.37) < 0.03, 'the two parcels: ' + recs.map(r => r.acres));
  const { plan, joined, acres } = await T.planFor(recs, FX.roads, '');
  assert.equal(joined, true, 'the parcels touch: one piece of land'); assert.ok(Math.abs(acres - 1.38) < 0.02, 'about 1.38 acres merged: ' + acres.toFixed(3));
  assert.equal(plan.ring.length, 6, 'an L of six sides'); assert.ok(Math.abs(SP.edgeLen(plan.ring, plan.front) - 118) < 2, 'the whole 118 ft frontage is the front'); assert.equal(plan.streetNames[plan.front], 'Brazeal St');
  // the same two parcels 60 ft apart don't touch: joined across the gap, and the parcel-by-parcel reading stays
  const k = 60 / (364567 * Math.cos(30.0669 * Math.PI / 180)), far = { ...recs[1], geometry: { type: 'Polygon', coordinates: [recs[1].geometry.coordinates[0].map(([x, y]) => [x + k, y])] } };
  assert.equal((await T.planFor([recs[0], far], FX.roads, '')).joined, false, 'parcels with a gap between them are not one piece'); }
let viaApns;
{ const { text, r } = await run({ ...APNS, request: FX.ask }); viaApns = text;
  assert.ok(!r.questions, 'no question about the parcel behind: it is reached through the one in front'); assert.doesNotMatch(text, /the planner asks|landlocked/i);
  assert.match(text, /front 118 ft on Brazeal St; 2 parcels merged/); assert.match(text, /The 2 parcels touch, so they are planned as one site/); assert.doesNotMatch(text, /Parcel by parcel|parcel by parcel:/, 'not laid out parcel by parcel');
  ready(text, 'two APNs'); assert.equal(unitsOf(text), 24, 'all 24 units'); assert.match(text, /inside the city limits of Waller/);
  const prog = ai.calls.filter(b => !b.mode); assert.equal(prog.length, 1); assert.ok(ai.calls.every(b => !b.site?.parcels), 'the AI is shown one site, not two parcels to choose between');
  assert.ok(ai.calls.some(b => b.mode === 'review'), 'and reviews the layouts as on any site'); }
// the same ground given as one outline: the same site, the same result
{ const { text } = await run({ geojson: FX.merged, request: FX.ask }); ready(text, 'one outline'); assert.equal(unitsOf(text), unitsOf(viaApns), 'the merged parcels fit what the outline fits');
  const q = t => /Quality check: (READY[ A-Z]*) \(/.exec(t)[1]; assert.equal(q(viaApns), q(text), 'the same quality as the one outline'); }
// answers that say "both parcels, merged as one site" (as the agents answered) are still one site, not a program per parcel
{ assert.ok(SP.guessProgram(FX.ask + ' Answers: use both parcels, merged as one site').parcels?.length, 'the words alone read as a program on "both parcels"');
  const { text } = await run({ ...APNS, request: FX.ask, answers: 'use both parcels, merged as one site' }); assert.doesNotMatch(text, /Parcel by parcel/); ready(text, 'answered: merged'); assert.equal(unitsOf(text), 24); }
// laying each parcel out on its own is still there when asked for: per_parcel, or a request that names a parcel
{ assert.equal(T.namesParcels(FX.ask), false); assert.equal(T.namesParcels('24 apartments across both parcels'), false); assert.equal(T.namesParcels('shops on the parcels, merged as one site'), false);
  assert.equal(T.namesParcels('45,000 sf of retail with 3 pads on the 5.88 acre parcel, a flex building on the corner parcel'), true); assert.equal(T.namesParcels('a pad building on each parcel'), true);
  const { text, r } = await run({ ...APNS, request: FX.ask, per_parcel: true, effort: 'low' });
  if (r.questions) assert.match(text, /no street of its own/, 'asked about, the parcel behind is not called landlocked'); else assert.match(text, /Laid out parcel by parcel/);
  const shown = ai.calls.find(b => !b.mode)?.site?.parcels; assert.equal(shown?.length, 2, 'per_parcel: the AI sees the parcels'); assert.ok(shown.every(p => !p.landlocked), 'neither called landlocked: they adjoin'); assert.match(shown[1].fronts, /adjoins the other parcel/); }

// ---------- 1b. a frontage the outline draws in pieces is one edge ----------
// the same L from the county's points rounded to five places: the 118 ft frontage as three pieces (57, 32 and 29 ft), the
// middle one a foot or two out of line; and two such points on the north side
const ROUNDED = [[-95.92586, 30.06643], [-95.92568, 30.06643], [-95.92558, 30.06644], [-95.92549, 30.06644], [-95.92549, 30.06696], [-95.9252, 30.06696], [-95.92522, 30.06746], [-95.92549, 30.06746], [-95.92558, 30.06745], [-95.92568, 30.06745], [-95.92586, 30.06745], [-95.92586, 30.06643]];
{ const b = SP.boundaryFrom({ type: 'Polygon', coordinates: [ROUNDED] }), piece = SP.edgeLen(b.ring, 0); assert.ok(piece > 50 && piece < 62, 'the first piece of the frontage: ' + piece.toFixed(1) + ' ft');
  assert.deepEqual(SP.straightRun(b.ring, 0), [0, 1, 2], 'the three pieces are one side'); assert.deepEqual(SP.straightRun(b.ring, 1), [0, 1, 2]); assert.deepEqual(SP.straightRun(b.ring, 3), [3], 'the side line is its own side');
  const st = SP.straighten(b.ring); assert.ok(st.ring.length < b.ring.length && st.ring.length >= 6); assert.ok(Math.abs(SP.edgeLen(st.ring, st.edge[0]) - 117) < 2, 'straightened: one 117 ft frontage'); assert.equal(st.edge[0], st.edge[1]); assert.equal(st.edge[1], st.edge[2]); assert.notEqual(st.edge[2], st.edge[3]);
  assert.ok(Math.abs(SP.ringArea(st.ring) - SP.ringArea(b.ring)) < 0.01 * SP.ringArea(b.ring), 'the same land, to 1%');
  // real corners and jogs stay: a square, and a 10 ft jog in a frontage
  const sq = [[0, 0], [200, 0], [200, 200], [0, 200]]; assert.deepEqual(SP.straighten(sq).ring, sq); assert.deepEqual(SP.straightRun(sq, 0), [0]);
  const jog = [[0, 0], [100, 0], [100, 10], [200, 10], [200, 200], [0, 200]]; assert.equal(SP.straighten(jog).ring.length, 6, 'a 10 ft jog is kept'); assert.deepEqual(SP.straightRun(jog, 0), [0]);
  // site_plan: the front is the whole frontage
  const { plan } = await T.planFor([{ label: 'Drawn', geometry: { type: 'Polygon', coordinates: [ROUNDED] } }], FX.roads, ''); assert.ok(Math.abs(SP.edgeLen(plan.ring, plan.front) - 117) < 2, 'site_plan fronts the whole 117 ft, not one piece: ' + SP.edgeLen(plan.ring, plan.front).toFixed(1));
  const { text } = await run({ geojson: { type: 'Polygon', coordinates: [ROUNDED] }, request: FX.ask, effort: 'low' }); assert.match(text, /front 117 ft on Brazeal St/); ready(text, 'rounded outline'); assert.equal(unitsOf(text), 24);
  // layout_run: access allowed "from edge 0" is access from the frontage, as when all three pieces are named
  const lr = async access => { const r = await LR.layoutRunTool({ geojson: { type: 'Polygon', coordinates: [ROUNDED] }, request: '24 garden apartments in 3-story breezeway buildings, parking at 2 per unit', front_edge: 0, access_edges: access }); return JSON.parse(r.content[1].resource.text); };
  const one = await lr([0]), all = await lr([0, 1, 2]), st0 = rec => rec.options.map(o => o.name + ' ' + o.validation.status + ' ' + o.validation.failed.join(','));
  assert.equal(one.outcome, 'feasible'); assert.ok(one.options.length >= 2);
  for (const o of one.options) for (const id of ['site.containment', 'access.entrance', 'access.connectivity', 'access.buildings']) assert.equal(o.validation.checks.find(c => c.id === id).status, 'pass', o.name + ': ' + id + ' with access from edge 0');
  assert.deepEqual(st0(one).sort(), st0(all).sort(), 'edge 0 and edges 0, 1, 2 are the same frontage: the same layouts pass'); }

// ---------- 2. nothing fits: why, in words ----------
{ ai.extra = { buildings: 3 }; // (the AI read "3-story walk-up buildings" as three buildings; under Waller's rules three don't fit)
  const { text } = await run({ geojson: FX.merged, request: '36 garden apartments in 3-story walk-up buildings, surface parking, one entry from Brazeal Street on the south side, detention pond on the low northwest side' }); ai.extra = {};
  assert.doesNotMatch(text, /\[object Object\]|undefined|NaN/, 'no object put in as text'); assert.match(text, /Read as: Multifamily · 36 units · 3 stories · 3 buildings/);
  assert.match(text, /Nothing fits that request on this site\. For walk-up apartments, the land inside the setbacks is 1\.\d+ ac, about 1\d\d ft across at its narrowest, and .*(left no room for|fit) a building with its parking, drives and stormwater\. A bigger or wider site, fewer homes or less floor area, structured parking or another building type would fit\./);
  const most = /The most that did fit in a quick try: (\d+) units, ([\d,]+) sf in (\d+) buildings? with (\d+) parking spaces \((\d+) needed\)\. Ask for that, without a set number of buildings, to see it laid out\./.exec(text);
  assert.ok(most, 'and the most that does fit:\n' + text.split('\n').slice(4, 10).join('\n')); assert.ok(+most[1] >= 12 && +most[1] < 36 && +most[4] >= +most[5], 'fewer than asked, parked: ' + most[0]);
  assert.match(text, /Laid out under the City of Waller planning guardrails: .*parking 2\.1 a home/, 'and the rules it was held to');
  // the words on their own
  assert.match(T.noFitWhy([{ msg: 'The program needs at least 150,000 sf of building footprint; the land inside the setbacks is 48,239 sf.' }], 1.38), /^The program needs at least 150,000 sf/);
  assert.match(T.noFitWhy(['No layout found for garden apartments on this site: the land inside the setbacks is 1.10 ac.'], 1.38), /^For garden apartments, the land inside the setbacks is 1\.10 ac\.$/);
  for (const p of [null, [], [{}], [{ msg: '' }], [{ title: 'x', tip: 'y' }]]) { const w = T.noFitWhy(p, 1.38); assert.equal(typeof w, 'string'); assert.match(w, /^The layout engine found no arrangement .* on 1\.38 acres\. A bigger or wider site/); } }

// ---------- 3. each building's units add up to the plan's ----------
// two 12,000 sf three-story buildings of a 24-unit plan, drawn on the merged site without a count of their own (as the
// engine's own layouts leave them): 12 and 12, not 11 and 11 (each one's floor area alone: 12,000 × 85% ÷ 900 = 11.3)
{ const { plan: site } = await T.planFor((await T.parcelsFor(APNS)).recs, FX.roads, '');
  const bld = (id, n, y) => ({ id, kind: 'building', use: 'multifamily', name: 'Apt Bldg ' + n, x: -28, y, w: 80, d: 50, floors: 3 });
  const plan = { ...site, program: { use: 'multifamily', units: 24, floors: 3, perUnit: 2 }, elements: [bld('b1', 1, -120), bld('b2', 2, 60)] }, m = SP.metrics(plan), by = SP.unitsByBuilding(plan);
  assert.equal(m.units, 24, 'the plan’s total'); assert.equal(Math.round(m.gfa), 24000); assert.deepEqual(plan.elements.map(e => by.get(e)), [12, 12]);
  const sizes = plan.elements.map(e => SP.labelOf(e, plan.program, 0, by.get(e)).size); assert.deepEqual(sizes, ['12 units · 12,000 sf · 3 fl', '12 units · 12,000 sf · 3 fl']);
  const sum = l => l.reduce((s, t) => s + +/^(\d+) units/.exec(t)[1], 0); assert.equal(sum(sizes), m.units, 'the labels add up to the total');
  // the drawing (the sheet and the picture the agent is shown), the map's labels, the DXF, the list and the GeoJSON
  const { svg } = planSVG(plan, { px: 1000 }), txt = svg.replace(/<[^>]+>/g, ' '); assert.equal((txt.match(/12 UNITS · 12,000 SF · 3 FL/g) || []).length, 2, 'the sheet labels each building 12 units'); assert.doesNotMatch(txt, /11 UNITS/);
  const labels = SP.planFeatures(plan).features.filter(f => /UNITS|units/.test(f.properties?.t || '')).map(f => f.properties.t); assert.equal(labels.length, 2); for (const t of labels) assert.match(t, /12 units · 12,000 sf · 3 fl/);
  assert.equal((SP.toDXF(plan).match(/12 UNITS - 12,000 SF - 3 FL/g) || []).length, 2, "the DXF too");
  for (const e of plan.elements) assert.match(TOOLS.itemSub(e, plan), /12 units/, 'the pieces list');
  assert.deepEqual(T.layoutGeoJSON(plan).features.filter(f => f.properties.kind === 'building').map(f => f.properties.units), [12, 12]);
  // plan_numbers on the saved plan: 24 units, and 24 by use
  const mem = ST.memoryStore(); ST.hooks.store = mem; await ST.putJSON(mem, 'plans/brazealtest01.json', { v: 1, id: 'brazealtest01', plan, layout: 'Two buildings', request: FX.ask, label: '2314 Brazeal Street', facts: [], checks: [], alts: [], notes: [] });
  const nums = (await PL.planNumbersTool({ plan_id: 'brazealtest01' })).content[0].text; ST.hooks.store = null;
  assert.match(nums, /Units: 24 \(/); assert.match(nums, /- Multifamily[^\n]*: 2 buildings, 24,000 sf, 24 units/, nums.split('\n').filter(l => /^- /.test(l)).join('\n'));
  // uneven buildings share the odd units by floor area; a building with its own count keeps it; other uses have none
  const odd = { ...plan, program: { use: 'multifamily', units: 25, floors: 3 }, elements: [{ ...bld('b1', 1, -120), w: 90 }, bld('b2', 2, 60)] }, ob = SP.unitsByBuilding(odd); assert.equal(SP.metrics(odd).units, [...ob.values()].reduce((a, c) => a + c, 0)); assert.ok(ob.get(odd.elements[0]) > ob.get(odd.elements[1]));
  const own = { ...plan, elements: [{ ...bld('b1', 1, -120), units: 10 }, bld('b2', 2, 60)] }, wb = SP.unitsByBuilding(own); assert.equal(wb.get(own.elements[0]), 10); assert.equal(SP.metrics(own).units, 10 + wb.get(own.elements[1]));
  assert.equal(SP.unitsByBuilding({ ...plan, program: { use: 'retail', gfa: 24000 }, elements: plan.elements.map(e => ({ ...e, use: 'retail' })) }).size, 0); }

T.hooks.ai = null; T.hooks.render = null; T.hooks.snapshots = null;
console.log('mcp-twoparcels ok: two touching parcels are one site (24 units, ready), a frontage in pieces is one edge, nothing-fits says why, building labels add up to the plan');
process.exit(0); // (the tool's time-limit timers would keep the process a while longer)
