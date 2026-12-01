// A full-line grocery store (lib/plandesign.mjs isGrocery) drawn as one: the fixture plan on its floor plan and the tall
// storefront on its elevations, used by lib/sheets/arch.mjs. Rooms are read by name, so a design the AI rearranged still
// gets its fixtures (checkouts, gondola aisles, produce tables, service and reach-in cases, pharmacy, curbside racks,
// receiving racks and dock levelers). Sizes are the usual grocery planning dimensions, schematic, for layout only:
// checkout lanes on a 7'-6" pitch, gondolas 4'-6" deep on a 13'-0" pitch (8'-6" aisles), 12 ft power aisles, produce
// tables 4' x 8', service cases 4 ft deep, reach-in door cases 4 ft deep with 2'-6" doors.
// Storefront: the two entries as towers rising well above the parapet with the store's sign, a raised parapet over the
// front end with clerestory glass, a continuous canopy at the storefront, stone wainscot and pilasters, department signs
// (pharmacy, curbside); the rear: dock seals, bumpers and a canopy over the dock doors. No DOM, no network.
import { line, rect, text, n as num } from '../sheetkit.mjs';

const INK = '#1b1e1f', GREY = '#6b7174', RED = '#b8312f';
const st = (c = INK, w = 1, more = '') => 'fill="none" stroke="' + c + '" stroke-width="' + w + '"' + (more ? ' ' + more : '');
const box = (c, w = .8) => 'fill="' + c + '" stroke="' + INK + '" stroke-width="' + w + '"';
const HALO = 'paint-order="stroke" stroke="#fff" stroke-width="3" stroke-linejoin="round"';
const label = (x, y, s, size = 9, a = '') => text(x, y, s, size, 'fill="#1b1e1f" text-anchor="middle" dominant-baseline="central" ' + HALO + (a ? ' ' + a : ''));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const DASH = 'stroke-dasharray="5 3"';

// the heights a grocery front adds (ft above the slab): entry towers and the raised front-end parapet
export function groceryHeights(g) { return { tower: Math.round(g.parapet + 15), raised: Math.round(g.parapet + 6), canopy: 15 }; }

// ---------- fixture plan ----------
const KIND = [
  ['checkout', /checkout|front end/i], ['aisles', /grocery aisle|center store|grocery$/i], ['produce', /produce/i], ['bakery', /bakery(?! prep)|tortill/i],
  ['gm', /health|beauty|general merch|\bhba\b/i], ['prep', /prep\b|kitchen/i], ['service', /meat|seafood|deli|prepared/i], ['reachin', /dairy|frozen|beer|wine/i],
  ['rx', /pharmacy/i], ['curb', /curbside/i], ['recv', /receiving|backroom/i], ['vest', /vestibule/i], ['svc', /customer service/i],
];
export const fixtureKind = r => (/walk-in|cooler|freezer/i.test(r.name || '') && !/case/i.test(r.name || '')) ? 'walkin' : (KIND.find(([, re]) => re.test(r.name || '')) || [])[0] || '';

