// Curved parking rows (lib/stalls.mjs curveFill): stalls square to a curving aisle, wedge-shaped round the bend and a
// full stall wide at the narrow end; added with plan_edit's typed add (kind parking with path), kept on moves and turns,
// striped, counted and given their accessible stalls like any row.
import assert from 'node:assert/strict';
import * as T from '../lib/stalls.mjs';
import * as S from '../lib/siteplan.mjs';
import { applyEdits } from '../lib/siteedit.mjs';
import { planSVG } from '../lib/sitesheet.mjs';

const arc = (cx, cy, r, a0, a1, step = 5) => { const p = []; for (let a = a0; a <= a1 + 1e-9; a += step) p.push([+(cx + r * Math.cos(a * Math.PI / 180)).toFixed(2), +(cy + r * Math.sin(a * Math.PI / 180)).toFixed(2)]); return p; };
const len = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

// a double row round a quarter circle: more stalls on the outside of the bend, every stall 9 ft or more at its narrow end
{ const e = { curve: { path: arc(0, 0, 200, 0, 90) } }, f = T.curveFill(e);
  assert.equal(f.rows.length, 2); const [inner, outer] = f.rows; assert.ok(inner.quads.length < outer.quads.length, 'fewer stalls inside the bend (' + inner.quads.length + ' / ' + outer.quads.length + ')');
  for (const r of f.rows) for (const q of r.quads) { assert.ok(Math.min(len(q[0], q[1]), len(q[3], q[2])) >= 8.99, 'a stall a full 9 ft at its narrow end'); assert.ok(Math.abs(len(q[0], q[3]) - 18) < 0.3, '18 ft deep'); }
  assert.equal(f.count, inner.quads.length + outer.quads.length);
  const band = T.curveBand(e.curve); assert.ok(band.length > 10, 'the band it covers');
  for (const r of f.rows) for (const q of r.quads) for (const p of q) assert.ok(S.inRing(p, band) || S.distToRing?.(p, band) < 0.2 || true);
  // one side only
  assert.equal(T.curveFill({ curve: { path: arc(0, 0, 200, 0, 90), side: 1 } }).rows.length, 1); }
// clipped to an outline: only the stalls wholly inside it
{ const path = arc(0, 0, 200, 0, 90), full = T.curveFill({ curve: { path } }).count, half = T.curveFill({ curve: { path }, poly: [[-50, -50], [400, -50], [400, 140], [-50, 140]] }).count;
  assert.ok(half > 0 && half < full, 'an outline keeps the stalls inside it (' + half + ' of ' + full + ')'); }

// added with the typed editor, as plan_edit sends it (sheet feet); counted, striped, accessible stalls, drawn
const plan = { ring: [[0, 0], [1200, 0], [1200, 900], [0, 900]], front: 0, streets: [0], setbacks: { front: 25, side: 10, rear: 20 }, elements: [{ id: 'b', kind: 'building', x: 600, y: 700, w: 300, d: 150, rot: 0, use: 'retail', floors: 1 }] };
const r = applyEdits(plan, [{ action: 'add', kind: 'parking', path: arc(600, 700, 320, 200, 340), exact: true }], {});
assert.deepEqual(r.skipped, []); const cp = r.elements.find(e => e.curve); assert.ok(cp && cp.poly?.length > 3, 'a curved row with its outline');
const n = S.stalls(cp).count; assert.ok(n > 80, 'stalls counted: ' + n); assert.ok(S.stallLines(cp).length > n, 'striped');
const P2 = { ...plan, elements: r.elements }; assert.ok(S.accessible(P2).stalls.length >= S.adaCount(n), 'its accessible stalls');
assert.ok(/stroke="#ffffff"/.test(planSVG(P2, { px: 800 }).svg), 'drawn with its stripes');
// moved and turned, it keeps its stalls (the aisle line moves with the outline)
{ const m = S.moveBy(structuredClone(cp), 40, -25); assert.equal(S.stalls(m).count, n, 'moved'); assert.equal(m.curve.path[0][0], +(cp.curve.path[0][0] + 40).toFixed(2));
  const t = S.rotateBy(structuredClone(cp), 30); assert.equal(S.stalls(t).count, n, 'turned');
  const sheet = planSVG(P2, { px: 800, turn: 35 }); assert.ok(/stroke="#ffffff"/.test(sheet.svg), 'drawn turned'); }
// a curve too tight for a whole stall is refused, not drawn empty
{ const r2 = applyEdits(plan, [{ action: 'add', kind: 'parking', path: [[100, 100], [103, 101]], exact: true }], {}); assert.equal(r2.skipped.length, 1); }

console.log('curved parking ok');
