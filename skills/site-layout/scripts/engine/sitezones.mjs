// Use zones drawn on a site (site plan › Draw area › Use zone): the user splits the site into areas and gives each a use
// (shops, apartments, homes, open space, future development, ...). Each zone is an element { kind: 'usezone', use, poly,
// name } kept on the plan (pinned) and passed to the layout engine with the easements (opts.keepout). The engine then
// lays out each zone as a site of its own with its own use (zonedOptions), the zones' layouts together making each
// option, the way a site cut by a road is laid out side by side (lib/sitelayout.mjs layoutSplit).
import * as S from './siteplan.mjs';
import polyclip from './vendor/polyclip.mjs';

// the uses a zone can take: [key, label]; the key is the engine's use (lib/siteplan.mjs USES), or open / future
export const ZONE_USES = [['retail', 'Retail / shops'], ['restaurant', 'Restaurants'], ['office', 'Office'], ['medical', 'Medical office'], ['hotel', 'Hotel'],
  ['multifamily', 'Apartments'], ['townhomes', 'Townhomes'], ['sfr', 'Single-family homes'], ['industrial', 'Industrial / flex'], ['storage', 'Self storage'],
  ['fuel', 'Gas station'], ['open', 'Open space'], ['future', 'Future development']];
export const ZONE_LABEL = Object.fromEntries(ZONE_USES);
const BUILT = u => !!S.USES[u] && u !== 'amenity' && u !== 'foodtrucks';
// a zone's map / sheet colour, by use (a light tint under the plan)
export const ZONE_TINT = { retail: '#d5822b', restaurant: '#e6a83a', office: '#3d7cc9', medical: '#2aa0a4', hotel: '#8e5bb5', multifamily: '#c9a227', townhomes: '#b5862b',
  sfr: '#8fae3f', industrial: '#6b6f78', storage: '#7d6a58', fuel: '#c43c8b', open: '#4f9d58', future: '#9a9a9a' };
export const zoneTint = u => ZONE_TINT[u] || '#888';
export const isZone = e => e?.kind === 'usezone';
// the drawn areas the engine is handed with the plan (opts.keepout): easements, proposed roads and use zones
export const isEngineArea = e => e?.kind === 'keepout' || e?.kind === 'usezone';
export const zoneName = (z, all = []) => z.name || (ZONE_LABEL[z.use] || 'Use') + ' zone' + (all.filter(q => isZone(q) && q.use === z.use).length > 1 ? ' ' + (all.filter(q => isZone(q) && q.use === z.use).indexOf(z) + 1) : '');

// a piece by its outline: x, y at its middle and w, d the box round it, as a piece drawn by hand (lib/sitetools.mjs areaPiece)
const areaEl = (e, poly) => { const p = poly.map(q => q.map(v => +(+v).toFixed(2))), c = S.centroid(p), xs = p.map(q => q[0]), ys = p.map(q => q[1]);
  return { ...e, poly: p, x: +c[0].toFixed(2), y: +c[1].toFixed(2), w: +(Math.max(...xs) - Math.min(...xs)).toFixed(2), d: +(Math.max(...ys) - Math.min(...ys)).toFixed(2), rot: 0 }; };
// a zone drawn on the plan: the element kept on it
export function zonePiece(plan, poly, id, use = 'retail', name = '') {
  const u = ZONE_LABEL[use] ? use : 'retail', n = 1 + (plan.elements || []).filter(e => isZone(e) && e.use === u).length;
  return { ...areaEl({ id, kind: 'usezone', use: u }, poly), pinned: true, name: name || (ZONE_LABEL[u] + ' zone' + (n > 1 ? ' ' + n : '')) };
}

const MIN_PIECE = 0.15 * 43560; // a sliver of a zone (past a road, under the setbacks) smaller than this isn't laid out
const cl = r => r.concat([r[0]]), ccw = r => S.signedArea(r) < 0 ? r.slice().reverse() : r;
// the land of each zone: the zone inside the site, less proposed roads and other gaps (a zone a road crosses is laid out
// on each side), less the zones drawn before it (zones drawn over each other: the earlier one keeps the overlap)
export function zoneLand(plan, zones, gaps = []) {
  const site = plan.ring || [], taken = [], out = [];
  for (const z of zones) {
    let parts = []; try {
      const minus = [...gaps.map(g => cl(S.grow(ccw(S.shapeOf(g)), 4))), ...taken.map(cl)];
      const inSite = polyclip.intersection([cl(ccw(site))], [cl(ccw(S.shapeOf(z)))]);
      parts = (minus.length ? polyclip.difference(inSite, ...minus.map(r => [r])) : inSite).map(pg => S.tidyRing(pg[0].slice(0, -1), 0.3)).filter(r => r.length >= 3);
    } catch (e) { parts = []; }
    taken.push(...parts); out.push({ zone: z, parts: parts.filter(r => S.ringArea(r) >= MIN_PIECE).sort((a, b) => S.ringArea(b) - S.ringArea(a)) });
  }
  return out;
}

