// H-E-B site options A-D for the 86-acre FM 362 tract (projects/heb-waller): the typed plan_edit edits, in sheet feet
// (FM 362 along the bottom, x across the frontage, y back from it), that turn the engine's fuel-station plan
// 533ra1DVy14y into each option, applied here with the app's own editor (lib/siteedit.mjs) and checked with its quality
// check (lib/planaudit.mjs) before they are sent to the live app with plan_edit.
//
// Laid out after the real H-E-B site plans (docs/grocery-anchor.md): McKinney Falls (Austin, SPC-2025-0179C, 106,000 GSF
// on 16.17 ac) and Congress Ave / Slaughter (Austin, SP-2019-0302C): 60° parking in double rows run straight out from the
// storefront on one-way aisles, 30 ft two-way fire lanes along the storefront and across the far end of the rows,
// planted end islands, a 10 ft walk from each of the two entrances out through the field with the accessible stalls at
// its store end on both sides, a 25 ft walk along the storefront, the dock and loading behind the store, pickup at the
// side, H-E-B Fuel and the car wash on their own corner lot.
//   node scripts/heb_site.mjs data/base_plan_533ra1DVy14y.json out.json A      (or B, C, D)
import fs from 'fs';
import { applyEdits } from '../../../lib/siteedit.mjs';
import * as S from '../../../lib/siteplan.mjs';
import * as G from '../../../lib/guardrails.mjs';
import { auditPlan, auditLines } from '../../../lib/planaudit.mjs';

const R = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const M = 57; // a 60° double row with its one-way aisle (20 + 17 + 20 ft: lib/siteplan.mjs ANGLED)

