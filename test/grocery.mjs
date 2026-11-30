// A grocery anchor (an H-E-B) laid out with the typed editor on the real FM 362 site, and drawn by the plan set as ONE
// store: the H-E-B OFFER options (projects/heb-waller). Realistic data: the engine's own fuel-station plan for the
// 86-acre tract, edited the way the live app is (lib/siteedit.mjs), then checked with the app's quality check.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { applyEdits } from '../lib/siteedit.mjs';
import * as S from '../lib/siteplan.mjs';
import * as G from '../lib/guardrails.mjs';
import * as PD from '../lib/plandesign.mjs';
import * as BT from '../lib/btypes.mjs';
import { auditPlan } from '../lib/planaudit.mjs';
import { volumes } from '../lib/mcp/planset.mjs';
import { build } from '../projects/heb-waller/scripts/heb_site.mjs';

const base = JSON.parse(fs.readFileSync(new URL('../projects/heb-waller/data/base_plan_533ra1DVy14y.json', import.meta.url))).plan;
const lay = opt => { const r = applyEdits(base, build(opt), { newId: (() => { let i = 0; return () => 'g' + opt + (i++); })() }); return { r, plan: { ...base, elements: r.elements } }; };

for (const opt of ['A', 'B', 'C', 'D']) {
  const { r, plan } = lay(opt), els = plan.elements, a = auditPlan(G.effective(plan)), fails = a.items.filter(i => i.level === 'fail');
  assert.deepEqual(r.skipped, [], opt + ': every edit applied');
  assert.deepEqual(fails.map(i => i.text), [], opt + ': no quality-check failures');
  // the store
  const heb = els.find(e => e.name === 'H-E-B'); assert.ok(heb && Math.abs(S.elArea(heb) - 105000) < 50, opt + ': a 105,000 sf store');
  // 60° parking: the field is angled modules with their own one-way aisles, alternating direction
  const ang = els.filter(e => e.kind === 'parking' && S.stallAng(e) === 60); assert.ok(ang.length >= 9, opt + ': angled rows drawn (' + ang.length + ')');
  assert.ok(ang.some(e => e.flow === 1) && ang.some(e => e.flow === -1), opt + ': one-way aisles alternate');
  const m = S.metrics(plan); assert.ok(m.spaces >= 0.95 * 5 * 105, opt + ': about 5 a 1,000 sf for the store (' + m.spaces + ')');
  // the covered pickup: a canopy over the curbside stalls is a roof, not an overlap
  const can = els.find(e => e.name === 'H-E-B Curbside canopy'); assert.ok(can, opt + ': curbside canopy');
  assert.ok(!S.check(plan).some(i => /overlaps/.test(i.text) && /canopy/i.test(i.text)), opt + ': canopies over paving are not overlaps');
  // the pharmacy drive-thru: a 12 ft lane, not held to the fire-lane width
  const rx = els.find(e => e.name === 'Pharmacy drive-thru'); assert.equal(rx?.note, 'Drive-thru lane'); assert.equal(rx.width, 12);
  assert.ok(!a.items.some(i => i.area === 'fire' && i.level === 'fail'), opt + ': the drive-thru lane is no fire-lane failure');
  // trucks have their own way in to the truck court
  assert.ok(els.some(e => e.name === 'Truck court') && els.some(e => e.name === 'Truck route'), opt + ': truck court and route');
  if (opt === 'B' || opt === 'C') { const dt = els.filter(e => e.kind === 'drive' && e.note === 'Drive-thru lane' && e.path?.length === 4 && !e.wash); assert.equal(dt.length, 2, opt + ': both QSR pads have a drive-thru lane'); }
}

