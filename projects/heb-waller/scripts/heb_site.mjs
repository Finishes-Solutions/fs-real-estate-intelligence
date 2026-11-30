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
  for (const id of ['efdfp9tr', 'einbxf1e', 'eca6ta', 'edy15x', 'e54wwy-q1', 'e54wwy-q2', 'e54wwy-q3', 'e54wwy-q4', 'e54wwy-q5', 'e54wwy-q6']) E.push({ action: 'remove', target: id });
  E.push({ action: 'change', target: 'e6i567', name: 'H-E-B Fuel store' }, { action: 'change', target: 'e777ri', name: 'H-E-B Car Wash' }, { action: 'change', target: 'e54wwy', name: 'H-E-B Fuel canopy' });
  if (opt === 'D') return optionD(E, { add, row, island, drive, thru, canopy });

  // ---------- A, B, C: the store faces FM 362 across its field ----------
  // field rows y 188-552 (364 ft), end islands, the cross drive (y 163) in front of them, the storefront fire lane
  // (y 577, 30 ft), a 25 ft walk, the store's front wall at y 617; dock and truck court behind (y 869-1000)
  const Y0 = 188, Y1 = 552, FRONT = 617, BACK = 867, SF = 577;
  const shifted = opt !== 'A';                       // B and C: the store moves west to leave room for its shops
  const sx = shifted ? 830 : 1060, sx1 = sx + 420;   // the store, 420 x 250 ft = 105,000 sf
  add({ kind: 'building', outline: R(sx, FRONT, sx1, BACK), use: 'retail', floors: 1, sf: 105000, name: 'H-E-B' });
  const doors = [sx + 77, sx + 315];                 // the two entry vestibules (lib/plandesign.mjs groceryDesign)
  drive([[1528, 42], [1528, 1000]], 30, 'Main drive');
  drive([[612, 960], [612, 42]], 30, 'West drive');   // trucks and cars both, as on the reference sites' side driveways
  drive([[opt === 'A' ? 1015 : 612, 163], [1605, 163]], 26, 'Cross drive');
  drive([[opt === 'A' ? 1015 : opt === 'B' ? 785 : 612, SF], [1528, SF]], 30, 'Storefront fire lane');
  add({ kind: 'drive', outline: R(sx + 2, BACK + 2, sx + 200, 1000), name: 'Truck court' });
  drive([[sx + 30, 960], [612, 960]], 30, 'Truck route');
  drive([[sx + 200, 886], [1528, 886]], 26, 'Rear fire lane');
  add({ kind: 'green', outline: R(sx + 40, 1000, sx + 200, 1020), name: 'Screen wall and landscape' });
  // the field: modules from its west edge; a walk at each entrance; the accessible stalls in the modules beside each walk
  const fieldWest = opt === 'A' ? 1028 : opt === 'B' ? 798 : 627, fieldEast = 1513;
  const walks = doors.map(d => d + 10); let x = fieldWest, k = 0;
  const curbBlock = opt === 'C' ? [798, 912] : null; // C: signed covered pickup rows by the west entrance (Cypress Market)
  for (const w of walks.concat([Infinity])) {
    while (x + M <= Math.min(w - 5, fieldEast) + 0.01) {
      if (curbBlock && x >= curbBlock[0] - 0.01 && x < curbBlock[1] - 0.01) { x = curbBlock[1]; continue; }
      const nextToWalk = Math.abs(x + M - (w - 5)) < 1 || walks.some(v => Math.abs(x - (v + 5)) < 1);
      const byWestShops = opt === 'C' && Math.abs(x + M - curbBlock[0]) < 1; // (the row in front of the west shops' door)
      module(x, Y0, Y1, k++, nextToWalk ? 5 : byWestShops ? 5 : 0); x += M;
    }
    if (w === Infinity) break;
    walk(w - 5, Y0 - 10, Y1 + 10); x = w + 5;
  }
  row((fieldWest + fieldEast) / 2, 141, Math.min(700, fieldEast - fieldWest - 20), 0, null);   // along the cross drive
  // pickup: A and B along the store's west wall under a canopy; C as signed covered rows in the field by the west entrance
  if (opt !== 'C') { const lx = sx - 45; // the pickup lane
    drive([[lx, opt === 'A' ? 42 : 163], [lx, 1000]], 26, 'Curbside lane');
    row(lx - 22, 770, 160, 270, 16, 'Curbside pickup'); row(lx + 22, 770, 160, 90, 16, 'Curbside pickup');
    canopy(lx, 770, 62, 164, 'H-E-B Curbside canopy');
  } else {
    drive([[851, 176], [851, 562]], 26, 'Curbside lane');
    row(829, 452, 200, 270, 20, 'Curbside pickup'); row(873, 452, 200, 90, 20, 'Curbside pickup');
    canopy(851, 452, 62, 204, 'H-E-B Curbside canopy');
  }
  // the pharmacy drive-thru: along the store's east wall (A), or behind the east shops to it (B, C)
  if (opt === 'A') thru([[1497, SF + 15], [1497, 886]], 'Pharmacy drive-thru');
  else thru([[1528, 725], [sx1 + 12, 725], [sx1 + 12, 886]], 'Pharmacy drive-thru');
  // shops attached to the store: B one end (east), C both ends; their fronts in line with the store's
  if (opt !== 'A') add({ kind: 'building', outline: R(sx1, FRONT, sx1 + 222, FRONT + 90), use: 'retail', floors: 1, sf: 19980, name: 'Inline shops (east)' });
  if (opt === 'C') add({ kind: 'building', outline: R(sx - 190, FRONT, sx, FRONT + 105), use: 'retail', floors: 1, sf: 19950, name: 'Inline shops (west)' });
  // detention, entrances, the land held back
  add({ kind: 'pond', outline: R(60, 170, 545, 820), name: 'Detention pond' });
  if (opt === 'A') { add({ kind: 'green', outline: R(640, 60, 990, 440), name: 'Future pad sites' }); add({ kind: 'green', outline: R(1590, 330, 1890, 900), name: 'Future pad sites' }); }
  else pads(add, row, drive, thru);
  add({ kind: 'entrance', x: 612, y: 22, name: 'West entrance' });
  if (opt === 'A') add({ kind: 'entrance', x: 1015, y: 22, name: 'Curbside entrance' });
  add({ kind: 'entrance', x: 1528, y: 22, name: 'Main entry' });
  add({ kind: 'green', outline: [[20, 1040], [1900, 1040], [1905, 1950], [12, 1950]], name: 'Future development' });
  return E;
}
// B, C: three pads north of the fuel lot off a pad drive looped from the main drive: a QSR and a bank with drive-thrus,
// a sit-down restaurant
function pads(add, row, drive, thru) {
  drive([[1543, 345], [1620, 345], [1620, 960], [1543, 960]], 26, 'Pad drive');
  add({ kind: 'building', outline: R(1700, 380, 1770, 430), use: 'restaurant', floors: 1, sf: 3500, name: 'Pad 1 · QSR with drive-thru' });
  row(1642, 405, 90, 90, 10); thru([[1633, 470], [1790, 470], [1790, 352], [1633, 352]]);
  add({ kind: 'building', outline: R(1662, 540, 1772, 600), use: 'restaurant', floors: 1, sf: 6600, name: 'Pad 2 · Sit-down restaurant' });
  row(1642, 570, 100, 90, 11);
  add({ kind: 'building', outline: R(1700, 700, 1765, 750), use: 'office', floors: 1, sf: 3250, name: 'Pad 3 · Bank with drive-thru' });
  row(1642, 735, 70, 90, 7); thru([[1633, 790], [1785, 790], [1785, 685], [1633, 685]]);
}

