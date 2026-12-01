// A grocery anchor (an H-E-B) laid out with the typed editor on the real FM 362 site, and drawn by the plan set as ONE
// store: the H-E-B OFFER options (projects/heb-waller). Realistic data: the engine's own fuel-station plan for the
// 86-acre tract, edited the way the live app is (lib/siteedit.mjs), then checked with the app's quality check.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { applyEdits, sheetFrame } from '../lib/siteedit.mjs';
import * as S from '../lib/siteplan.mjs';
import * as G from '../lib/guardrails.mjs';
import * as PD from '../lib/plandesign.mjs';
import * as BT from '../lib/btypes.mjs';
import { auditPlan } from '../lib/planaudit.mjs';
import { volumes } from '../lib/mcp/planset.mjs';
import { build } from '../projects/heb-waller/scripts/heb_site.mjs';
import * as PS from '../lib/planset.mjs';
import { fixtureKind } from '../lib/sheets/grocery.mjs';

const base = JSON.parse(fs.readFileSync(new URL('../projects/heb-waller/data/base_plan_533ra1DVy14y.json', import.meta.url))).plan;
const lay = opt => { const r = applyEdits(base, build(opt), { newId: (() => { let i = 0; return () => 'g' + opt + (i++); })() }); return { r, plan: { ...base, elements: r.elements } }; };

