// Use zones drawn on a site (Draw area › Use zone; plan_edit typed add kind usezone): each zone laid out with its own
// use, nothing built in open space, a zone behind the street zones reached up an access strip, a zone a proposed road
// crosses laid out on both sides, and the zones kept on the plan through a layout.
import assert from 'node:assert/strict';
import * as S from '../lib/siteplan.mjs';
import * as T from '../lib/sitetools.mjs';
import * as ZN from '../lib/sitezones.mjs';
import { applyEdits } from '../lib/siteedit.mjs';
import { planSVG } from '../lib/sitesheet.mjs';
import { layoutOptions } from '../lib/sitelayout.mjs';
import { runPlan } from '../lib/layoutrun.mjs';
import { sampleProject } from '../scripts/sample-project.mjs';

const built = o => o.elements.filter(e => e.kind === 'building');
const near = (p, r) => r.some((a, k) => S.segDist(p, a, r[(k + 1) % r.length]) < 1), inZone = (b, z) => S.outline(b).every(p => S.inRing(p, S.shapeOf(z)) || near(p, S.shapeOf(z)));
const bad = (plan, o) => S.check({ ...plan, program: o.program, elements: o.elements }).filter(i => i.level === 'bad').map(i => i.text);

// an irregular 26-acre site on its street (a jog in the back line, a skewed side), zones drawn a little past the lot line
const plan = { origin: [-95.93, 30.09], ring: [[0, 0], [1150, 0], [1210, 640], [820, 640], [820, 1000], [0, 1000]], front: 0, streets: [0], setbacks: { front: 25, side: 10, rear: 20 }, elements: [] };
assert.equal(T.areaError(plan, [[-10, -10], [1170, -10], [1180, 380], [-10, 380]], 'usezone'), '', 'a zone may run a little past the lot line');
const shops = T.areaPiece(plan, 'usezone', [[-10, -10], [1170, -10], [1185, 380], [-10, 380]], 'z1', 'retail'); plan.elements.push(shops);
const apts = T.areaPiece(plan, 'usezone', [[0, 380], [820, 380], [820, 1010], [0, 1010]], 'z2', 'multifamily'); plan.elements.push(apts);
const park = T.areaPiece(plan, 'usezone', [[820, 380], [1220, 380], [1220, 650], [820, 650]], 'z3', 'open'); plan.elements.push(park);
assert.equal(shops.kind, 'usezone'); assert.equal(shops.use, 'retail'); assert.equal(shops.name, 'Retail / shops zone'); assert.ok(shops.pinned);
assert.deepEqual(bad(plan, { elements: plan.elements }), [], 'zones alone raise no problems');

const out = layoutOptions(plan, { use: 'retail', gfa: 60000 }, { keepout: plan.elements.slice(), count: 2 });
assert.ok(out.length, 'laid out'); const o = out[0];
assert.ok(/use zones drawn on the site/.test(o.notes[0]), o.notes[0]);
const B = built(o), R = B.filter(b => b.use === 'retail'), M = B.filter(b => b.use === 'multifamily');
assert.ok(R.length && M.length, 'shops and apartments both laid out: ' + B.map(b => b.use).join(','));
assert.ok(R.every(b => inZone(b, shops)), 'the shops in their zone'); assert.ok(B.filter(b => b.use !== 'retail').every(b => inZone(b, apts)), 'the apartments (and their clubhouse) in theirs');
assert.ok(!o.elements.some(e => ['building', 'parking', 'drive'].includes(e.kind) && S.rectsOverlap({ poly: S.outline(e) }, { poly: S.shapeOf(park) }, 2) && !S.outline(e).every(p => S.inRing(p, S.shapeOf(shops)))), 'nothing built in the open space');
assert.ok(o.elements.some(e => e.kind === 'green' && /open space/i.test(e.note || '')), 'the open space zone is landscape');
// the apartments have no street frontage: their entry drive runs up an access strip across the shops' zone from the street
assert.ok(o.notes.some(n => /access strip/.test(n)), 'says how the zone behind is reached');
{ const ys = e => S.shapeOf(e).map(p => p[1]); assert.ok(o.elements.some(e => e.kind === 'drive' && Math.min(...ys(e)) < 30 && Math.max(...ys(e)) > 380), 'an entry drive from the street up the strip to the apartments: ' + o.elements.filter(e => e.kind === 'drive').map(e => e.name + ' ' + Math.round(Math.min(...ys(e))) + '-' + Math.round(Math.max(...ys(e)))).join(', ')); }
const sixty = S.metrics({ ...plan, program: o.program, elements: o.elements }); assert.ok(sixty.units > 100, 'apartments counted: ' + sixty.units);
assert.ok(Math.abs(R.reduce((t, b) => t + S.gfaOf(b), 0) - 60000) < 6000, 'the shops as asked');
assert.deepEqual(bad(plan, o).filter(t => /zone|outside the lot|overlaps/.test(t)), [], 'no problems from the zones: ' + bad(plan, o).join('; '));
// the zones stay on the plan (pinned) for the next layout, and are named on it
for (const z of [shops, apts, park]) assert.ok(o.elements.some(e => e.id === z.id && e.kind === 'usezone'), 'zone kept');
assert.ok(o.zones.some(z => z.use === 'multifamily' && z.drawn));
// drawn: tinted on the map and the sheet
const P = { ...plan, ...o }; assert.ok(S.planFeatures({ ...plan, elements: plan.elements }, null).features.some(f => f.properties.k === 'usezone' && f.properties.zu === 'retail'));
assert.ok(/stroke-dasharray="9 5"/.test(planSVG(P, { px: 800 }).svg), 'zones drawn on the sheet');
// a zone's own size: 120 apartments asked on the zone
const sized = layoutOptions(plan, null, { keepout: plan.elements.map(e => e.id === 'z2' ? { ...e, units: 120 } : e), count: 1 })[0];
const u = S.metrics({ ...plan, program: sized.program, elements: sized.elements }).units; assert.ok(u >= 100 && u <= 135, '120 asked on the zone: ' + u);