// r: a room in the design's feet (y from the front wall); X, Y: feet -> px; k: px a foot; doors: this floor's doors
export function groceryFixtures(r, doors, X, Y, k) {
  const kind = fixtureKind(r); if (!kind || k < 1.2) return '';
  const R = (x0, y0, w, d, a = box('#fff', .6)) => w > 0 && d > 0 ? rect(X(x0), Y(y0 + d), w * k, d * k, a) : '';
  const L = (x1, y1, x2, y2, a = st(INK, .5)) => line(X(x1), Y(y1), X(x2), Y(y2), a);
  const T = (x, y, s, f = clamp(k * 1.1, 6, 10), a = '') => k >= 1.6 ? label(X(x), Y(y), s, f, a) : '';
  const x0 = r.x, y0 = r.y, W = r.w, D = r.d, x1 = x0 + W, y1 = y0 + D, refr = box('#eef3f5', .6), cold = box('#e6eef2', .6);
  let o = '';
  // a case run along a line with module ticks (refrigerated cases come in 8 and 12 ft modules; doors every 2'-6")
  const ticks = (xa, ya, len, dep, step, horiz = true) => { let t = ''; for (let s = step; s < len - .1; s += step) t += horiz ? L(xa + s, ya, xa + s, ya + dep, st(INK, .35)) : L(xa, ya + s, xa + dep, ya + s, st(INK, .35)); return t; };
  switch (kind) {
    case 'checkout': { // lanes run front to back, customers leave toward the front; self-checkout pod at the right end
      const lane = 7.5, pod = W >= 70 ? 30 : 0, n = clamp(Math.floor((W - 10 - pod) / lane), 1, 24), yA = y0 + 5, len = Math.min(16, D - 12);
      for (let i = 0; i < n; i++) { const cx = x0 + 6 + i * lane; o += R(cx, yA, 3, len) + R(cx - .2, yA + len - 3.5, 3.4, 3.5, box('#f4f4f2', .5)) + L(cx + 1.5, yA + 1, cx + 1.5, yA + len - 4, st(GREY, .4)); }
      if (pod) { const px = x1 - pod + 4; for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) o += R(px + i * 6, yA + 2 + j * 9, 3, 3); o += R(px + 2, yA + 7, 20, 2, box('#f4f4f2', .5)) + T(px + 11, yA + len + 2.5, 'SELF CHECKOUT', clamp(k * .9, 5.5, 8)); }
      o += T(x0 + 6 + n * lane / 2, yA + len + 2.5, n + ' CHECKOUT LANES', clamp(k * .9, 5.5, 8));
      break;
    }
    case 'aisles': case 'gm': { // gondolas front to back between power aisles; the last rows of the center store are frozen door cases
      const gw = kind === 'gm' ? 4 : 4.5, pitch = kind === 'gm' ? 11 : 13, cross = kind === 'gm' ? 10 : 12, ya = y0 + cross, yb = y1 - cross, len = yb - ya;
      if (len < 20) break;
      const n = clamp(Math.floor((W - 6) / pitch), 1, 40), mid = len > 110 ? 10 : 0, frozen = kind === 'aisles' ? Math.min(4, Math.floor(n / 4)) : 0;
      for (let i = 0; i < n; i++) {
        const gx = x0 + (W - (n - 1) * pitch - gw) / 2 + i * pitch, fz = i >= n - frozen, segs = mid ? [[ya, ya + (len - mid) / 2], [ya + (len + mid) / 2, yb]] : [[ya, yb]];
        for (const [a, b] of segs) { o += R(gx, a, gw, b - a, fz ? cold : box('#fff', .6)) + L(gx + gw / 2, a, gx + gw / 2, b, st(INK, .35)) + (fz ? ticks(gx, a, b - a, gw, 2.5, false) : '') + R(gx, a - 2.5, gw, 2.5, box('#f4f4f2', .5)) + R(gx, b, gw, 2.5, box('#f4f4f2', .5)); }
        if (k >= 2) o += label(X(gx + gw + (pitch - gw) / 2), Y(ya - 5), String(i + 1), clamp(k * .8, 5.5, 8));
      }
      o += T(x0 + W / 2, y0 + cross / 2 - .5, (kind === 'gm' ? 'HBA / GM AISLES' : 'GROCERY AISLES') + (frozen ? ' · FROZEN (' + frozen + ')' : ''), clamp(k * .9, 5.5, 8));
      break;
    }
    case 'produce': { // 4 x 8 tables on a 12 x 14 ft grid, a refrigerated wet rack down the middle, floral at the front corner
      const cols = clamp(Math.floor((W - 12) / 12), 1, 20), rows = clamp(Math.floor((D - 16) / 14), 1, 20), gx0 = x0 + (W - (cols - 1) * 12 - 8) / 2, gy0 = y0 + (D - (rows - 1) * 14 - 4) / 2, midc = Math.floor(cols / 2);
      for (let i = 0; i < cols; i++) if (i !== midc || cols < 3) for (let j = 0; j < rows; j++) o += R(gx0 + i * 12, gy0 + j * 14, 8, 4);
      if (cols >= 3) { const wx = gx0 + midc * 12 + 1.5; o += R(wx, gy0, 5, (rows - 1) * 14 + 4, refr) + ticks(wx, gy0, (rows - 1) * 14 + 4, 5, 8, false) + T(wx + 2.5, gy0 + (rows - 1) * 7 + 2, 'WET RACK', clamp(k * .8, 5, 7), 'transform="rotate(-90 ' + num(X(wx + 2.5)) + ' ' + num(Y(gy0 + (rows - 1) * 7 + 2)) + ')"'); }
      o += R(x0 + 2, y0 + 2, 10, 6, refr) + T(x0 + 7, y0 + 10, 'FLORAL', clamp(k * .8, 5, 7));
      break;
    }
    case 'bakery': { // display cases facing the sales floor (right side), ovens and racks behind, tables
      const cy = y0 + 8, cl = D - 16; o += R(x1 - 6, cy, 4, cl, refr) + ticks(x1 - 6, cy, cl, 4, 8, false) + R(x0 + 3, y1 - 12, W - 14, 6, box('#f4f4f2', .6)) + T(x0 + (W - 14) / 2 + 3, y1 - 9, 'OVENS / PROOFER', clamp(k * .8, 5, 7));
      for (let j = 0; j < Math.floor((D - 30) / 12); j++) o += R(x0 + 6, y0 + 10 + j * 12, 8, 4);
      break;
    }
    case 'service': { // service cases along the sales-floor side, a work aisle and a back counter
      const yc = y0, run = W - 8; if (D < 9) break;
      o += R(x0 + 4, yc, run, 4, refr) + ticks(x0 + 4, yc, run, 4, 8) + R(x0 + 4, y1 - 3, run, 2.5, box('#f4f4f2', .5)) + T(x0 + W * .78, yc + 5.6, /deli|prepared/i.test(r.name) ? 'DELI SERVICE CASES · HOT CASE' : 'MEAT & SEAFOOD CASES', clamp(k * .8, 5, 7));
      break;
    }
    case 'reachin': { // reach-in glass door cases on the back wall
      const run = W - 4; o += R(x0 + 2, y1 - 4.5, run, 4.5, cold) + ticks(x0 + 2, y1 - 4.5, run, 4.5, 2.5) + (D >= 14 ? R(x0 + 8, y0 + 3, W - 16, 4, refr) + ticks(x0 + 8, y0 + 3, W - 16, 4, 12) : '') + T(x0 + W * .78, y1 - 7, 'REACH-IN DOOR CASES', clamp(k * .8, 5, 7));
      break;
    }
    case 'rx': { // pharmacy counter facing the store, shelving behind, consult room, drive-thru window station on the outside wall
      const cy = y1 - 10; o += R(x0 + 8, cy, W - 16, 3) + T(x0 + W / 2, cy + 5.5, 'PHARMACY COUNTER', clamp(k * .8, 5, 7));
      for (let yy = y0 + 22; yy < cy - 6; yy += 7) o += R(x0 + 24, yy, W - 34, 2, box('#f4f4f2', .5));
      o += R(x0 + 2, y0 + 2, 18, 14, st(INK, .6)) + T(x0 + 11, y0 + 9, 'CLINIC', clamp(k * .8, 5, 7)) + R(x1 - 6, y0 + D * .45, 4, 6, box('#f4f4f2', .6)) + T(x1 - 13, y0 + D * .45 + 3, 'DRIVE-THRU', clamp(k * .75, 5, 7));
      break;
    }
    case 'curb': { // staging racks (ambient), cooler and freezer boxes for the orders
      for (let xx = x0 + 6; xx < x1 - 12; xx += 8) o += R(xx, y0 + 18, 2, D - 30, box('#f4f4f2', .5));
      o += R(x0 + 4, y0 + 3, 14, 10, cold) + T(x0 + 11, y0 + 8, 'COOLER', clamp(k * .75, 5, 7)) + R(x0 + 22, y0 + 3, 14, 10, cold) + T(x0 + 29, y0 + 8, 'FREEZER', clamp(k * .75, 5, 7));
      break;
    }
    case 'recv': { // pallet racks, dock levelers at each dock door, baler / compactor
      for (let yy = y0 + 10; yy < y1 - 20; yy += 12) o += R(x0 + 18, yy, W - 24, 4, box('#f4f4f2', .5)) + L(x0 + 18, yy + 2, x1 - 6, yy + 2, st(INK, .3));
      for (const dr of doors.filter(d => d.exterior && d.kind === 'overhead')) {
        const h = d => Math.abs(dr.y1 - dr.y2) < .01, a = Math.min(dr.x1, dr.x2), b = Math.max(dr.x1, dr.x2);
        if (h() && a >= x0 - .1 && b <= x1 + .1) { const yy = Math.abs(dr.y1 - y1) < 1 ? y1 - 8 : y0; o += R(a + (b - a - 7) / 2, yy, 7, 8, box('#f4f4f2', .6)) + L(a + (b - a - 7) / 2, yy, a + (b - a + 7) / 2, yy + 8, st(GREY, .4)) + L(a + (b - a + 7) / 2, yy, a + (b - a - 7) / 2, yy + 8, st(GREY, .4)); }
      }
      o += R(x0 + 3, y0 + 3, 10, 7, box('#fff', .6)) + T(x0 + 8, y0 + 12, 'BALER', clamp(k * .75, 5, 7));
      break;
    }
    case 'vest': { // cart corrals
      for (let i = 0; i < 3; i++) o += R(x0 + 3 + i * 4, y0 + D * .35, 2.5, D * .5, st(GREY, .5, DASH));
      o += T(x0 + 8.5, y0 + D * .25, 'CARTS', clamp(k * .75, 5, 7));
      break;
    }
    case 'svc': o += R(x0 + 4, y0 + D - 8, W - 8, 3) + T(x0 + W / 2, y0 + D - 11, 'SERVICE DESK', clamp(k * .75, 5, 7)); break;
    case 'prep': { // work tables, a 3-compartment sink, the hood line where there is cooking
      for (let xx = x0 + 6; xx < x1 - 10; xx += 14) o += R(xx, y0 + D * .4, 8, 3);
      o += R(x0 + 3, y1 - 4, Math.min(12, W - 6), 2.5, box('#f4f4f2', .5)) + (/deli|bakery/i.test(r.name) ? R(x0 + W * .45, y1 - 6, Math.min(24, W * .45), 5, st(INK, .6, DASH)) : '');
      break;
    }
    case 'walkin': o += R(x0 + 1, y0 + 1, W - 2, D - 2, st(GREY, .6, DASH)) + R(x0 + W / 2 - 3, y1 - 3, 6, 1.5, box('#f4f4f2', .5)); break;
  }
  return o;
}

