// A proposed public road drawn through a site (Draw line › Proposed road; plan_edit typed add kind road): a no-build
// strip marked a road, its roadway drawn in it, and the land on each side laid out with it as its street.
import assert from 'node:assert/strict';
import * as T from '../lib/sitetools.mjs';
import * as S from '../lib/siteplan.mjs';
import { applyEdits } from '../lib/siteedit.mjs';
import { planSVG } from '../lib/sitesheet.mjs';
import { layoutOptions } from '../lib/sitelayout.mjs';

const plan = { origin: [-95.93, 30.09], ring: [[0, 0], [1200, 0], [1200, 1000], [0, 1000]], front: 0, streets: [0], setbacks: { front: 25, side: 10, rear: 20 }, elements: [] };
const line = [[300, -40], [520, 500], [900, 1040]];
// drawn by hand: may run past the lot line; must cross or run into the site
assert.equal(T.lineError(plan, line, 'road'), ''); assert.ok(T.lineError(plan, [[-200, -200], [-100, -300]], 'road'), 'a road nowhere near the site is refused');
const road = T.linePiece(plan, 'road', line, 'r1');
assert.equal(road.kind, 'keepout'); assert.equal(road.gap, true); assert.equal(road.road.row, 100); assert.equal(road.road.pave, 64);
const w = S.ringArea(road.poly) / line.slice(1).reduce((t, p, i) => t + Math.hypot(p[0] - line[i][0], p[1] - line[i][1]), 0); assert.ok(Math.abs(w - 100) < 4, 'a 100 ft strip: ' + w.toFixed(1));
// its roadway: two roadways and a median for a 4-lane divided road; one for a 60 ft right of way
const rp = S.roadParts(road); assert.equal(rp.pave.length, 2); assert.ok(rp.median);
assert.equal(S.roadParts(T.linePiece(plan, 'road', line, 'r2', 60)).pave.length, 1);
// added by an agent as a typed edit, in sheet feet
const r = applyEdits(plan, [{ action: 'add', kind: 'road', path: line, width: 80 }], {}); assert.deepEqual(r.skipped, []);
const re = r.elements.find(e => e.road); assert.ok(re && re.gap && re.road.row === 80 && re.road.pave === 44);
// on the map: the roadway and median, the right of way outlined (not an easement's hatch); on the sheet: no hatch pattern for it
const P = { ...plan, elements: [road] }, fc = S.planFeatures(P, null).features.filter(f => f.properties.id === 'r1').map(f => f.properties.k);
assert.deepEqual(fc, ['drive', 'drive', 'green', 'roadrow']); assert.ok(!/pattern id="ko/.test(planSVG(P, { px: 600 }).svg), 'drawn as a road, not hatched');
// turned for the sheet, the roadway stays in its right of way
{ const svg = planSVG(P, { px: 600, turn: 30 }).svg; assert.ok(svg.length > 1000); const t = S.rotateBy(structuredClone(road), 30); assert.ok(S.inRing(S.centroid(S.roadParts(t).pave[0]), t.poly), 'the roadway turns with its strip'); }
// laid out: each side a site of its own with the road its street; nothing built on the road
const opts = layoutOptions(P, { use: 'retail', gfa: 60000 }, { keepout: [road], count: 1 });
assert.ok(opts.length && /both sides of the road/.test(opts[0].notes[0]), 'laid out on both sides of the road');
assert.ok(!opts[0].elements.some(e => (e.kind === 'building' || e.kind === 'parking') && S.rectsOverlap({ poly: S.outline(e) }, { poly: road.poly }, 0)), 'nothing built or parked on the road');
console.log('proposed road ok');