// the plan set draws the store as one grocery store, never tenant bays; the fuel store and car wash keep their own types
{ const { plan } = lay('A'), types = PD.buildingTypes(plan), g = types.find(t => t.grocery);
  assert.ok(g, 'the H-E-B is a grocery store type'); assert.equal(g.label, 'Grocery store'); assert.equal(g.occupancy, 'M'); assert.equal(g.sprinklered, true); assert.equal(g.floorH, 24);
  assert.equal(types.filter(t => t.grocery).length, 1, 'only the store: the H-E-B Fuel store and car wash are not groceries');
  assert.ok(types.some(t => t.wash), 'the car wash keeps its own type');
  const brief = PD.designBrief(g); assert.ok(/not tenant bays/.test(brief) && /pharmacy/i.test(brief) && /curbside/i.test(brief) && /dock doors/.test(brief), 'the brief asks for a grocery store');
  const d = PD.fallbackDesign(g), placed = PD.placeDesign(d, g);
  assert.deepEqual(placed.problems, [], 'the rule-based grocery plan passes the design checks'); assert.deepEqual(placed.unreachable, []);
  assert.ok(!d.rooms.some(r => r.type === 'tenant'), 'no tenant bays');
  for (const n of ['Receiving & backroom', 'Pharmacy & clinic', 'Curbside pickup staging', 'Walk-in coolers', 'Front end / checkouts']) assert.ok(d.rooms.some(r => r.name === n), 'room: ' + n);
  assert.equal(d.doors.filter(x => x.b === 'outside' && x.kind === 'overhead' && x.side === 'back').length, 3, 'three dock doors at the back');
  assert.ok(d.windows.some(w => w.room === 'rx' && w.side === 'right'), 'the pharmacy drive-thru window on the right side wall');
  for (const [W, D] of [[360, 250], [460, 278], [300, 200]]) { const t = { ...g, W, D, unitGsf: W * D, buildingGsf: W * D }; assert.deepEqual(PD.placeDesign(PD.fallbackDesign(t), t).problems, [], 'a ' + W + ' x ' + D + ' store'); }
}
// what counts as a grocery store
assert.ok(PD.isGrocery({ kind: 'building', use: 'retail', name: 'H-E-B', w: 420, d: 250 }));
assert.ok(PD.isGrocery({ kind: 'building', use: 'retail', name: 'Kroger Marketplace', w: 400, d: 300 }));
assert.ok(PD.isGrocery({ kind: 'building', use: 'retail', btype: 'grocery', w: 100, d: 100 }), 'marked a grocery by its type');
assert.ok(!PD.isGrocery({ kind: 'building', use: 'fuel', name: 'H-E-B Fuel store', w: 60, d: 50 }), 'a fuel store is not');
assert.ok(!PD.isGrocery({ kind: 'building', use: 'retail', name: 'H-E-B Express', w: 60, d: 50 }), 'too small for a full grocery');
assert.ok(!PD.isGrocery({ kind: 'building', use: 'retail', name: 'Building A', w: 420, d: 250 }), 'a big box without a grocer is not');
// the building type library knows a grocery anchor and reads it from words
{ const P = BT.presetOf('grocery'); assert.equal(P?.use, 'retail'); assert.equal(P.params.sf, 105000); assert.equal(P.params.ratio, 5); }

// a plan set over the storage limit is cut into volumes in sheet order, each under it
{ const sh = n => ({ number: 'X' + n, b: Buffer.alloc(n) }), list = [sh(5), sh(6), sh(4), sh(9), sh(2)], v = volumes(list, 12);
  assert.deepEqual(v.map(x => x.map(s => s.number)), [['X5'], ['X6', 'X4'], ['X9'], ['X2']], 'volumes in order under 85% of the limit');
  assert.equal(volumes([sh(30)], 12).length, 1, 'a sheet bigger than the limit goes alone');
  assert.deepEqual(volumes([], 12), []); }

// Option D: the proposed thoroughfare (a 100 ft ROW traced from the 61 + 25 acre plan) through the site, the store at its
// corner with FM 362; the 90° fallback the live app takes before the editor changes are deployed passes too
{ const { plan } = lay('D'), rd = plan.elements.find(e => e.name === 'Proposed thoroughfare (100 ft ROW)');
  assert.ok(rd && rd.width === 64 && rd.path.length > 20, 'the thoroughfare is drawn along its arc');
  const ring = plan.ring; assert.ok(rd.path.slice(1).every(p => S.inRing(p, ring)), 'the road stays on the site past FM 362');
  const rL = applyEdits(base, build('D', { legacy: true }), {}), pL = { ...base, elements: rL.elements };
  assert.deepEqual(rL.skipped, []); assert.deepEqual(auditPlan(G.effective(pL)).items.filter(i => i.level === 'fail').map(i => i.text), [], 'the 90° fallback has no failures');
  assert.ok(!pL.elements.some(e => S.stallAng(e)) && !pL.elements.some(e => e.name === 'H-E-B Curbside canopy'), 'the fallback uses only what the live editor takes'); }

console.log('grocery ok');