for (const opt of ['A', 'B', 'C', 'D']) {
  const { r, plan } = lay(opt), els = plan.elements, a = auditPlan(G.effective(plan)), fails = a.items.filter(i => i.level === 'fail');
  assert.deepEqual(r.skipped, [], opt + ': every edit applied');
  assert.deepEqual(fails.map(i => i.text), [], opt + ': no quality-check failures');
  // the store
  const heb = els.find(e => e.name === 'H-E-B'); assert.ok(heb && Math.abs(S.elArea(heb) - 105000) < 50, opt + ': a 105,000 sf store');
  // 60° parking: the field is angled modules with their own one-way aisles, alternating direction
  const ang = els.filter(e => e.kind === 'parking' && S.stallAng(e) === 60); assert.ok(ang.length >= 8, opt + ': angled rows drawn (' + ang.length + ')');
  assert.ok(ang.some(e => e.flow === 1) && ang.some(e => e.flow === -1), opt + ': one-way aisles alternate');
  const m = S.metrics(plan); assert.ok(m.spaces >= m.required, opt + ': parked to the Waller count (' + m.spaces + ' of ' + m.required + ')');
  // the covered pickup: a canopy over the curbside stalls is a roof, not an overlap
  const can = els.find(e => e.name === 'H-E-B Curbside canopy'); assert.ok(can, opt + ': curbside canopy');
  assert.ok(!S.check(plan).some(i => /overlaps/.test(i.text) && /canopy/i.test(i.text)), opt + ': canopies over paving are not overlaps');
  // the pharmacy drive-thru: a 12 ft lane, not held to the fire-lane width
  const rx = els.find(e => e.name === 'Pharmacy drive-thru'); assert.equal(rx?.note, 'Drive-thru lane'); assert.equal(rx.width, 12);
  assert.ok(!a.items.some(i => i.area === 'fire' && i.level === 'fail'), opt + ': the drive-thru lane is no fire-lane failure');
  // trucks have their own way in to the truck court
  assert.ok(els.some(e => e.name === 'Truck court') && els.some(e => /^(Truck route|North drive and truck entrance)$/.test(e.name || '')), opt + ': truck court and route');
  // accessible stalls where the H-E-B sites have them: all of them placed, in the rows marked beside the entrance walks
  { const ac = S.accessible(plan), pinned = els.filter(e => e.kind === 'parking' && e.ada > 0), hold = pinned.map(S.outline);
    assert.equal(ac.stalls.length, ac.count, opt + ': every accessible stall placed (' + ac.count + ')');
    const inPinned = ac.stalls.filter(st => hold.some(o => S.inRing(S.centroid(st.poly), o))).length;
    assert.ok(inPinned >= Math.min(ac.count, pinned.reduce((t, e) => t + e.ada, 0)) - 1, opt + ': the accessible stalls are in the rows beside the entrance walks (' + inPinned + ' of ' + ac.count + ')'); }
  if (opt !== 'D') assert.equal(els.filter(e => e.name === 'Pedestrian walk').length, 2, opt + ': a walk from each entrance');
  // shops attached to the store share its wall and aren't an overlap
  const shops = els.filter(e => /^Inline shops/.test(e.name || '')); assert.equal(shops.length, { A: 0, B: 1, C: 2, D: 1 }[opt], opt + ': attached shops');
  for (const sh of shops) assert.ok(S.gapBetween(S.outline(sh), S.outline(heb)) < 0.01, opt + ': ' + sh.name + ' is attached to the store');
  // no parking on a drive (the fuel lot's air / vacuum stalls once sat on the drive in from the main drive)
  for (const e of els.filter(x => x.kind === 'parking')) { const o = S.outline(e), inner = S.grow(S.signedArea(o) >= 0 ? o : o.slice().reverse(), -1);
    for (const d of els.filter(x => x.kind === 'drive' && !x.entry && x.note !== 'Drive-thru lane')) assert.ok(!S.rectsOverlap({ poly: inner }, { poly: S.shapeOf(d) }, 0), opt + ': ' + (e.name || e.note || e.id) + ' is not on ' + (d.name || d.id)); }
  // no standalone pad buildings: the only buildings are the store, its attached shops and the fuel store and car wash
  assert.deepEqual(els.filter(e => e.kind === 'building' && e.name !== 'H-E-B' && !/^Inline shops/.test(e.name || '') && e.use !== 'fuel').map(e => e.name), [], opt + ': no pad buildings');
  // H-E-B Fuel keeps its own driveway off FM 362, and no parking sits in the strip between the cross drive and FM 362
  const f = sheetFrame(plan), ents = S.entrancesOf(els);
  assert.ok(ents.some(e => e.name === 'H-E-B Fuel entrance' && f.to(S.centroid(S.shapeOf(e)))[0] > 1700), opt + ': the fuel center has its own FM 362 entrance');
  assert.ok(ents.length >= 2, opt + ': the store and the fuel each have a way in');
  assert.ok(!els.some(e => e.kind === 'parking' && !e.vac && e.lock !== true && f.to([e.x, e.y])[1] < 150), opt + ': no parking along FM 362 in front of the cross drive');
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
// the plan set draws it as a grocery store: the fixture plan on its own sheet at 1/16", the roof plan next, the tall
// storefront on the elevations (entry towers with the store's sign, a raised front, the department signs)
{ const { plan } = lay('A'), types = PD.buildingTypes(plan), g = types.find(t => t.grocery), designs = {};
  for (const t of types.filter(t => t.supported)) designs[t.id] = PD.placeDesign(PD.fallbackDesign(t), t).design;
  const sheets = PS.sheetList(plan, { sections: PS.SECTIONS.map(x => x.id), types }), mine = sheets.filter(x => x.typeId === g.id);
  const fp = mine.find(x => x.kind === 'a-plans'), roof = mine.find(x => x.kind === 'a-roof'), el = mine.find(x => x.kind === 'a-elev');
  assert.ok(fp && /fixture plan/i.test(fp.title) && roof && el, 'a fixture plan sheet, a roof plan sheet and elevations: ' + mine.map(x => x.number + ' ' + x.kind).join(', '));
  assert.ok(!sheets.some(x => x.kind === 'a-roof' && !types.find(t => t.id === x.typeId)?.grocery), 'only the grocery store gets a roof plan sheet of its own');
  const html = PS.setHTML({ plan, types, designs, project: { name: 'H-E-B test' }, client: 'x', county: 'Harris County, Texas', date: 'Dec 1, 2026', drawnBy: 'AI', revisions: [], sheets: [fp, roof, el] });
  for (const w of ['CHECKOUT LANES', 'SELF CHECKOUT', 'GROCERY AISLES', 'FROZEN', 'WET RACK', 'MEAT &amp; SEAFOOD CASES', 'REACH-IN DOOR CASES', 'PHARMACY COUNTER', 'CLINIC', 'BALER', 'CARTS']) assert.ok(html.includes(w), 'fixture plan shows ' + w);
  assert.ok(/1\/16&quot;|1\/16"/.test(html), 'the fixture plan at 1/16" or larger');
  for (const w of ['T.O. ENTRY TOWER', 'T.O. RAISED PARAPET', '>H-E-B<', '>PHARMACY<', '>CURBSIDE<']) assert.ok(html.includes(w), 'elevations show ' + w);
  // rooms are read by name, so an AI-arranged store still gets its fixtures; prep rooms are not service counters
  assert.equal(fixtureKind({ name: 'Meat & seafood prep' }), 'prep'); assert.equal(fixtureKind({ name: 'Meat & seafood service' }), 'service'); assert.equal(fixtureKind({ name: 'Walk-in freezers' }), 'walkin');
  assert.equal(fixtureKind({ name: 'Checkout lanes' }), 'checkout'); assert.equal(fixtureKind({ name: 'Dairy, frozen, beer & wine cases' }), 'reachin'); assert.equal(fixtureKind({ name: 'Office' }), ''); }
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
// corner with FM 362
{ const { plan } = lay('D'), rd = plan.elements.find(e => e.name === 'Proposed thoroughfare (100 ft ROW)');
  assert.ok(rd && rd.width === 26 && rd.path.length > 20, 'the thoroughfare is drawn along its arc');
  assert.equal(plan.elements.filter(e => e.kind === 'drive' && e.width === 26 && e.path?.length > 20).length, 2, 'two roadways'); assert.ok(plan.elements.some(e => e.name === 'Median' && e.island), 'a planted median between them');
  const ring = plan.ring; assert.ok(rd.path.slice(1).every(p => S.inRing(p, ring)), 'the road stays on the site past FM 362');
}

console.log('grocery ok');