// ---------- Option D: the proposed thoroughfare through the site ----------
// The 100 ft right of way traced from Finishes Development's 61 + 25 acre site plan (true to scale): its two edges are
// concentric circles about (2798, 142) in sheet feet, radii 1,737 and 1,639 ft (fitted to the drawing's green ROW lines,
// within 1.5 ft), so the centre line is a 1,688 ft radius curve meeting FM 362 at the Owens Rd break (x 1,116) and leaving
// across the south line about 1,585 ft east of FM 362. Proposed, not built: an assumption until the county / city adopts it.
export const ROAD = { cx: 2798, cy: 142, r: 1688, half: 50 };
export const arcX = (rad, y) => ROAD.cx - Math.sqrt(rad * rad - (y - ROAD.cy) ** 2); // the arc of this radius at sheet y
const arcPts = (rad, y0, y1, n = 24) => Array.from({ length: n + 1 }, (_, i) => { const y = y0 + (y1 - y0) * i / n; return [+arcX(rad, y).toFixed(1), +y.toFixed(1)]; });
function optionD(E, { add, row, island, drive, thru, canopy }) {
  const { r, half } = ROAD, yEnd = 1540; // (the road stops just inside the south line: it runs on past it)
  // the road (by others) in its 100 ft right of way: a 4-lane divided thoroughfare, 64 ft of pavement and median
  add({ kind: 'drive', path: arcPts(r, 0, yEnd), width: 64, r: 0, name: 'Proposed thoroughfare (100 ft ROW)' });
  // the H-E-B south of the road, its back on the south line, its front facing the road; shops attached at its north end
  add({ kind: 'building', outline: R(1540, 400, 1790, 820), use: 'retail', floors: 1, sf: 105000, name: 'H-E-B' });
  add({ kind: 'building', outline: R(1540, 820, 1630, 909), use: 'retail', floors: 1, sf: 8010, name: 'Inline shops' });
  drive([[1510, 42], [1510, 1075]], 30, 'Main drive and storefront fire lane');
  drive([[1510, 163], [1605, 163]], 26, 'Fuel drive');
  const pr = r - half - 25 - 13;                                                  // the perimeter drive along the road, inside a 25 ft buffer
  drive(arcPts(pr, 150, 1075, 18), 26, 'Perimeter drive');
  drive([[arcX(pr, 150), 150], [1510, 150]], 26, 'Cross drive');
  drive([[arcX(pr, 620) + 10, 620], [arcX(r, 620) + 30, 620]], 30, 'Thoroughfare entrance');
  drive([[arcX(pr, 1075) + 5, 1075], [1510, 1075]], 26, 'North drive');
  // the field: 60° modules running out from the store front (along x), walks from the two entrances (y 505 and 743),
  // the accessible stalls beside them; the curbside rows signed and covered by the north entrance
  const xe = 1480, band = (y0, y1) => Math.max(arcX(pr - 13, y0), arcX(pr - 13, y1)) + 2;
  const dmod = (y0, k, ada) => { const xw = band(y0, y0 + M), L = xe - xw; if (L < 60) return; add({ kind: 'parking', x: +((xw + xe) / 2).toFixed(1), y: y0 + M / 2, w: +L.toFixed(1), d: M, turn: 0, angle: 60, flow: k % 2 ? -1 : 1, ...(ada ? { ada } : {}) }); island(xe, y0, xe + 12, y0 + M); };
  let k = 0;
  for (const y of [215, 272, 329, 386]) dmod(y, k++, 0); dmod(443, k++, 5);
  add({ kind: 'plaza', outline: R(band(500, 510), 500, 1495, 510), name: 'Pedestrian walk' });
  dmod(510, k++, 5); dmod(567, k++, 0); dmod(624, k++, 0); dmod(681, k++, 5);
  add({ kind: 'plaza', outline: R(band(738, 748), 738, 1495, 748), name: 'Pedestrian walk' });
  drive([[band(790, 790) - 2, 790], [1495, 790]], 26, 'Curbside lane');
  row(1390, 768, 190, 0, 18, 'Curbside pickup'); row(1390, 812, 190, 180, 18, 'Curbside pickup');
  canopy(1390, 790, 194, 62, 'H-E-B Curbside canopy');
  for (const y of [821, 878, 935, 992]) dmod(y, k++, y === 821 ? 3 : 0);
  // the pharmacy drive-thru along the store's south wall; trucks in off the thoroughfare to the court behind the store
  thru([[1525, 392], [1803, 392]], 'Pharmacy drive-thru');
  add({ kind: 'drive', outline: R(1792, 560, 1910, 840), name: 'Truck court' });
  drive([[1803, 318], [1803, 560]], 26, 'Rear fire lane');
  // employee and overflow parking along the store's south side, between the fuel lot and the pharmacy lane; a row each
  // side of the cross drive
  add({ kind: 'parking', x: 1653, y: 349, w: 254, d: M, turn: 0, angle: 60, flow: 1 });
  row(1825, 478, 150, 90, null, 'Employee parking');                                  // along the back line, as at McKinney Falls
  row((band(163, 181) + 1495) / 2, 172, 1495 - band(163, 181) - 4, 180, null);
  row((arcX(r - half - 25, 132) + 14 + 1495) / 2, 128, 1495 - arcX(r - half - 25, 132) - 18, 0, null);
  drive([[arcX(r, 1130) + 30, 1130], [1870, 1130], [1870, 830]], 30, 'Truck route');
  // detention north of the road; the corner and the FM 362 frontage north of the road held for pads; the rest for later
  add({ kind: 'pond', outline: R(420, 360, 980, 1000), name: 'Detention pond' });
  add({ kind: 'green', outline: [[620, 40], [arcX(r + half + 25, 40) - 10, 40], [arcX(r + half + 25, 330) - 10, 330], [620, 330]], name: 'Future pads (FM 362)' });
  add({ kind: 'entrance', x: 1510, y: 22, name: 'Main entry' });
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