// ---------- storefront ----------
// back layer (under the doors and windows): towers, the raised parapet, wainscot, pilasters. front layer: canopies, signs.
// sd: the side drawn; X(s), Y(z): elevation coordinates (s along the face as seen, z up); A: face length; d: the design;
// name: the store's name for its sign
export function groceryFront(d, g, sd, X, Y, k, A, name, layer) {
  const H = groceryHeights(g), P = g.parapet, k1 = Math.max(.6, k * .12); let o = '';
  const R = (a, z0, b, z1, attr) => rect(X(Math.min(a, b)), Y(Math.max(z0, z1)), Math.abs(b - a) * k, Math.abs(z1 - z0) * k, attr);
  const stone = (a, z0, b, z1) => { let h = R(a, z0, b, z1, box('#e9e5dc', 1)); for (let z = z0 + 1.33; z < z1; z += 1.33) h += line(X(a), Y(z), X(b), Y(z), st(GREY, .3)); return h; };
  const store = (d.doors || []).filter(x => x.exterior && x.kind === 'storefront').map(x => [Math.min(x.x1, x.x2), Math.max(x.x1, x.x2)]).sort((a, b) => a[0] - b[0]);
  const byName = re => (d.rooms || []).find(r => re.test(r.name || '') && r.floor === 1);
  const towers = store.map(([a, b]) => { const c = (a + b) / 2, w = clamp(d.W * .11, 36, 52); return [c - w / 2, c + w / 2]; });
  if (sd === 'front') {
    if (layer === 'back') {
      o += stone(0, 0, A, 3.5); // wainscot
      if (towers.length >= 2) { const a = towers[0][1], b = towers[towers.length - 1][0]; o += R(a, P, b, H.raised, box('#f2f2f0', 1.2)) + R(a, H.raised, b, H.raised + .6, box('#cfd3d1', 1));
        const bays = Math.max(1, Math.round((b - a) / 24)), bw = (b - a) / bays;
        for (let i = 0; i < bays; i++) { const wx = a + i * bw + 3; o += R(wx, P - 6, wx + bw - 6, P + 2, 'fill="#e3eaee" stroke="#1b1e1f" stroke-width=".9"') + line(X(wx + (bw - 6) / 2), Y(P - 6), X(wx + (bw - 6) / 2), Y(P + 2), st(INK, .5)); if (i) o += R(a + i * bw - 1.5, 0, a + i * bw + 1.5, H.raised, box('#e2dfd7', .8)); } }
      const inRaised = s => towers.length >= 2 && s > towers[0][1] - 4 && s < towers[towers.length - 1][0] + 4;
      for (let s = 13; s < A - 6; s += 26) if (!towers.some(([a, b]) => s > a - 4 && s < b + 4) && !inRaised(s)) o += R(s - 1.5, 0, s + 1.5, P + 1.5, box('#e2dfd7', .8)) + R(s - 2, P + 1.5, s + 2, P + 2.2, box('#cfd3d1', .8));
      for (const [a, b] of towers) { // the tower: stone base, smooth upper panel with the sign, a projecting cornice, a tall glazed entry
        o += stone(a, 0, b, 20) + R(a, 20, b, H.tower, box('#f2f2f0', 1.4)) + R(a - 1.5, H.tower, b + 1.5, H.tower + 1.6, box('#cfd3d1', 1.2)) + R(a + 2, H.tower - 1.6, b - 2, H.tower - 1, box('#e2dfd7', .6));
        const c = (a + b) / 2, gw = (b - a) * .6; o += R(c - gw / 2, 0, c + gw / 2, 18, 'fill="#e3eaee" stroke="#1b1e1f" stroke-width="1.2"');
        for (let i = 1; i < 6; i++) o += line(X(c - gw / 2 + gw * i / 6), Y(0), X(c - gw / 2 + gw * i / 6), Y(18), st(INK, .6)); o += line(X(c - gw / 2), Y(10.5), X(c + gw / 2), Y(10.5), st(INK, .7));
      }
    } else {
      if (towers.length >= 2) { const a = towers[0][1], b = towers[towers.length - 1][0]; o += R(a, H.canopy, b, H.canopy + 1.5, box('#4d5457', 1)); for (let s = a + 12; s < b - 6; s += 24) o += line(X(s), Y(H.canopy + 1.5), X(s + 5), Y(H.canopy + 7), st(INK, .7)); }
      for (const [a, b] of towers) {
        const c = (a + b) / 2, sw = (b - a) * .78, sz = Math.min(7.5, sw / Math.max(3, String(name).length) * 1.45);
        o += R(a - 3, 18, b + 3, 19.6, box('#4d5457', 1)) + R(c - sw / 2, H.tower - 13, c + sw / 2, H.tower - 4, box('#fff', .8));
        o += text(X(c), Y(H.tower - 8.5), String(name).toUpperCase(), Math.max(8, sz * k), 'fill="' + RED + '" text-anchor="middle" dominant-baseline="central" font-weight="800" letter-spacing="1"');
      }
      for (const [re, word] of [[/pharmacy/i, 'PHARMACY'], [/curbside/i, 'CURBSIDE']]) { const r = byName(re); if (!r || r.y > 1) continue; const c = r.x + r.w / 2, w = Math.min(r.w * .8, word.length * 2.4);
        o += R(c - w / 2, 21, c + w / 2, 25, box('#fff', .7)) + text(X(c), Y(23), word, Math.max(6, 2.6 * k), 'fill="' + INK + '" text-anchor="middle" dominant-baseline="central" font-weight="700" letter-spacing="1"'); }
    }
  } else if (sd === 'back' && layer === 'front') { // dock seals, bumpers and a dock canopy at each dock door
    for (const dr of (d.doors || []).filter(x => x.exterior && x.kind === 'overhead' && Math.abs(x.y1 - x.y2) < .01 && Math.abs(x.y1 - d.D) < 1)) {
      const a = A - Math.max(dr.x1, dr.x2), b = A - Math.min(dr.x1, dr.x2);
      o += R(a - 1, 0, a, 12, box('#4d5457', .6)) + R(b, 0, b + 1, 12, box('#4d5457', .6)) + R(a - 1, 12, b + 1, 13.5, box('#4d5457', .6)) + R(a + .5, 3.2, a + 1.5, 4.5, box('#1b1e1f', .4)) + R(b - 1.5, 3.2, b - .5, 4.5, box('#1b1e1f', .4)) + R(a - 3, 15, b + 3, 16.2, box('#cfd3d1', .9));
    }
  } else if ((sd === 'left' || sd === 'right') && layer === 'back' && towers.length) { // the towers and raised parapet rising behind the side wall, at its front end
    const fr = sd === 'left' ? A : 0, dir = sd === 'left' ? -1 : 1;
    o += R(fr, P, fr + dir * 26, H.tower, box('#eceeed', 1)) + R(fr - dir * 1.5, H.tower, fr + dir * 27.5, H.tower + 1.6, box('#cfd3d1', 1));
    if (towers.length >= 2) o += R(fr + dir * 26, P, fr + dir * 34, H.raised, box('#eceeed', .8));
  }
  return o;
}
