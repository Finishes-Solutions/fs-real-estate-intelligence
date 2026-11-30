// H-E-B site options A, B and C for the 86-acre FM 362 tract (projects/heb-waller): the typed plan_edit edits, in sheet
// feet (FM 362 along the bottom), that turn the engine's fuel-station plan 533ra1DVy14y into each option, applied here
// with the app's own editor (lib/siteedit.mjs) and checked with its quality check (lib/planaudit.mjs) before they're
// sent to the live app with plan_edit. Angled parking, the curbside canopy and drive-thru lanes need the editor
// changes of Nov 30 (typed angle / flow / lane, canopies over paving) deployed.
//   node scripts/heb_site.mjs data/base_plan_533ra1DVy14y.json out/option_A.json A
import fs from 'fs';
import { applyEdits, sheetFrame } from '../../../lib/siteedit.mjs';
import * as S from '../../../lib/siteplan.mjs';
import * as G from '../../../lib/guardrails.mjs';
import { auditPlan, auditLines } from '../../../lib/planaudit.mjs';

const R = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
export function build(opt = 'A', o = {}) {
  const E = [], add = o => E.push({ action: 'add', exact: true, ...o });
  const row = (cx, cy, len, turn, stalls, name) => add({ kind: 'parking', x: cx, y: cy, w: len, d: 18, turn, stalls, ...(name ? { name } : {}) });
  const island = (x0, y0, x1, y1) => add({ kind: 'green', outline: R(x0, y0, x1, y1), island: true });
  const drive = (path, width, name) => add({ kind: 'drive', path, width, ...(name ? { name } : {}) });
  // clear: the fuel lot's own two driveways, the pump-lane strips under the canopy (the canopy overlap the check flags), the base pond and green
  for (const id of ['efdfp9tr', 'einbxf1e', 'eca6ta', 'edy15x', 'e54wwy-q1', 'e54wwy-q2', 'e54wwy-q3', 'e54wwy-q4', 'e54wwy-q5', 'e54wwy-q6']) E.push({ action: 'remove', target: id });
  E.push({ action: 'change', target: 'e6i567', name: 'H-E-B Fuel store' }, { action: 'change', target: 'e777ri', name: 'H-E-B Car Wash' }, { action: 'change', target: 'e54wwy', name: 'H-E-B Fuel canopy' });
  if (opt === 'D') return optionD(E, add, row, island, drive, o);
  // entrances on FM 362: truck (north end), curbside, main (at the fuel corner)
  // the store, 420 x 250 ft = 105,000 sf, facing FM 362 across its parking field
  add({ kind: 'building', outline: R(1060, 520, 1480, 770), use: 'retail', floors: 1, sf: 105000, name: 'H-E-B' });
  drive([[1528, 42], [1528, 816]], 30, 'Main drive');
  drive([[1015, 163], [1605, 163]], 26, 'Cross drive');
  drive([[975, 485], [1528, 485]], 30, 'Storefront drive');
  drive([[1015, 42], [1015, 930]], 26, 'Curbside lane');
  drive([[1260, 803], [1528, 803]], 26, 'Rear fire lane');
  add({ kind: 'drive', outline: R(1062, 772, 1260, 960), name: 'Truck court' });
  drive([[1090, 930], [612, 930], [612, 42]], 30, 'Truck route');
  add({ kind: 'drive', path: [[1497, 495], [1497, 803]], width: 12, lane: 'drive-thru', name: 'Pharmacy drive-thru' });
  const y0r = 182, y1r = 470, L = y1r - y0r, cy = (y0r + y1r) / 2;
  // 60° parking: one row along the curbside lane, then 8 double-loaded modules with one-way aisles, alternating direction
  add({ kind: 'parking', x: 1038, y: cy, w: L, d: 20, turn: 90, angle: 60, flow: 1 });
  for (let k = 0; k < 8; k++) add({ kind: 'parking', x: 1048 + 57 * k + 28.5, y: cy, w: L, d: 57, turn: 90, angle: 60, flow: k % 2 ? -1 : 1 });
  row(1270, 141, 440, 0, 48);
  add({ kind: 'parking', x: 991, y: cy, w: L, d: 20, turn: 270, angle: 60, flow: -1 });
  row(1037, 640, 200, 90, 20, 'Curbside pickup'); row(993, 640, 200, 270, 20, 'Curbside pickup');
  add({ kind: 'canopy', x: 1015, y: 640, w: 62, d: 204, turn: 0, name: 'H-E-B Curbside canopy' });
  add({ kind: 'pond', outline: R(60, 170, 545, 820), name: 'Detention pond' });
  if (opt === 'A') {
    add({ kind: 'green', outline: R(640, 60, 965, 440), name: 'Future pad sites' });
    add({ kind: 'green', outline: R(1590, 330, 1890, 900), name: 'Future pad sites' });
  }
  if (opt === 'B' || opt === 'C') { // outparcels on FM 362 between the truck entrance and Entrance 2, as at Fairfield: two QSR pads, a sit-down restaurant and a bank
    drive([[612, 300], [1015, 300]], 26, 'Pad drive');
    for (const [cx, nm, sf, use, bt] of [[700, 'Pad 1 · QSR with drive-thru', 3500, 'restaurant', 'ret-drive-through'], [900, 'Pad 2 · QSR with drive-thru', 3500, 'restaurant', 'ret-drive-through']]) {
      add({ kind: 'building', outline: R(cx - 35, 200, cx + 35, 252), use, floors: 1, sf, name: nm });
      row(cx - 4, 278, 72, 0, 8); add({ kind: 'drive', path: [[cx + 47, 287], [cx + 47, 188], [cx - 47, 188], [cx - 47, 287]], width: 12, r: 8, lane: 'drive-thru' }); }
    add({ kind: 'building', outline: R(650, 400, 760, 460), use: 'restaurant', floors: 1, sf: 6600, name: 'Pad 3 · Sit-down restaurant' });
    row(705, 322, 108, 180, 12); row(705, 364, 108, 180, 12); drive([[640, 343], [770, 343]], 24); drive([[640, 300], [640, 343]], 24);
    add({ kind: 'building', outline: R(850, 400, 925, 450), use: 'office', floors: 1, sf: 3750, name: 'Pad 4 · Bank' });
    row(887, 322, 90, 180, 10);
  }
  if (opt === 'C') { // inline shops north of the fuel center, facing the main drive, like Fairfield Town Center's strip
    add({ kind: 'building', outline: R(1760, 400, 1880, 760), use: 'retail', floors: 1, sf: 120 * 360, name: 'Inline shops (43,200 sf)' });
    drive([[1700, 360], [1700, 850]], 24); drive([[1543, 360], [1700, 360]], 26); drive([[1543, 850], [1700, 850]], 26);
    row(1679, 605, 450, 270, 50); row(1721, 605, 450, 90, 50); row(1604, 605, 450, 270, 50);
    drive([[1625, 360], [1625, 850]], 24); row(1646, 605, 450, 90, 50);
  }
  if (opt !== 'A') add({ kind: 'green', outline: R(1590, 900, 1890, 990), name: 'Landscape buffer' });
  add({ kind: 'entrance', x: 612, y: 22, name: 'Truck entrance' });
  add({ kind: 'entrance', x: 1015, y: 22, name: 'Entrance 2' });
  add({ kind: 'entrance', x: 1528, y: 22, name: 'Main entry' });
  add({ kind: 'green', outline: [[20, 1000], [1900, 1000], [1905, 1950], [12, 1950]], name: 'Future development' });
  return E;
}
// ---------- Option D: the proposed thoroughfare through the site ----------
// The 100 ft right of way traced from Finishes Development's 61 + 25 acre site plan (true to scale): its two edges are
// concentric circles about (2798, 142) in sheet feet, radii 1,737 and 1,639 ft (fitted to the drawing's green ROW lines,
// within 1.5 ft), so the centre line is a 1,688 ft radius curve meeting FM 362 at the Owens Rd break (x 1,116) and leaving
// across the south line about 1,585 ft east of FM 362. Proposed, not built: an assumption until the county / city adopts it.
export const ROAD = { cx: 2798, cy: 142, r: 1688, half: 50 };
export const arcX = (rad, y) => ROAD.cx - Math.sqrt(rad * rad - (y - ROAD.cy) ** 2); // the arc of this radius at sheet y
const arcPts = (rad, y0, y1, n = 24) => Array.from({ length: n + 1 }, (_, i) => { const y = y0 + (y1 - y0) * i / n; return [+arcX(rad, y).toFixed(1), +y.toFixed(1)]; });
function optionD(E, add, row, island, drive, o = {}) {
  const legacy = !!o.legacy; // the live app before the Nov 30 editor changes: 90° modules, no canopy, a 20 ft pharmacy lane
  const { r, half } = ROAD, yEnd = 1540; // (the road stops just inside the south line: it runs on past it)
  // the road (by others) in its 100 ft right of way: a 4-lane divided thoroughfare, 64 ft of pavement and median, the
  // parkways either side left green
  add({ kind: 'drive', path: arcPts(r, 0, yEnd), width: 64, r: 0, name: 'Proposed thoroughfare (100 ft ROW)' });
  // the H-E-B on the south side of the road: back on the south line, truck court behind, the front facing the road
  const S0 = { x0: 1540, x1: 1790, y0: 400, y1: 820 };
  add({ kind: 'building', outline: R(S0.x0, S0.y0, S0.x1, S0.y1), use: 'retail', floors: 1, sf: 105000, name: 'H-E-B' });
  drive([[1510, 42], [1510, 900]], 30, 'Main drive');                                        // FM 362 main entry, on along the store front
  drive([[1510, 163], [1605, 163]], 26, 'Fuel drive');                                        // into the H-E-B Fuel lot
  const pr = r - half - 25 - 13;                                                              // the perimeter drive along the road, inside a 25 ft buffer
  drive(arcPts(pr, 150, 960, 16), 26, 'Perimeter drive');
  drive([[arcX(pr, 150), 150], [1510, 150]], 26, 'Cross drive');
  drive([[arcX(pr, 620) + 10, 620], [arcX(r, 620) + 30, 620]], 30, 'Thoroughfare entrance');   // a full-access drive onto the road
  drive([[arcX(pr, 960) + 5, 960], [1510, 960], [1510, 890]], 26, 'North drive');
  // 60° parking: modules perpendicular to the store front, between the perimeter drive and the main drive
  const M = legacy ? 60 : 57;
  for (let k = 0; k < 13; k++) {
    const y0 = 176 + M * k, y1 = y0 + M; if (y1 > 945) break;
    const xw = Math.max(arcX(pr - 13, y0), arcX(pr - 13, y1)) + 2, xe = 1495, L = xe - xw; if (L < 60) continue;
    add({ kind: 'parking', x: +((xw + xe) / 2).toFixed(1), y: (y0 + y1) / 2, w: +L.toFixed(1), d: M, turn: 0, ...(legacy ? {} : { angle: 60, flow: k % 2 ? -1 : 1 }) });
  }
  // curbside pickup along the store's north side, under a canopy; the pharmacy drive-thru along its south side
  row(1680, 838, 200, 0, 20, 'Curbside pickup'); row(1680, 891, 200, 180, 20, 'Curbside pickup');
  drive([[1525, 864], [1880, 864]], 26, 'Curbside lane');
  if (!legacy) add({ kind: 'canopy', x: 1680, y: 864, w: 204, d: 62, turn: 0, name: 'H-E-B Curbside canopy' });
  add({ kind: 'drive', path: [[1525, 386], [1803, 386]], ...(legacy ? { width: 20 } : { width: 12, lane: 'drive-thru' }), name: 'Pharmacy drive-thru' });
  // trucks: in off the thoroughfare east of the store, round to the truck court behind it; a fire lane along the rest of the back
  add({ kind: 'drive', outline: R(1792, 560, 1910, 840), name: 'Truck court' });
  drive([[1803, 386], [1803, 560]], 26, 'Rear fire lane');
  drive([[arcX(r, 1120) + 30, 1120], [1870, 1120], [1870, 830]], 30, 'Truck route');
  // detention north of the road, the corner and the wedge east of the store held for pads, the rest for later
  add({ kind: 'pond', outline: R(420, 360, 980, 1000), name: 'Detention pond' });
  add({ kind: 'green', outline: [[arcX(r - half - 25, 0) + 10, 30], [1490, 30], [1490, 135], [arcX(r - half - 25, 135) + 10, 135]], name: 'Future pad (corner)' });
  add({ kind: 'green', outline: [[arcX(r - half - 25, 1000) + 20, 1000], [1835, 1000], [1835, 1090], [arcX(r - half - 25, 1090) + 20, 1090]], name: 'Future pads' });
  add({ kind: 'green', outline: [[620, 40], [arcX(r + half + 25, 40) - 10, 40], [arcX(r + half + 25, 330) - 10, 330], [620, 330]], name: 'Future pads (FM 362)' });
  add({ kind: 'entrance', x: 1510, y: 22, name: 'Main entry' });
  add({ kind: 'green', outline: [[20, 1100], [arcX(r + half + 25, 1100) - 20, 1100], [arcX(r + half + 25, 1450) - 20, 1450], [1300, 1950], [12, 1950]], name: 'Future development' });
  return E;
}
function pad(add, row, drive, name, cx, cy, type) {
  add({ kind: 'building', outline: R(cx - 35, cy - 25, cx + 35, cy + 25), use: 'restaurant', floors: 1, sf: 3500, name });
  row(cx, cy + 60, 90, 0, 10);
}
if (process.argv[2]) {
  const j = JSON.parse(fs.readFileSync(process.argv[2])); let plan = j.plan; const opt = process.argv[4] || 'A';
  const ops = build(opt, { legacy: process.argv[5] === 'legacy' }); fs.writeFileSync(process.argv[3].replace(/\.json$/, '.edits.json'), JSON.stringify(ops));
  const r = applyEdits(plan, ops, {});
  console.log('ops', ops.length, 'done', r.done?.length, 'skipped', r.skipped);
  plan = { ...plan, elements: r.elements || r.plan?.elements };
  fs.writeFileSync(process.argv[3], JSON.stringify({ plan }));
  const m = S.metrics(plan); console.log('gfa', Math.round(m.gfa), 'spaces', m.spaces, 'req', m.required);
  console.log(auditLines(auditPlan(G.effective(plan)), 40).join('\n'));
}