// the program for one zone's piece: the sizes on the zone, else the program's for its use shared by area across the
// pieces of that use, else as many as fit. The program's other settings (parking ratio, floors, ...) come along when it
// is for the same use.
export function zoneProgram(raw, use, share, z = {}) {
  const P = raw || {}, sc = (v, min) => +v > 0 ? Math.max(min, Math.round(v * share)) : null;
  const zs = Array.isArray(P.zones) ? P.zones.filter(q => q?.use === use) : [], src = zs[0] || (P.use === use && !Array.isArray(P.zones) ? P : null);
  const { zones, parcels, ...base } = src === P ? P : {}; void zones; void parcels;
  const q = { ...base, use, gfa: +z.gfa > 0 ? +z.gfa : src ? sc(src.gfa, 500) : null, units: +z.units > 0 ? +z.units : src ? sc(src.units, 1) : null, buildings: src ? sc(src.buildings, 1) : null };
  if (+z.floors > 0) q.floors = +z.floors; else if (src?.floors) q.floors = src.floors;
  if (src && src !== P) for (const k of ['homeKind', 'pads', 'fuel', 'items']) if (src[k] != null) q[k] = src[k];
  for (const k of Object.keys(q)) if (q[k] == null) delete q[k];
  return q;
}

// the edge a piece fronts: one on the plan's street, else on another street of the plan, else along a proposed road or
// gap, else the longest edge on the lot line, else its longest edge. { front, streets, on: 'street' | 'road' | 'lot' | 'inside' }
function frontOf(plan, r, gaps) {
  const ring = plan.ring, f = plan.front ?? S.longestEdge(ring), nE = r.length, len = i => Math.hypot(r[(i + 1) % nE][0] - r[i][0], r[(i + 1) % nE][1] - r[i][1]), mid = i => [(r[i][0] + r[(i + 1) % nE][0]) / 2, (r[i][1] + r[(i + 1) % nE][1]) / 2];
  const onEdge = (i, k) => S.segDist(r[i], ring[k], ring[(k + 1) % ring.length]) < 3 && S.segDist(r[(i + 1) % nE], ring[k], ring[(k + 1) % ring.length]) < 3;
  const streets = (plan.streets || []).map(Number).filter(k => k !== f), byLen = ok => r.map((_, i) => i).filter(i => len(i) > 20 && ok(i)).sort((a, b) => len(b) - len(a));
  const nearGap = i => gaps.some(g => { const s = S.shapeOf(g), m = mid(i); return S.inRing(m, s) || s.some((a, k) => S.segDist(m, a, s[(k + 1) % s.length]) < 10); });
  const onFront = byLen(i => onEdge(i, f)), onStreet = byLen(i => streets.some(k => onEdge(i, k))), onRoad = byLen(nearGap), onLot = byLen(i => ring.some((_, k) => onEdge(i, k)));
  const front = onFront[0] ?? onStreet[0] ?? onRoad[0] ?? onLot[0] ?? S.longestEdge(r);
  const st = [...new Set([...onFront, ...onStreet, ...onRoad])].filter(i => i !== front);
  return { front, streets: st, on: onFront.length ? 'street' : onStreet.length ? 'street' : onRoad.length ? 'road' : onLot.length ? 'lot' : 'inside' };
}