export function build(opt = 'A') {
  const E = [], add = q => E.push({ action: 'add', exact: true, ...q });
  const row = (cx, cy, len, turn, stalls, name, extra = {}) => add({ kind: 'parking', x: cx, y: cy, w: len, d: 18, turn, stalls, ...(name ? { name } : {}), ...extra });
  const island = (x0, y0, x1, y1) => add({ kind: 'green', outline: R(x0, y0, x1, y1), island: true });
  const drive = (path, width, name, extra = {}) => add({ kind: 'drive', path, width, ...(name ? { name } : {}), ...extra });
  const thru = (path, name) => add({ kind: 'drive', path, r: 8, width: 12, lane: 'drive-thru', ...(name ? { name } : {}) });
  const canopy = (x, y, w, d, name) => add({ kind: 'canopy', x, y, w, d, turn: 0, name });
  // a 60° double row across the field, x0 its left edge; its end islands; ada: accessible stalls it holds
  const module = (x0, y0, y1, k, ada) => {
    add({ kind: 'parking', x: x0 + M / 2, y: (y0 + y1) / 2, w: y1 - y0, d: M, turn: 90, angle: 60, flow: k % 2 ? -1 : 1, ...(ada ? { ada } : {}) });
    island(x0, y0 - 10, x0 + M, y0); island(x0, y1, x0 + M, y1 + 10);
  };
  const walk = (x0, y0, y1) => add({ kind: 'plaza', outline: R(x0, y0, x0 + 10, y1), name: 'Pedestrian walk' });
  // the engine's fuel lot stays (canopy, store, car wash, tanks, its lanes); its two driveways, the pump-lane strips under
  // the canopy, the base pond and lawn go
  // (its east driveway stays: H-E-B Fuel's own way in off FM 362, as at every reference store)
  for (const id of ['einbxf1e', 'eca6ta', 'edy15x', 'e54wwy-q1', 'e54wwy-q2', 'e54wwy-q3', 'e54wwy-q4', 'e54wwy-q5', 'e54wwy-q6']) E.push({ action: 'remove', target: id });
  E.push({ action: 'change', target: 'e6i567', name: 'H-E-B Fuel store' }, { action: 'change', target: 'e777ri', name: 'H-E-B Car Wash' }, { action: 'change', target: 'e54wwy', name: 'H-E-B Fuel canopy' }, { action: 'change', target: 'efdfp9tr', name: 'H-E-B Fuel entrance' });
  E.push({ action: 'move', target: 'ebzk3v', x: 1852, y: 164, turn: 270 }); // the air / vacuum stalls off the west end of the fuel lot's back lane (the drive in from the main drive comes through there) to its east end
  if (opt === 'D') return optionD(E, { add, row, island, drive, thru, canopy });

  // ---------- A, B, C: the store faces FM 362 across its field ----------
  // field rows y 188-552 (364 ft), end islands, the cross drive (y 163) in front of them, the storefront fire lane
  // (y 577, 30 ft), a 25 ft walk, the store's front wall at y 617; dock and truck court behind (y 869-1000)
  const Y0 = { A: 188, B: 262, C: 302 }[opt], Y1 = 552, FRONT = 617, BACK = 867, SF = 577;
  const shifted = opt !== 'A';                       // B and C: the store moves west to leave room for its shops
  const sx = shifted ? 830 : 1060, sx1 = sx + 420;   // the store, 420 x 250 ft = 105,000 sf
  add({ kind: 'building', outline: R(sx, FRONT, sx1, BACK), use: 'retail', floors: 1, sf: 105000, name: 'H-E-B' });
  const doors = [sx + 77, sx + 315];                 // the two entry vestibules (lib/plandesign.mjs groceryDesign)
  drive([[1528, 42], [1528, 886]], 30, 'Main drive'); // (ends at the rear fire lane: no stub past it)
  drive([[612, 960], [612, 42]], 30, 'West drive');   // trucks and cars both, as on the reference sites' side driveways
  drive([[opt === 'A' ? 1015 : 612, Y0 - 25], [1516, Y0 - 25]], 26, 'Cross drive');
  drive([[1528, 163], [1605, 163]], 26, 'Fuel drive');
  drive([[opt === 'A' ? 1015 : opt === 'B' ? 785 : 612, SF], [1528, SF]], 30, 'Storefront fire lane');
  add({ kind: 'drive', outline: R(sx + 2, BACK + 2, sx + 200, 1000), name: 'Truck court' });
  drive([[sx + 30, 960], [612, 960]], 30, 'Truck route');
  drive([[sx + 200, 886], [1528, 886]], 26, 'Rear fire lane');
  add({ kind: 'green', outline: R(sx + 40, 1000, sx + 200, 1020), name: 'Screen wall and landscape' });
  // the field: modules from its west edge; a walk at each entrance; the accessible stalls in the modules beside each walk
  const fieldWest = opt === 'A' ? 1028 : opt === 'B' ? 798 : 627, fieldEast = 1513;
  const walks = doors.map(d => d + 10); let x = fieldWest, k = 0;
  const curbBlock = null;
  for (const w of walks.concat([Infinity])) {
    while (x + M <= Math.min(w - 5, fieldEast) + 0.01) {
      if (curbBlock && x >= curbBlock[0] - 0.01 && x < curbBlock[1] - 0.01) { x = curbBlock[1]; continue; }
      const nextToWalk = Math.abs(x + M - (w - 5)) < 1 || walks.some(v => Math.abs(x - (v + 5)) < 1);
      const byWestShops = opt === 'C' && Math.abs(x - 741) < 1; // (the row in front of the west shops' doors)
      module(x, Y0, Y1, k++, nextToWalk ? 5 : byWestShops ? 5 : 0); x += M;
    }
    if (w === Infinity) break;
    walk(w - 5, Y0 - 10, Y1 + 10); x = w + 5;
  }
  // (no row between the cross drive and FM 362: that strip is the landscape buffer and the driveway throats)
  // pickup: A and B along the store's west wall under a canopy; C (west shops on that end) on the store's west side
  // behind the shops, two rows facing a lane in off the west drive that runs on along the store wall to the truck route
  if (opt !== 'C') { const lx = sx - 45; // the pickup lane
    drive([[lx, opt === 'A' ? 42 : Y0 - 25], [lx, 960]], 26, 'Curbside lane'); // (ends at the truck route)
    row(lx - 22, 770, 160, 270, 16, 'Curbside pickup'); row(lx + 22, 770, 160, 90, 16, 'Curbside pickup');
    canopy(lx, 770, 62, 164, 'H-E-B Curbside canopy');
  } else {
    drive([[612, 798], [812, 798], [812, 960]], 26, 'Curbside lane', { r: 8 });
    row(715, 776, 150, 0, 16, 'Curbside pickup'); row(715, 820, 150, 180, 16, 'Curbside pickup');
    canopy(715, 798, 154, 62, 'H-E-B Curbside canopy');
  }
  // the pharmacy drive-thru: along the store's east wall (A), or behind the east shops to it (B, C)
  if (opt === 'A') thru([[1497, SF + 15], [1497, 886]], 'Pharmacy drive-thru');
  else thru([[1528, 725], [sx1 + 12, 725], [sx1 + 12, 886]], 'Pharmacy drive-thru');
  // shops attached to the store: B one end (east), C both ends; their fronts in line with the store's
  if (opt !== 'A') add({ kind: 'building', outline: R(sx1, FRONT, sx1 + 222, FRONT + 90), use: 'retail', floors: 1, sf: 19980, name: 'Inline shops (east)' });
  if (opt === 'C') add({ kind: 'building', outline: R(sx - 190, FRONT, sx, FRONT + 105), use: 'retail', floors: 1, sf: 19950, name: 'Inline shops (west)' });
  // detention, entrances, the land held back
  add({ kind: 'pond', outline: R(60, 170, 545, 820), name: 'Detention pond' });
  add({ kind: 'entrance', x: 612, y: 22, name: opt === 'A' ? 'Truck entrance' : 'West entrance' });
  if (opt === 'A') add({ kind: 'entrance', x: 1015, y: 22, name: 'West entrance' });
  add({ kind: 'entrance', x: 1528, y: 22, name: 'Main entry' });
  // B and C have shorter rows (their shops' parking needs no more): the whole store, field and back of house slide
  // toward FM 362 so the field still starts at the cross drive (y 163), with no empty strip along the road
  const dy = Y0 - 188, mv = q => q[1] > 170 ? [q[0], q[1] - dy] : q;
  if (dy) for (const op of E) { if (op.action !== 'add' || op.kind === 'pond' || op.kind === 'entrance') continue;
    if (op.path) op.path = op.path.map(mv); else if (op.outline) op.outline = op.outline.map(mv); else if (op.y > 170) op.y -= dy; }
  add({ kind: 'green', outline: [[20, 1040 - dy], [1900, 1040 - dy], [1905, 1950], [12, 1950]], name: 'Future development' });
  return E;
}
// ---------- Option D: the proposed thoroughfare through the site ----------
// The 100 ft right of way traced from Finishes Development's 61 + 25 acre site plan (true to scale): its two edges are
// concentric circles about (2798, 142) in sheet feet, radii 1,737 and 1,639 ft (fitted to the drawing's green ROW lines,
// within 1.5 ft), so the centre line is a 1,688 ft radius curve meeting FM 362 at the Owens Rd break (x 1,116) and leaving
// across the south line about 1,585 ft east of FM 362. Proposed, not built: an assumption until the county / city adopts it.
export const ROAD = { cx: 2798, cy: 142, r: 1688, half: 50 };
const CURVED = !!process.env.HEB_CURVED; // Option E's field: the straight 60° rows (HEB_CURVED=1: two curved rows along the road and a field drive, then the straight rows; tried Dec 1, it parked 11 short and ended awkwardly at the storefront)
export const arcX = (rad, y) => ROAD.cx - Math.sqrt(rad * rad - (y - ROAD.cy) ** 2); // the arc of this radius at sheet y
const arcPts = (rad, y0, y1, n = 24) => Array.from({ length: n + 1 }, (_, i) => { const y = y0 + (y1 - y0) * i / n; return [+arcX(rad, y).toFixed(1), +y.toFixed(1)]; });
function optionD(E, { add, row, island, drive, thru, canopy }) {
  const { r, half } = ROAD, yEnd = 1540; // (the road stops just inside the east line: it runs on past it)
  // the road (by others) in its 100 ft right of way: a 4-lane divided thoroughfare, two 26 ft roadways either side of a
  // 12 ft planted median, the median open at the north drive (full access for trucks), closed at the field entrance
  // (right in, right out)
  // each roadway runs to where its centre line is 25 ft inside the east line, cut square to the road there (it goes on
  // past the site); the median has rounded noses at its openings (the field entrance and the north drive, both full access)
  const yAt = rad => 142 + Math.sqrt(rad * rad - (2798 - 1888) ** 2);
  add({ kind: 'drive', path: arcPts(r + 19, 0, yAt(r + 19)), width: 26, r: 0, name: 'Proposed thoroughfare (100 ft ROW)' });
  add({ kind: 'drive', path: arcPts(r - 19, 0, yAt(r - 19)), width: 26, r: 0 });
  const median = (y0, y1) => { const a = arcPts(r + 6, y0, y1, 12), b = arcPts(r - 6, y0, y1, 12).reverse(), nose = (y, dy) => [[r + 4, 0.6], [r, 1], [r - 4, 0.6]].map(([rad, f]) => [+arcX(rad, y + dy * f).toFixed(1), +(y + dy * f).toFixed(1)]); return a.concat(nose(y1, 6), b, nose(y0, -6).reverse()); };
  for (const [y0, y1] of [[46, 590], [650, 965], [1035, yAt(r - 6) - 30]]) add({ kind: 'green', outline: median(y0, y1), island: true, name: 'Median' });
  // the H-E-B in the pocket between the road and the east line, its front facing the road across its field (rows run
  // straight out from the storefront, cut off along the road by a perimeter drive in a 25 ft buffer), the two entry
  // vestibules at y 524 and 762 with a walk out from each; shops attached at its north end; curbside pickup under a canopy
  // along its south wall, the pharmacy drive-thru between them; the dock and truck court behind it (east), trucks in off
  // the road by the north drive; H-E-B Fuel on the FM 362 corner with its own driveway
  const SX = 1570, SY = 447;                                                      // the store, 250 x 420 ft
  add({ kind: 'building', outline: R(SX, SY, SX + 250, SY + 420), use: 'retail', floors: 1, sf: 105000, name: 'H-E-B' });
  add({ kind: 'building', outline: R(SX, SY + 420, SX + 90, SY + 509), use: 'retail', floors: 1, sf: 8010, name: 'Inline shops' });
  drive([[1530, 42], [1530, 1000]], 30, 'Main drive and storefront fire lane');
  const pr = r - half - 25 - 15;                                                  // the perimeter drive's centre line
  drive(arcPts(pr, 163, 1000, 16), 30, 'Perimeter drive');
  drive([[arcX(pr, 163), 163], [1605, 163]], 26, 'Cross drive');
  drive([[arcX(pr, 620) + 10, 620], [arcX(r + 19, 620), 620]], 30, 'Thoroughfare entrance'); // (across the median opening: full access)
  drive([[arcX(r + 19, 1000), 1000], [1863, 1000]], 30, 'North drive and truck entrance'); // (across the median opening: full access)
  drive([[1850, 392], [1850, 1000]], 26, 'Rear fire lane');
  add({ kind: 'drive', outline: R(SX + 252, 620, 1912, 990), name: 'Truck court' });
  // the field: 60° modules (57 ft) from the cross drive to the north drive, each from the perimeter drive's edge to the
  // islands at the fire lane; the accessible stalls in the four beside the two walks
  const xe = 1503;
  let k = 0;
  let west = (y0, y1) => Math.max(arcX(pr - 15, y0), arcX(pr - 15, y1)) + 3;
  if (CURVED) { // two curved double rows along the road (lib/stalls.mjs curveFill), concentric with it from the cross drive to the
    // north drive, then a curved two-way drive behind them; the straight 60° rows run from that drive to the fire lane
    const pin = pr - 15, rd = pin - 120 - 13, yAtX = (rad, x) => 142 + Math.sqrt(rad * rad - (2798 - x) ** 2), yTop = Math.min(1000, yAtX(rd, 1530)); // (the field drive ends at the fire lane)
    // each row's outline: its band (a foot clear of the perimeter drive and of the field drive) between the cross drive and
    // the north drive or the fire lane, broken for the thoroughfare entrance, which runs on through to the field drive
    const band = (R1, R2, y0, y1) => { const ys = []; for (let y = y0; y <= y1 + 0.01; y += 6) ys.push(Math.min(y, y1)); const W = ys.map(y => [arcX(R1, y), Math.min(arcX(R2, y), xe), y]).filter(([a, b]) => b - a > 58); return W.length < 3 ? null : W.map(([a, , y]) => [+a.toFixed(1), +y.toFixed(1)]).concat(W.slice().reverse().map(([, b, y]) => [+b.toFixed(1), +y.toFixed(1)])); };
    for (let j = 0; j < 2; j++) { const rho = pin - 30 - 60 * j; for (const [y0, y1] of [[178, 604], [636, 984]]) { const o = band(rho + 29.5, rho - 29.5 - (j ? 0 : 0.5), y0, y1); if (o) add({ kind: 'parking', path: arcPts(rho, y0 - 10, y1 + 10, 40), outline: o, name: 'Curved parking row' }); } }
    drive(arcPts(rd, 163, yTop, 30), 26, 'Field drive'); drive([[arcX(pr, 620), 620], [arcX(rd, 620), 620]], 30, 'Thoroughfare entrance (on)');
    west = (y0, y1) => Math.max(arcX(rd - 13, y0), arcX(rd - 13, y1)) + 3;
  }
  {
  const dmod = (y0, ada) => { const xw = west(y0, y0 + M), L = xe - xw; if (L < 100) return; add({ kind: 'parking', x: +((xw + xe) / 2).toFixed(1), y: y0 + M / 2, w: +L.toFixed(1), d: M, turn: 0, angle: 60, flow: k++ % 2 ? -1 : 1, ...(ada ? { ada } : {}) }); island(xe, y0, xe + 12, y0 + M); };
  for (const y of [177, 234, 291, 348, 405]) dmod(y, 0); dmod(462, 5);
  add({ kind: 'plaza', outline: R(west(519, 529), 519, SX, 529), name: 'Pedestrian walk' });
  dmod(529, 5); dmod(586, 0); dmod(643, 0); dmod(700, 5);
  add({ kind: 'plaza', outline: R(west(757, 767), 757, SX, 767), name: 'Pedestrian walk' });
  dmod(767, 5); dmod(824, 0); dmod(881, 0);
  }
  // curbside along the south wall: a lane from the fire lane to the rear lane, a row each side under the canopy
  drive([[1545, 392], [1863, 392]], 26, 'Curbside lane');
  row(1755, 370, 150, 0, 16, 'Curbside pickup'); row(1755, 414, 150, 180, 16, 'Curbside pickup');
  canopy(1755, 392, 154, 62, 'H-E-B Curbside canopy');
  thru([[1545, 435], [1863, 435]], 'Pharmacy drive-thru');
  // detention north of the road; the rest of the tract for later
  add({ kind: 'pond', outline: R(420, 360, 980, 1000), name: 'Detention pond' });
  add({ kind: 'entrance', x: 1530, y: 22, name: 'Main entry' });
  add({ kind: 'green', outline: [[20, 1100], [arcX(r + half + 25, 1100) - 20, 1100], [arcX(r + half + 25, 1450) - 20, 1450], [1300, 1950], [12, 1950]], name: 'Future development' });
  return E;
}

if (process.argv[2]) {
  const j = JSON.parse(fs.readFileSync(process.argv[2])); let plan = j.plan; const opt = process.argv[4] || 'A';
  const ops = build(opt); fs.writeFileSync(process.argv[3].replace(/\.json$/, '.edits.json'), JSON.stringify(ops));
  const r = applyEdits(plan, ops, {});
  console.log('ops', ops.length, 'done', r.done?.length, 'skipped', r.skipped);
  plan = { ...plan, elements: r.elements || r.plan?.elements };
  fs.writeFileSync(process.argv[3], JSON.stringify({ plan }));
  const m = S.metrics(plan), ac = S.accessible(plan); console.log('gfa', Math.round(m.gfa), 'spaces', m.spaces, 'req', m.required, 'ada', ac.stalls.length, '/', ac.count);
  console.log(auditLines(auditPlan(G.effective(plan)), 40).join('\n'));
}