// a proposed road through a zone: the zone laid out on both sides with the road as their street, nothing on the road
{ const p2 = { ...plan, ring: [[0, 0], [1200, 0], [1200, 1000], [0, 1000]], elements: [] };
  const road = T.linePiece(p2, 'road', [[600, -40], [600, 1040]], 'r1');
  const all = T.areaPiece(p2, 'usezone', [[0, 0], [1200, 0], [1200, 1000], [0, 1000]], 'za', 'industrial');
  const o2 = layoutOptions(p2, null, { keepout: [road, all], count: 1 })[0]; assert.ok(o2, 'laid out');
  const W = built(o2).filter(b => b.use === 'industrial'); assert.ok(W.some(b => b.x < 560) && W.some(b => b.x > 640), 'warehouses both sides of the road');
  assert.ok(!o2.elements.some(e => ['building', 'parking'].includes(e.kind) && S.rectsOverlap({ poly: S.outline(e) }, { poly: road.poly }, 0)), 'nothing on the road'); }

// agents: a typed add of a zone by its outline (sheet feet), with its use
{ const r = applyEdits({ ...plan, elements: [] }, [{ action: 'add', kind: 'usezone', outline: [[0, 0], [600, 0], [600, 400], [0, 400]], use: 'townhomes', units: 40 }], {});
  assert.deepEqual(r.skipped, []); const z = r.elements.find(e => e.kind === 'usezone'); assert.ok(z && z.use === 'townhomes' && z.units === 40 && z.pinned, JSON.stringify(z)); }

// a plan with no zones lays out as before
{ const p3 = { ...plan, elements: [] }, a = layoutOptions(p3, { use: 'retail', gfa: 60000 }, { count: 1 })[0]; assert.ok(!/use zones/.test(a.notes[0] || '')); }
assert.equal(ZN.zoneProgram({ use: 'multifamily', units: 300, floors: 4 }, 'multifamily', 0.5).units, 150, 'a program shared across its zones by area');
// the app's own run (Build Layouts: the validated, replayable run) on the sample Waller site with no front set, split
// along its street into shops and apartments: every option passes the independent check (the zones' own layouts once
// carried their piece's street edge and recipe onto the site, and failed it)
{ const p = (await sampleProject()).plans[0], R = p.ring, mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; p.elements = []; p.front = null;
  const mL = mid(R[4], R[0]), mR = mid(R[3], R[1]);
  p.elements = [T.areaPiece(p, 'usezone', [R[0], R[1], mR, mL], 'za', 'retail'), T.areaPiece(p, 'usezone', [mL, mR, R[2], R[3], R[4]], 'zb', 'multifamily')];
  const r = runPlan(p, { use: 'retail' }, { count: 3, keepout: p.elements }, { ask: '' });
  assert.equal(r.outcome, 'feasible', JSON.stringify(r.options.map(o => o.check.failed)));
  assert.ok(r.options.every(o => o.check.status === 'pass')); assert.ok(r.options.every(o => !o.recipe), 'no zone’s own recipe on the site');
  const u = new Set(r.options[0].elements.filter(e => e.kind === 'building').map(e => e.use)); assert.ok(u.has('retail') && u.has('multifamily')); }
console.log('use zones ok');