// a zone with no street frontage (apartments behind the shops on the frontage): an access strip W ft wide from the
// plan's street, through the zones in front of it, so it is laid out as a flag lot with its entry drive up the strip
// (lib/sitestem.mjs). The strip runs square to the street, as near a side lot line as it can (not splitting the zone it
// crosses down the middle), only across land of built zones on the street. -> the strip ring, or null
export const ACCESS_W = 60;
export function accessStrip(plan, piece, through, blocked = [], W = ACCESS_W) {
  const ring = plan.ring, n = ring.length, f = plan.front ?? S.longestEdge(ring), a = ring[f], b = ring[(f + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!(L > W + 30)) return null;
  const t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], o = S.outwardOf(ring, f), nIn = [-o[0], -o[1]], xy = (u, v) => [a[0] + t[0] * u + nIn[0] * v, a[1] + t[1] * u + nIn[1] * v];
  const uv = p => [(p[0] - a[0]) * t[0] + (p[1] - a[1]) * t[1], (p[0] - a[0]) * nIn[0] + (p[1] - a[1]) * nIn[1]];
  const area = mp => mp.reduce((s, pg) => s + Math.abs(S.signedArea(pg[0].slice(0, -1))) - pg.slice(1).reduce((h, r) => h + Math.abs(S.signedArea(r.slice(0, -1))), 0), 0);
  const I = (x, y) => { try { return area(polyclip.intersection([cl(ccw(x))], [cl(ccw(y))])); } catch { return Infinity; } };
  const P = piece.map(uv), u0 = Math.min(...P.map(p => p[0])), u1 = Math.max(...P.map(p => p[0])), lo = Math.max(12 + W / 2, u0 + W / 2), hi = Math.min(L - 12 - W / 2, u1 - W / 2); if (!(hi >= lo)) return null;
  const cand = []; for (let s = lo; s <= hi + 0.01; s += 10) cand.push(s); cand.sort((x, y) => Math.min(x, L - x) - Math.min(y, L - y));
  for (const s of cand) {
    const vNear = Math.min(...P.filter(p => Math.abs(p[0] - s) < W).map(p => p[1]).concat([Infinity])), vEnd = (isFinite(vNear) ? vNear : Math.min(...P.map(p => p[1]))) + 40;
    const strip = [xy(s - W / 2, 0), xy(s + W / 2, 0), xy(s + W / 2, vEnd), xy(s - W / 2, vEnd)], A = W * vEnd;
    if (I(strip, ring) < A * 0.98 || I(strip, piece) < 30 * W) continue;
    if (blocked.some(r => I(strip, r) > 1)) continue;
    const rest = A - I(strip, piece); if (through.reduce((t2, r) => t2 + I(strip, r), 0) < rest - W * 2) continue; // (all the way across built land on the street)
    return strip;
  }
  return null;
}
const unionRing = (a, b) => { try { return polyclip.union([cl(ccw(a))], [cl(ccw(b))]).map(pg => S.tidyRing(pg[0].slice(0, -1), 0.3)).sort((x, y) => S.ringArea(y) - S.ringArea(x))[0] || a; } catch { return a; } };
const minusRing = (a, b) => { try { return polyclip.difference([cl(ccw(a))], [cl(ccw(b))]).map(pg => S.tidyRing(pg[0].slice(0, -1), 0.3)).filter(r => r.length >= 3 && S.ringArea(r) >= MIN_PIECE); } catch { return [a]; } };

// the layouts of a plan with use zones drawn on it: each zone's land laid out as a site of its own with its use (T:
// { layoutOptions } from lib/sitelayout.mjs). [] when no zone can be laid out.
export function zonedOptions(plan0, programIn, opts, T) {
  const all = opts.keepout || [], zones = all.filter(isZone), others = all.filter(e => !isZone(e)), gaps = others.filter(e => e.gap);
  if (!zones.length) return [];
  const land = zoneLand(plan0, zones, gaps), built = land.filter(x => BUILT(x.zone.use) && x.parts.length);
  const areaOf = u => built.filter(x => x.zone.use === u).reduce((t, x) => t + x.parts.reduce((s, r) => s + S.ringArea(r), 0), 0);
  const pieces = built.flatMap(x => x.parts.map(r => ({ zone: x.zone, ring: r, share: S.ringArea(r) / (areaOf(x.zone.use) || 1) }))).sort((a, b) => S.ringArea(b.ring) - S.ringArea(a.ring));
  const notes = [], green = [], gapsOf = gaps;
  // zones with no way in from a street get an access strip across the street zones in front of them
  { const fr0 = pieces.map(pc => frontOf(plan0, pc.ring, gapsOf)), open = land.filter(x => !BUILT(x.zone.use)).flatMap(x => x.parts), ko = others.filter(e => !e.gap).map(e => S.shapeOf(e));
    pieces.forEach((pc, i) => { if (fr0[i].on === 'street' || fr0[i].on === 'road') return;
      const through = pieces.filter((q, j) => j !== i && fr0[j].on === 'street').map(q => q.ring), blocked = [...open, ...ko, ...pieces.filter((q, j) => j !== i && fr0[j].on !== 'street').map(q => q.ring)];
      const st = accessStrip(plan0, pc.ring, through, blocked); if (!st) return;
      pc.ring = unionRing(pc.ring, st); pc.access = true;
      for (let j = 0; j < pieces.length; j++) if (j !== i && fr0[j].on === 'street') { const rest = minusRing(pieces[j].ring, S.grow(ccw(st), 6)); if (rest.length) { pieces[j].ring = rest[0]; for (const r of rest.slice(1)) pieces.push({ ...pieces[j], ring: r, share: pieces[j].share * S.ringArea(r) / (S.ringArea(rest[0]) + S.ringArea(r)) }); } } }); }
  for (const x of land) if (x.zone.use === 'open') x.parts.forEach((r, i) => green.push(areaEl({ id: 'zg-' + x.zone.id + '-' + i, kind: 'green', name: x.zone.name || 'Open space', note: 'Open space (use zone)' }, S.grow(ccw(r), -0.5)))); // (half a foot in from the lot line it runs along: never read as crossing it)
  const runs = pieces.map(pc => {
    const fr = frontOf(plan0, pc.ring, gaps), prog = zoneProgram(programIn, pc.zone.use, pc.share, pc.zone), inside = others.filter(e => !e.gap && S.shapeOf(e).some(p => S.inRing(p, pc.ring)));
    if (pc.access) notes.push((pc.zone.name || zoneName(pc.zone, zones)) + ' has no street frontage of its own: its entry drive runs up a ' + ACCESS_W + ' ft access strip from the street across the zone in front of it.');
    else if (fr.on !== 'street' && fr.on !== 'road') notes.push((pc.zone.name || zoneName(pc.zone, zones)) + ' has no street frontage and no room for an access strip to it: it needs a cross-access easement across the zones round it.');
    let out = []; try { out = T.layoutOptions({ ...plan0, ring: pc.ring, front: fr.front, frontGuess: false, streets: fr.streets, streetsSet: true, zones: [], elements: [], ...(+pc.zone.units > 0 || +pc.zone.gfa > 0 ? { params: { ...(plan0.params || {}), fill: false } } : {}) }, prog, { ...opts, keepout: inside.length ? inside : null, zonesDone: true, splitDone: true, parcels: null, perParcel: false }).filter(o => o.elements?.length); } catch (e) { out = []; }
    if (!out.length) notes.push('Nothing fit in ' + (pc.zone.name || zoneName(pc.zone, zones)) + ' (' + (S.ringArea(pc.ring) / 43560).toFixed(2) + ' ac) as ' + (ZONE_LABEL[pc.zone.use] || pc.zone.use).toLowerCase() + '.');
    return { pc, out };
  });
  const lead = runs.find(r => r.out.length); if (!lead && !green.length) return [];
  const n = Math.max(1, ...runs.map(r => r.out.length)), ko = all.map(e => ({ ...e, pinned: true }));
  const uses = [...new Set(pieces.map(p => p.zone.use))], raw = programIn || {};
  const program = uses.length === 1 ? { ...zoneProgram(raw, uses[0], 1), use: uses[0] } : uses.length ? { use: uses[0], zones: uses.slice(0, 6).map(u => ({ ...zoneProgram(raw, u, 1), partName: zones.filter(z => z.use === u).map(z => z.name).find(Boolean) || null })) } : { ...(raw || {}) };
  const out = [];
  for (let i = 0; i < n; i++) {
    const ids = new Set(), els = [], drawn = [], parts = runs.filter(r => r.out.length).map(r => ({ pc: r.pc, o: r.out[i] || r.out[0] }));
    parts.forEach(({ pc, o }, k) => {
      for (const e of o.elements) { if (e.kind === 'keepout' || e.kind === 'usezone') continue; const id0 = e.id != null && ids.has(e.id) ? e.id + 'z' + k + '-' + els.length : e.id; if (id0 != null) ids.add(id0); els.push({ ...(id0 === e.id ? e : { ...e, id: id0 }), zone: uses.length > 1 ? uses.indexOf(pc.zone.use) : e.zone }); }
      drawn.push({ ring: pc.ring, use: pc.zone.use, name: pc.zone.name || zoneName(pc.zone, zones), zone: uses.length > 1 ? uses.indexOf(pc.zone.use) : null, drawn: true });
    });
    const { recipe, placements, phi, sizes, deadSf, ...o0 } = (parts[0] || {}).o || {}; void recipe; void placements; void phi; void sizes; void deadSf; // (the first zone's own layout recipe and placements describe its piece, not the site)
    out.push({ ...o0, name: o0.name || 'Zoned layout', elements: els.concat(green.map(g => ({ ...g })), ko.map(e => ({ ...e }))), zones: drawn, program,
      score: parts.reduce((t, x) => t + (x.o.score || 0), 0),
      notes: ['Laid out by the use zones drawn on the site: ' + zones.map(z => (z.name || zoneName(z, zones)) + ' (' + (ZONE_LABEL[z.use] || z.use).toLowerCase() + ')').join(', ') + '.', ...notes, ...(o0.notes || []).slice(0, 3)] });
  }
  return out;
}
