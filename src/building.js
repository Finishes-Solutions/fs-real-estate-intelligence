// 3D buildings (OpenStreetMap footprints + heights from the MapTiler vector tiles) and the building click-in panel:
// parcel (TxGIO StratMap, via /api/building), businesses (OpenStreetMap), street-level photo (Mapillary, optional),
// TABS filings on the parcel, census tract snapshot, and an orbit camera. All sources are free.
import { floorsFromHeight, plausibleHeight } from './lib/height.mjs';
import { joinPieces, partAt, inGeom, offsetGeom, labelPoint, sameSelection, withTileParcel } from './lib/footprint.mjs';
import { groundClick } from './lib/cardclick.mjs';
import { siteLabel } from './lib/sitelabel.mjs';

export function initBuildings(ctx) {
  const { map, esc, fmtM, fmtN, F } = ctx, card = document.getElementById('card');
  const toggle = document.getElementById('lyBldg');
  let on = true, cur = null, orbitRaf = 0, market = null, marketP = null;
  // the buildings and parcels selected together are the card's building tabs (src/cardtabs.js); cur is the one shown
  const selected = () => { const l = (ctx.tabs?.list('building') || []).map(t => t.ref).filter(Boolean); return l.length ? l : cur ? [cur] : []; };
  const bid = b => 'b:' + b.center[0].toFixed(5) + ',' + b.center[1].toFixed(5);
  try { on = localStorage.getItem('fs-3d') !== '0'; } catch (e) {}
  toggle.checked = on;
  // each selected lot's colour when "Colour selected lots" is on (the first is the selection green); a site plan made from
  // them draws the merged site as one, and the selection (these fills with it) is hidden under the plan
  const LOT_COLORS = ['#10a37f', '#2f6bff', '#e8590c', '#9c36b5', '#d6336c', '#0c8599', '#f59f00', '#5c940d'];
  const lotToggle = document.getElementById('lyLotFill');
  let lotFill = false; try { lotFill = localStorage.getItem('fs-lotfill') === '1'; } catch (e) {}
  if (lotToggle) { lotToggle.checked = lotFill; lotToggle.onchange = () => {
    lotFill = lotToggle.checked; try { localStorage.setItem('fs-lotfill', lotFill ? '1' : '0'); } catch (e) {}
    highlight(); }; }

  const vectorSource = () => { const s = map.getStyle()?.sources || {}; return Object.keys(s).find(id => s[id].type === 'vector' && /maptiler|openmaptiles|planet/i.test(id + (s[id].url || ''))); };
  const colors = () => ({ fill: '#d5dadb', sel: '#10a37f', sel2: '#9fd4b2' });
  const H = ['coalesce', ['get', 'render_height'], ['get', 'height'], 6], B = ['coalesce', ['get', 'render_min_height'], ['get', 'min_height'], 0];

  function addLayers() {
    const src = vectorSource(); if (!src || map.getLayer('fs-bldg')) return;
    const c = colors(), before = map.getLayer('sel-fill') ? 'sel-fill' : undefined;
    // the basemap's own 3D buildings (OpenFreeMap's building-3d, some MapTiler styles) would sit in the same place as ours
    // and flicker against them and the selection: ours replace them
    for (const l of map.getStyle()?.layers || []) if (l.type === 'fill-extrusion' && !l.id.startsWith('fs-')) try { map.setLayoutProperty(l.id, 'visibility', 'none'); } catch (e) {}
    map.addLayer({ id: 'fs-bldg', type: 'fill-extrusion', source: src, 'source-layer': 'building', minzoom: 13, layout: { visibility: on ? 'visible' : 'none' },
      paint: { 'fill-extrusion-color': c.fill, 'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 13, 0, 14.5, H], 'fill-extrusion-base': B, 'fill-extrusion-opacity': .85 } }, before);
    if (!map.getSource('fs-bsel')) map.addSource('fs-bsel', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    // selected buildings: drawn half a metre outside every wall and a little taller than the base building so the two never
    // z-fight (flicker) while zooming or orbiting. The one shown is bright green and rises out of the ground when picked;
    // the others in the selection are a lighter green, numbered like their tabs. A soft glow pulses around its base.
    map.addLayer({ id: 'fs-bglow', type: 'line', source: 'fs-bsel', filter: ['==', ['get', 'k'], 'g'], paint: { 'line-color': c.sel, 'line-width': 8, 'line-blur': 6, 'line-opacity': .35 } }, before);
    map.addLayer({ id: 'fs-bsel', type: 'fill-extrusion', source: 'fs-bsel', filter: ['==', ['get', 'k'], 'b'], paint: { 'fill-extrusion-color': ['case', ['==', ['get', 'a'], 1], c.sel, c.sel2], 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-base': ['get', 'b'], 'fill-extrusion-opacity': 1 } }, before);
    if (!map.getSource('fs-bhov')) map.addSource('fs-bhov', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({ id: 'fs-bhov', type: 'line', source: 'fs-bhov', minzoom: 13, paint: { 'line-color': c.sel, 'line-width': 2, 'line-opacity': .9 } }, before);
    // "Colour selected lots" (Layers panel, off by default): each picked lot washed in its own colour under its outline
    map.addLayer({ id: 'fs-pfill', type: 'fill', source: 'fs-bsel', filter: ['all', ['==', ['get', 'k'], 'p'], ['has', 'oc']], paint: { 'fill-color': ['get', 'c'], 'fill-opacity': ['case', ['==', ['get', 'a'], 1], 0.28, 0.16] } }, before);
    map.addLayer({ id: 'fs-psel', type: 'line', source: 'fs-bsel', filter: ['==', ['get', 'k'], 'p'], paint: { 'line-color': ['coalesce', ['get', 'oc'], c.sel], 'line-width': ['case', ['==', ['get', 'a'], 1], 2.4, 1.6], 'line-opacity': ['case', ['==', ['get', 'a'], 1], 1, 0.5], 'line-dasharray': [2, 1.5] } }, before);
    map.addLayer({ id: 'fs-bnumc', type: 'circle', source: 'fs-bsel', filter: ['==', ['get', 'k'], 'n'], paint: { 'circle-radius': 11, 'circle-color': ['case', ['==', ['get', 'a'], 1], ['coalesce', ['get', 'oc'], c.sel], '#ffffff'], 'circle-stroke-color': ['coalesce', ['get', 'oc'], c.sel], 'circle-stroke-width': 2, 'circle-pitch-alignment': 'viewport' } });
    map.addLayer({ id: 'fs-bnum', type: 'symbol', source: 'fs-bsel', filter: ['==', ['get', 'k'], 'n'], layout: { 'text-field': ['to-string', ['get', 'n']], 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'text-allow-overlap': true, 'text-ignore-placement': true },
      paint: { 'text-color': ['case', ['==', ['get', 'a'], 1], '#ffffff', ['coalesce', ['get', 'oc'], c.sel]] } });
    if (cur) highlight();
  }
  ctx.onOverlays(addLayers);
  toggle.onchange = () => {
    on = toggle.checked; try { localStorage.setItem('fs-3d', on ? '1' : '0'); } catch (e) {}
    if (map.getLayer('fs-bldg')) map.setLayoutProperty('fs-bldg', 'visibility', on ? 'visible' : 'none');
    if (on && map.getZoom() >= 14 && map.getPitch() < 20) map.easeTo({ pitch: 50, duration: 600 });
  };
  if (!vectorSource() && map.isStyleLoaded()) toggle.closest('label').title = 'This basemap has no building data';

  let lastActive = null;
  function highlight() {
    const s = map.getSource('fs-bsel'); if (!s) return;
    const feats = [], list = selected(), many = list.length > 1, all = ctx.tabs?.active()?.id === 'b:all';
    list.forEach((b, i) => {
      const a = b === cur || all ? 1 : 0;
      if (b.footprint) { feats.push({ type: 'Feature', properties: { k: 'b', a, h: (b.height || 6) + 0.6, b: b.base || 0 }, geometry: offsetGeom(b.footprint, 0.5) });
        if (b === cur) feats.push({ type: 'Feature', properties: { k: 'g' }, geometry: b.footprint }); }
      // the shown one's parcel(s); a parcel picked as open ground keeps a faint outline while another tab is shown
      if (a || !b.footprint) for (const p of b.d?.parcels?.length ? b.d.parcels : b.parcel ? [b.parcel] : []) if (p.geometry) feats.push({ type: 'Feature', properties: { k: 'p', a, c: LOT_COLORS[i % LOT_COLORS.length], ...(lotFill ? { oc: LOT_COLORS[i % LOT_COLORS.length] } : {}) }, geometry: p.geometry });
      if (many) feats.push({ type: 'Feature', properties: { k: 'n', n: i + 1, a, ...(lotFill ? { oc: LOT_COLORS[i % LOT_COLORS.length] } : {}) }, geometry: { type: 'Point', coordinates: numberAt(b) } });
    });
    s.setData({ type: 'FeatureCollection', features: feats });
    if (cur && cur !== lastActive) { lastActive = cur; reveal(); } else if (!cur) lastActive = null;
  }
  // the shown building rises out of the ground and its glow pulses twice (skipped with reduced motion)
  let revealRaf = 0;
  function reveal() {
    cancelAnimationFrame(revealRaf); if (!map.getLayer('fs-bsel')) return;
    const H0 = ['get', 'h'], set = (k, g) => { try { map.setPaintProperty('fs-bsel', 'fill-extrusion-height', k >= 1 ? H0 : ['case', ['==', ['get', 'a'], 1], ['*', H0, k], H0]); map.setPaintProperty('fs-bglow', 'line-width', 8 + g * 14); map.setPaintProperty('fs-bglow', 'line-opacity', .35 + g * .45); } catch (e) {} };
    if (ctx.reduceMotion) { set(1, 0); return; }
    const t0 = performance.now(), RISE = 650, GLOW = 1800;
    const step = t => { const r = Math.min(1, (t - t0) / RISE), e = 1 - Math.pow(1 - r, 3), gp = Math.min(1, (t - t0) / GLOW), g = gp < 1 ? Math.max(0, Math.sin(gp * Math.PI * 2 - Math.PI / 2) * .5 + .5) * (1 - gp) : 0;
      set(e, g); if (gp < 1) revealRaf = requestAnimationFrame(step); };
    revealRaf = requestAnimationFrame(step);
  }
  // the number of a selected building sits in the middle of its outline; open ground's in the middle of the parcel clicked
  // (the click point until the parcel has loaded)
  function numberAt(b) {
    const g = b.footprint || (b.d?.parcels || []).find(p => p.geometry && inGeom(b.center, p.geometry))?.geometry || b.parcel?.geometry;
    if (!g) return b.center;
    if (b._lp?.g !== g) b._lp = { g, p: labelPoint(g) || b.center };
    return b._lp.p;
  }
  function stopOrbit() { cancelAnimationFrame(orbitRaf); orbitRaf = 0; const o = card.querySelector('#bOrbit'); if (o) { o.classList.remove('on'); o.firstChild.textContent = 'Orbit view'; } }
  ['mousedown', 'touchstart', 'wheel', 'dragstart'].forEach(ev => map.on(ev, () => orbitRaf && stopOrbit()));
  ctx.onOrbitStop?.(stopOrbit);
  function orbit() {
    if (orbitRaf || card.querySelector('#bOrbit.on')) { stopOrbit(); return; }
    const o = card.querySelector('#bOrbit'); if (o) { o.classList.add('on'); o.firstChild.textContent = 'Stop orbit'; }
    map.easeTo({ center: cur.center, zoom: Math.max(map.getZoom(), 17), pitch: 62, duration: 1200 });
    // each step is a jumpTo, which would cancel any other camera move: give way the moment something else eases the map
    const step = () => { if (map.isEasing()) { stopOrbit(); return; } map.setBearing((map.getBearing() + 0.12) % 360); orbitRaf = requestAnimationFrame(step); };
    map.once('moveend', () => { if (card.querySelector('#bOrbit.on') && !map.isEasing()) orbitRaf = requestAnimationFrame(step); });
  }
  ctx.onCardClose(() => { stopOrbit(); cur = null; highlight(); });
  ctx.tabs?.onChange(() => { const a = ctx.tabs.active(); if (a && a.kind !== 'building') { if (cur) { cur = null; } } highlight(); syncAll(); });

  // The building under the click from the map's tiles (lib/footprint.mjs): the polygon under the click, plus its
  // continuation in neighbouring tiles when a tile edge cuts it. A tile feature id is NOT one building (a feature can
  // hold many separate neighbours), so pieces are only joined when they meet along a tile edge.
  // (The OpenStreetMap outline from /api/building replaces this once it arrives.)
  function wholeFootprint(hit, pt) {
    const piece = partAt(hit.geometry, pt); if (hit.id == null || !hit.source) return piece;
    let pieces = []; try { pieces = map.querySourceFeatures(hit.source, { sourceLayer: hit.sourceLayer, filter: ['==', ['id'], hit.id] }); } catch (e) { return piece; }
    return joinPieces(pieces.map(p => ({ z: p._z, x: p._x, y: p._y, geometry: p.geometry })), pt) || piece;
  }
  // the parcel drawn on the map under a point (the Parcels layer's lines: Regrid's tiles, src/regrid.js): its account, owner,
  // address and outline, or null when that layer isn't on or loaded there. These are the parcels people see and click;
  // the outline is the polygon under the point plus its continuation across tile edges (lib/footprint.mjs), never every
  // piece that shares a feature id.
  function tileParcel(c) {
    if (!map.getSource('regrid') || !map.getLayer('regrid-lines')) return null;
    let fs = []; try { fs = map.querySourceFeatures('regrid', { sourceLayer: 'parcels' }); } catch (e) { return null; }
    const hit = fs.find(f => { const g = partAt(f.geometry, c); return g && inGeom(c, g); }); if (!hit) return null;
    const pr = hit.properties || {}, key = pr.ll_uuid || pr.parcelnumb, kOf = f => f.properties?.ll_uuid || f.properties?.parcelnumb;
    const g = joinPieces(fs.filter(f => key ? kOf(f) === key : f === hit).map(f => ({ z: f._z, x: f._x, y: f._y, geometry: f.geometry })), c) || partAt(hit.geometry, c);
    return g ? { apn: pr.parcelnumb ? String(pr.parcelnumb) : null, uuid: pr.ll_uuid || null, owner: pr.owner || null, address: pr.address || null, geometry: g } : null;
  }
  ctx.tileParcelAt = tileParcel;
  const loadMarket = () => marketP ||= fetch('data/market.json').then(r => r.ok ? r.json() : null).catch(() => null).then(m => market = m);

  // returns true when the click hit a building (so the map doesn't treat it as a click on empty ground)
  // Shift-click (or "Select multiple" on the card) adds buildings — or a bare parcel where there is no building — to a selection.
  ctx.mapClickHandlers.push(e => {
    const adding = !!ctx.tabs?.adding(e) && (ctx.tabs?.count() || 0) > 0, c = [e.lngLat.lng, e.lngLat.lat];
    const hit = on && map.getLayer('fs-bldg') ? map.queryRenderedFeatures(e.point, { layers: ['fs-bldg'] })[0] : null;
    if (!hit) {
      // property-first: a click on open ground at street zoom opens that parcel, also with a card open (the next lot takes one
      // click). Only a click inside the property the card already shows, or at a wide zoom, closes the card (lib/cardclick.mjs)
      const shown = card.classList.contains('open') && cur && card.querySelector('#bParcel') ? [cur.footprint, cur.parcel?.geometry, ...(cur.d?.parcels || []).map(p => p.geometry)] : [];
      const act = groundClick({ adding, zoom: map.getZoom(), cardOpen: card.classList.contains('open'), point: c, shapes: shown });
      if (act === 'add') { add({ footprint: null, height: null, base: 0, center: c, tile: tileParcel(c) }); return true; }
      if (act === 'open') { open({ footprint: null, height: null, base: 0, center: c, tile: tileParcel(c) }); return true; }
      // too far out for parcels: say so (and offer to go there) instead of doing nothing
      if (!adding && !card.classList.contains('open') && map.getZoom() < 16) ctx.toast('Zoom in to street level to open a property.', { action: { label: 'Zoom in here', run: () => map.flyTo({ center: c, zoom: 17, duration: ctx.reduceMotion ? 0 : 900 }) } });
      return false;
    }
    const b = { footprint: wholeFootprint(hit, c), piece: partAt(hit.geometry, c), height: +hit.properties.render_height || +hit.properties.height || null, base: +hit.properties.render_min_height || 0, center: c };
    if (adding) add(b); else open(b);
    return true;
  });
  // open the building at a point (search results, the assistant). Needs the 3D layer rendered there (zoom 14+).
  ctx.buildingAt = c => {
    if (!map.getLayer('fs-bldg')) return null;
    const p = map.project(c), hit = map.queryRenderedFeatures([[p.x - 3, p.y - 3], [p.x + 3, p.y + 3]], { layers: ['fs-bldg'] }).find(h => inGeom(c, partAt(h.geometry, c))) ;
    if (!hit) return null;
    const b = { footprint: wholeFootprint(hit, c), piece: partAt(hit.geometry, c), height: +hit.properties.render_height || +hit.properties.height || null, base: +hit.properties.render_min_height || 0, center: c };
    open(b); return b;
  };
  // desktop: a building cursor and outline show which building a click will open
  const CURSOR = 'var(--cur-building)'; // src/cursors.js
  let hovT = 0;
  map.on('mousemove', e => {
    if (matchMedia('(pointer: coarse)').matches || !on || !map.getLayer('fs-bldg') || ctx.mode() !== 'pan') return;
    cancelAnimationFrame(hovT); hovT = requestAnimationFrame(() => {
      const canvas = map.getCanvas(), src = map.getSource('fs-bhov');
      if (map.queryRenderedFeatures(e.point, { layers: ['filings'] }).length) { src?.setData({ type: 'FeatureCollection', features: [] }); return; }
      const hit = map.queryRenderedFeatures(e.point, { layers: ['fs-bldg'] })[0], g = hit && partAt(hit.geometry, [e.lngLat.lng, e.lngLat.lat]);
      canvas.style.cursor = g ? CURSOR : '';
      src?.setData({ type: 'FeatureCollection', features: g ? [{ type: 'Feature', properties: {}, geometry: g }] : [] });
    });
  });
  map.getCanvas().addEventListener('mouseleave', () => map.getSource('fs-bhov')?.setData({ type: 'FeatureCollection', features: [] }));

  ctx.currentBuilding = () => cur && { center: cur.center, height: cur.height, title: card.querySelector('#bTitle')?.textContent, parcel: cur.d?.parcel || cur.parcel || null };
  ctx.openBuildingAt = (lngLat, footprint) => open({ footprint: footprint || null, height: null, base: 0, center: lngLat, tile: footprint ? null : tileParcel(lngLat) });

  // ---------- sizes, height, floors ----------
  // footprint area in sq ft (local flat projection; exact enough for a building)
  function sqft(g) {
    if (!g) return 0; const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
    const ringA = r => { const k = Math.cos(r[0][1] * Math.PI / 180) * 111320, m = 110540; let s2 = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s2 += (r[j][0] * k) * (r[i][1] * m) - (r[i][0] * k) * (r[j][1] * m); return Math.abs(s2) / 2; };
    return Math.round(polys.reduce((t, p) => t + ringA(p[0]) - p.slice(1).reduce((h, r) => h + ringA(r), 0), 0) * 10.7639);
  }
  // best height and floor count, with where each number came from
  function stats(b) {
    const d = b.d || {}, lid = d.height, osm = d.osm, p = d.parcel || b.parcel, fp = sqft(b.footprint);
    const lidYear = lid?.date ? +lid.date.slice(0, 4) : null, built = +(p?.yearBuilt || 0);
    const lidRaw = !!b.footprint && lid?.source === '3dep-lidar' && lid.height_m > 2 && !(built && lidYear && built > lidYear);
    const sane = lidRaw ? plausibleHeight(lid.height_m, { mapHeight: b.height && b.height !== 6 ? b.height - (b.base || 0) : null, levels: osm?.levels, stories: p?.stories }) : { ok: false };
    const lidOk = lidRaw && sane.ok;
    let h = null, hSrc = '';
    if (lidOk) { h = lid.height_m; hSrc = 'USGS lidar ' + lidYear; }
    else if (osm?.height_m) { h = osm.height_m; hSrc = 'OpenStreetMap'; }
    else if (b.height && b.height !== 6) { h = b.height - (b.base || 0); hSrc = 'map data (estimate)'; }
    let fl = null, fSrc = '';
    if (osm?.levels) { fl = osm.levels; fSrc = 'OpenStreetMap'; }
    else if (p?.stories) { fl = p.stories; fSrc = 'appraisal record'; }
    else if (h && b.footprint) { fl = floorsFromHeight(h, (osm?.use || '') + ' ' + (p?.landUse || '')); fSrc = 'estimated from height'; }
    const note = lidRaw && !sane.ok ? 'The ' + lidYear + ' lidar reading here (' + ft(lid.height_m) + ') looks wrong: ' + sane.why + ', so it is not used.'
      : lid?.source === '3dep-lidar' && built && lidYear && built > lidYear ? 'Built ' + built + ', after the ' + lidYear + ' lidar survey, so the lidar height is not used.'
      : lid?.source === '3dep-lidar' && !(lid.height_m > 2) && b.footprint ? 'The ' + lidYear + ' lidar shows no structure here: likely built or rebuilt since.' : '';
    return { fp, h, hSrc, fl, fSrc, gfa: fp && fl ? fp * fl : null, apprSqft: p?.buildingSqft || null, note, lidMax: lidOk && lid.max_m > lid.height_m + 6 ? lid.max_m : null };
  }
  const ft = m => Math.round(m * 3.281).toLocaleString('en-US') + ' ft';
  function sizeRows(b) {
    const s = stats(b), r = [];
    if (s.fp) r.push(['Footprint', fmtN(s.fp) + ' sq ft']);
    if (s.apprSqft) r.push(['Building area', fmtN(s.apprSqft) + ' sq ft <span class="sc">(appraisal record)</span>']);
    if (s.gfa) r.push(['Est. floor area', '~' + fmtN(s.gfa) + ' sq ft <span class="sc">(footprint × ' + s.fl + ' floor' + (s.fl > 1 ? 's' : '') + ')</span>']);
    if (s.h) r.push(['Height', ft(s.h) + (s.lidMax ? ' · ' + ft(s.lidMax) + ' to the top' : '') + ' <span class="sc">(' + esc(s.hSrc) + ')</span>']);
    if (s.fl) r.push(['Floors', (s.fSrc === 'estimated from height' ? '~' : '') + s.fl + ' <span class="sc">(' + esc(s.fSrc) + ')</span>']);
    if (!r.length && !s.note) return '<div class="rnote">' + (b.footprint ? 'No size or height data for this building yet.' : 'No building outline is mapped at this spot. Click a building for its footprint, height and floors.') + '</div>';
    return '<dl class="bsize">' + r.map(([k, v]) => '<dt>' + k + '</dt><dd class="mono">' + v + '</dd>').join('') + '</dl>' + (s.note ? '<div class="rnote">' + esc(s.note) + '</div>' : '');
  }
  // parcel, businesses, photo, lidar height and OpenStreetMap tags for one building (cached on the object). Two requests
  // in parallel: the parcel alone (about a second) and everything else (OpenStreetMap and lidar can take several), so the
  // appraisal record shows as soon as it arrives (onParcel) instead of waiting for the slowest source.
  // One lookup per building however many callers ask (the card and the "All" tab can ask together).
  function details(b, onParcel) { return b.d ? Promise.resolve(b.d) : (b.p ||= load(b, onParcel).finally(() => { b.p = null; })); }
  async function load(b, onParcel) {
    const q = new URLSearchParams({ lat: b.center[1].toFixed(6), lon: b.center[0].toFixed(6), ...(b.tile?.apn ? { apn: b.tile.apn } : {}) });
    const get = part => fetch('api/building?' + q + '&part=' + part).then(async r => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'Error ' + r.status); return d; });
    const pj = get('parcel').then(d => { d.parcel = withTileParcel(d.parcel, b.tile); b.parcel = d.parcel; /* the parcel drawn under the click decides which one it is */ try { onParcel?.(d); } catch (e) { console.warn(e); } return d; });
    const ring = b.footprint && (b.footprint.type === 'Polygon' ? b.footprint.coordinates[0] : null);
    if (ring) { const step = Math.max(1, Math.ceil(ring.length / 100)); q.set('fp', ring.filter((p, i) => i % step === 0).map(p => p[0].toFixed(6) + ',' + p[1].toFixed(6)).join(';')); }
    const [p, rest] = await Promise.allSettled([pj, get('rest')]);
    if (p.status === 'rejected' && rest.status === 'rejected') throw p.reason;
    const d = { ...(rest.value || { places: [], placesError: rest.reason.message, osm: null, height: { source: 'none', note: 'Lookup failed: ' + rest.reason.message }, photo: null }),
      ...(p.value || { parcel: withTileParcel(null, b.tile) || null, parcelError: p.reason.message }) };
    b.d = d; b.parcel = d.parcel;
    // OpenStreetMap's outline is the whole building (the map's can be cut at a tile edge): use it when it contains the click
    // (compared with the piece under the click, not the joined footprint, so OpenStreetMap's single building always wins
    // over a bigger tile-based guess)
    const o = d.osm?.outline; if (o && (!b.footprint || inGeom(b.center, o)) && sqft(o) >= sqft(b.piece || b.footprint) * .9) b.footprint = o;
    return d;
  }

  const countyAt = c => ctx.DATA.counties.find(x => inGeom(c, { type: 'MultiPolygon', coordinates: x.outline }))?.name || '';
  const kindOf = b => b.footprint ? 'Building' : 'Parcel';
  // the header: "Parcel · Harris County", the address (or "Unaddressed parcel"), and owner · value under it
  function setHead(b, p) {
    const k = card.querySelector('#bKick'), co = p?.county ? title(p.county) : countyAt(b.center);
    if (k) k.textContent = kindOf(b) + (co ? ' · ' + co.replace(/\s+county$/i, '') + ' County' : '');
  }
  // the card sits over the right of the map: when the property is under it, slide the map so it shows left of the card
  function clearOfCard(b) {
    if (cur !== b || !card.classList.contains('open') || innerWidth <= 700) return;
    const g = b.footprint || b.parcel?.geometry || b.d?.parcel?.geometry || b.tile?.geometry, pts = [];
    const walk = a => { if (typeof a[0] === 'number') pts.push(map.project(a)); else a.forEach(walk); }; if (g) walk(g.coordinates); else pts.push(map.project(b.center));
    const mr = map.getContainer().getBoundingClientRect(), cr = card.getBoundingClientRect(), left = cr.left - mr.left;
    if (left <= 0 || cr.right < mr.left) return;
    const x0 = Math.min(...pts.map(p => p.x)), x1 = Math.max(...pts.map(p => p.x)), y0 = Math.min(...pts.map(p => p.y)), y1 = Math.max(...pts.map(p => p.y));
    if (x1 <= left - 24) return; // already clear of the card
    // centre the property in the visible strip left of the card (and inside the map vertically)
    const dx = (x0 + x1) / 2 - left / 2, dy = y0 < 140 ? y0 - 140 : y1 > mr.height - 24 ? Math.min(y1 - (mr.height - 24), y0 - 140) : 0;
    map.panBy([dx, dy], { duration: ctx.reduceMotion ? 0 : 500 });
  }
  async function open(b) {
    ctx.clearSelection?.(); stopOrbit(); cur = b; b.rg = null; b.rgDone = false; highlight(); // (the Regrid record is gone from a re-opened card, so is what it filled in)
    const gsv = 'https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=' + b.center[1].toFixed(6) + ',' + b.center[0].toFixed(6);
    const ss = t => '<div class="ssrc src">' + t + '</div>';
    const coarse = matchMedia('(pointer: coarse)').matches;
    card.innerHTML = '<div class="top"><div><div class="kicker" id="bKick">' + kindOf(b) + '</div><h2 id="bTitle">Loading parcel…</h2><div class="bsub" id="bSub">' + b.center[1].toFixed(5) + ', ' + b.center[0].toFixed(5) + '</div></div>' +
      '<button class="x" aria-label="Close"><svg width="14" height="14" viewBox="0 0 16 16" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 4l8 8M12 4l-8 8"/></svg></button>' +
      ctx.cardActs('<button class="btn sm askai" type="button" id="bAsk" disabled aria-busy="true" title="Ready once the parcel record loads">' + ctx.SPARK + 'Ask AI</button>' +
        '<button class="btn sm" type="button" id="bPlan" disabled aria-busy="true" title="Ready once the parcel record loads">Site plan</button>',
        [{ href: gsv, label: 'Street View ↗', sub: 'Google Street View at this spot' }, { label: 'Add site note', attrs: ' id="bNote" data-push' },
          ...(ctx.reduceMotion ? [] : [{ label: 'Orbit view', attrs: ' id="bOrbit"' }]),
          { label: 'Select more', attrs: ' id="bMulti" title="Then ' + (coarse ? 'tap' : 'click (or Shift-click)') + ' more buildings or parcels, up to 20"', sub: (coarse ? 'Tap' : 'Click or Shift-click') + ' more buildings or parcels' },
          { divider: true }, { label: 'Copy link', attrs: ' id="bLink"', sub: 'Opens this property' }, { label: 'Export details (CSV)', attrs: ' id="bCsv"' }]) +
      ctx.cardNav([['bParcel', 'Owner & value'], ['siteReports', 'Reports'], ['bSize', 'Building'], ['bSite', 'Site'], ['bDev', 'Development'], ['bCrime', 'Crime'], ['bArea', 'Area'], ['bPlaces', 'Businesses'], ['bFilings', 'Construction filings'], ['liveSec', 'From Here']]) + '</div>' +
      '<div class="bover" id="bOver" hidden></div>' +
      '<div class="bsec" id="bParcel"><div class="lt">Ownership &amp; Value</div><div class="rnote loading">Looking up the appraisal record…</div></div>' +
      '<div class="bsec rg-sec" id="bRegrid"></div>' +
      '<div class="bsec" id="bSize"><div class="lt">Building</div><div id="bPhoto"></div><div id="bSizeBody">' + sizeRows(b) + '<div class="rnote">Measuring height from lidar…</div></div>' +
        ss('Footprint: OpenStreetMap. Height: USGS 3DEP lidar where it is newer than the building, otherwise OpenStreetMap. Floors: OpenStreetMap or the appraisal record, otherwise estimated from height.') + '</div>' +
      '<div class="bsec" id="bSite"></div><div class="bsec" id="bDev"></div><div class="bsec" id="bCrime"></div><div class="bsec" id="bCrimeUS"></div><div class="bsec" id="bArea"></div><div class="bsec" id="bPlaces"><div class="lt">Businesses on the Block</div><div class="rnote loading">Looking up…</div></div><div class="bsec" id="bTenants"></div>' +
      '<div class="bsec" id="bFilings"></div><div class="bsrc"></div>';
    card.classList.add('open'); card.scrollTop = 0; setHead(b, null); requestAnimationFrame(() => clearOfCard(b));
    const mark = card.querySelector('#bParcel'), alive = () => cur === b && mark.isConnected; // still this card (not a report opened from it)
    card.querySelector('.x').onclick = () => ctx.closeCard();
    card.querySelector('#bOrbit')?.addEventListener('click', orbit);
    card.querySelector('#bMulti').onclick = () => ctx.tabs?.setAdding(true); // or Shift-click
    card.querySelector('#bLink').onclick = () => ctx.copyCardLink?.({ b: b.center[1].toFixed(6) + ',' + b.center[0].toFixed(6) });
    card.querySelector('#bCsv').onclick = () => { const s = stats(b), p = b.parcel || b.rg; ctx.exportCsv([{ Address: p?.situs || '', Owner: p?.owner || '', 'Property ID': p?.propId || '', County: p?.county || countyAt(b.center), 'Land use': p?.landUse || '', 'Market value': appraised(p) || '', 'Land value': p?.landValue || '', 'Improvement value': p?.improvementValue || '', 'Tax year': p?.taxYear || '', 'Land area': p?.area || '', 'Year built': p?.yearBuilt || '',
      'Footprint sq ft': s.fp || '', 'Est. floor area sq ft': s.gfa || '', 'Height ft': s.h ? Math.round(s.h * 3.281) : '', 'Height source': s.hSrc, Floors: s.fl || '', 'Floors source': s.fSrc, Latitude: b.center[1].toFixed(6), Longitude: b.center[0].toFixed(6) }], 'property-' + String(p?.situs || 'parcel').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)); };
    const ready = () => { const a = card.querySelector('#bAsk'); if (a && alive()) { a.disabled = false; a.removeAttribute('aria-busy'); a.title = 'Ask the assistant about this property'; } };
    // Site plan only once the parcel record (its address and outline) is in, so a project is never named "Loading parcel…"
    const planReady = () => { const a = card.querySelector('#bPlan'); if (a && alive()) { a.disabled = false; a.removeAttribute('aria-busy'); if (a.textContent === 'Site plan') a.title = 'Start a project and lay out a site plan on this parcel, by hand or with AI'; } };
    ctx.tabs?.track({ id: bid(b), kind: 'building', label: b.parcel?.situs || (b.footprint ? 'Building' : 'Parcel'), ref: b, reopen: () => open(b), leave: stopOrbit });
    card.querySelector('#bNote').onclick = () => ctx.addNote?.({ at: b.center, label: b.parcel?.situs || b.rg?.situs || '' });
    card.querySelector('#bPlan').onclick = () => ctx.sitePlan?.start(ctx.currentBuilding());
    card.querySelector('#bAsk').onclick = () => { const t = card.querySelector('#bTitle')?.textContent; ctx.assistant?.ask('Tell me about ' + (t && !/^Loading/.test(t) ? t : 'this property') + ': owner, value, site and the area around it'); };
    renderFilings(null); renderArea();
    ctx.renderCrimeNear?.(card.querySelector('#bCrime'), b.center, () => { const t = card.querySelector('#bTitle')?.textContent; return t && !/^Loading/.test(t) ? t : 'this property'; }, () => cur === b);
    ctx.renderCrimeUS?.(card.querySelector('#bCrimeUS'), b.center, () => cur === b);
    ctx.cardRendered({ kind: 'building', center: b.center, label: () => card.querySelector('#bTitle')?.textContent || 'Building', sub: () => card.querySelector('#bSub')?.textContent || '', subject: () => newsSubject(b) });
    let d = null, early = false;
    // the appraisal record first: owner, value, title, the parcel outline and everything keyed on it
    const onParcel = pd => {
      if (!alive() || dropIfDuplicate(b)) return; early = true; highlight(); clearOfCard(b); ctx.tabs?.label(bid(b), pd.parcel?.situs || pd.parcel?.owner || (b.footprint ? 'Building' : 'Parcel'));
      renderParcel(pd.parcel, pd.parcelError); renderFilings(pd.parcel?.geometry || null); renderOverview(b, { ...pd, ...(b.d || {}) }); renderTenants(pd.parcel); ready(); planReady(); planBtn(b);
      ctx.cardStatus?.(pd.parcel ? 'Owner and value loaded for ' + (pd.parcel.situs || 'this parcel') + '.' : 'No appraisal record here; Regrid can look it up.');
      ctx.renderSite?.(card.querySelector('#bSite'), b.center, pd.parcel); ctx.renderRegrid?.(card.querySelector('#bRegrid'), b.center, pd.parcel); ctx.renderDev?.(card.querySelector('#bDev'), b.center, pd.parcel);
    };
    try { d = await details(b, onParcel); }
    catch (err) { if (!alive()) return; renderParcel(null, err.message); card.querySelector('#bTitle').textContent = 'Couldn’t load this parcel';
      // the failure, plainly, with Retry; Site plan becomes "Draw the site instead" (it asks for a project name: there's no address to name it after)
      const fail = document.createElement('div'); fail.className = 'b-fail'; fail.setAttribute('role', 'alert');
      fail.innerHTML = '<b>The parcel record didn’t load.</b> ' + esc(/too many|429/i.test(err.message) ? 'The lookup service is busy right now.' : err.message) + ' Nothing has been saved. <span class="btnrow"><button type="button" class="btn sm primary" id="bRetry">Retry</button></span>';
      card.querySelector('#bParcel')?.prepend(fail); card.querySelector('#bRetry').onclick = () => open(b);
      const pb = card.querySelector('#bPlan'); if (pb) { pb.disabled = false; pb.removeAttribute('aria-busy'); pb.textContent = 'Draw the site instead'; pb.title = 'Start a project by drawing the site by hand; you name the project first'; } card.querySelector('#bPlaces').innerHTML = ''; card.querySelector('#bSizeBody').innerHTML = sizeRows(b);
      // (the Regrid section still comes: its button is how a parcel without a free record gets one)
      ctx.renderSite?.(card.querySelector('#bSite'), b.center, null); ctx.renderRegrid?.(card.querySelector('#bRegrid'), b.center, null); ready(); return; }
    if (!alive()) return;
    if (dropIfDuplicate(b)) return;
    ready(); planReady();
    highlight(); ctx.tabs?.label(bid(b), d.parcel?.situs || d.parcel?.owner || (b.footprint ? 'Building' : 'Parcel'));
    card.querySelector('#bSizeBody').innerHTML = sizeRows(b);
    // the parcel list (a building on several parcels) comes with the second lookup, so the parcel section is redrawn with it
    if (!early || d.parcels?.length > 1) renderParcel(d.parcel, d.parcelError, d.parcels);
    if (!early) { renderFilings(d.parcel?.geometry || null); renderTenants(d.parcel); ctx.renderSite?.(card.querySelector('#bSite'), b.center, d.parcel, d.parcels); ctx.renderRegrid?.(card.querySelector('#bRegrid'), b.center, d.parcel); ctx.renderDev?.(card.querySelector('#bDev'), b.center, d.parcel); }
    renderOverview(b, d); renderPlaces(d.places || [], d.placesError); renderPhoto(d.photo); planBtn(b);
  }
  // a parcel that's already in a project: the button opens its plan (Site plan's start card offers Open Plan first)
  function planBtn(b) {
    const el = card.querySelector('#bPlan'), hit = el ? ctx.sitePlan?.projectsFor?.(b.parcel, b.center) || [] : []; if (!hit.length) return;
    const p = hit[0].p, n = p.plans.length;
    el.textContent = 'Open site plan'; el.title = 'This parcel is in ' + p.name + ' (' + n + ' option' + (n === 1 ? '' : 's') + ')' + (hit.length > 1 ? ' and ' + (hit.length - 1) + ' more project' + (hit.length > 2 ? 's' : '') : '') + '. Open its plan, or start another option.';
  }
  ctx.buildingStats = () => { const list = selected(); return list.map(b => ({ address: b.parcel?.situs || null, ...stats(b), owner: b.parcel?.owner || null })); };

  // ---------- several buildings / parcels: each is a tab; "All" sums them up ----------
  const selOf = x => ({ center: x.center, footprint: x.footprint, parcel: x.parcel || (x.tile ? { propId: x.tile.apn, geometry: x.tile.geometry, tileId: x.tile.uuid } : undefined), parcels: x.d?.parcels });
  const same = (a, b) => sameSelection(selOf(a), selOf(b));
  // open ground clicked again in a parcel already picked (its parcel loaded only after the click was added): drop the
  // new tab and show the one already there
  function dropIfDuplicate(b) {
    if (b.footprint || !b.parcel || b.forced) return false;
    const tabs = ctx.tabs?.list('building') || [], mine = tabs.find(t => t.ref === b), dup = tabs.find(t => t.ref && t.ref !== b && same(t.ref, b));
    if (!mine || !dup) return false;
    ctx.tabs.remove(mine.id); ctx.tabs.activate(dup.id); ctx.toast?.('That parcel is already selected (' + (tabs.indexOf(dup) + 1) + ').');
    return true;
  }
  function add(b) {
    // the same building again while adding: take it out of the selection
    const t = (ctx.tabs?.list('building') || []).find(x => same(x.ref, b)); if (t) { ctx.tabs.remove(t.id); return; }
    ctx.tabs?.arm({ shiftKey: true }); open(b);
  }
  // the "All" tab while two or more buildings are selected
  function syncAll() {
    const n = ctx.tabs?.list('building').length || 0;
    if (n >= 2) { ctx.tabs.pin({ id: 'b:all', kind: 'summary', label: 'All ' + n, reopen: renderAll });
      for (const t of ctx.tabs.list('building')) { const x = t.ref; if (x && !x.d && !x.loading) x.loading = details(x).catch(e => { x.err = e.message; }).finally(() => { x.loading = null; highlight(); if (ctx.tabs.active()?.id === 'b:all') renderAll(); else ctx.tabs.label(t.id, x.parcel?.situs || x.parcel?.owner || t.label); }); } }
    else ctx.tabs?.pin({ id: 'b:all', drop: true });
  }
  // the reports' target while the All tab is the open one (the Reports page reads it: "For the selected parcels")
  let allTarget = null;
  ctx.selectionReportTarget = () => ctx.tabs?.active()?.id === 'b:all' ? allTarget : null;
  function renderAll() {
    const list = (ctx.tabs?.list('building') || []).map(t => t.ref).filter(Boolean); if (!list.length) return; cur = null; stopOrbit();
    const rows = list.map(b => ({ b, s: stats(b) })), uniqP = new Map();
    // every parcel picked, once: by its account and outline together (one account can be several separate pieces, like
    // 31807 King Ln; a record without an account is still a parcel). A spot only Regrid knows has no outline here; it's
    // passed on so the site plan says it's left out instead of losing it quietly
    list.forEach(b => { for (const p of b.d?.parcels?.length ? b.d.parcels : b.parcel ? [b.parcel] : b.rg ? [b.rg] : []) {
      const k = (p.propId || '') + '|' + (p.tileId || (p.geometry ? JSON.stringify(p.geometry.coordinates).slice(0, 80) : 'pt:' + b.center.join(','))); if (!uniqP.has(k)) uniqP.set(k, { ...p, center: p.center || b.center }); } });
    const tot = k => rows.reduce((t, r) => t + (r.s[k] || 0), 0), mv = [...uniqP.values()].reduce((t, p) => t + (p.marketValue || 0), 0);
    const acres = [...uniqP.values()].reduce((t, p) => t + (/acre/i.test(p.area || '') ? parseFloat(p.area) : 0), 0);
    const geoms = [...uniqP.values()].map(p => p.geometry).concat(list.filter(b => !b.parcel).map(b => b.footprint)).filter(Boolean);
    const fl = F.filter(f => geoms.some(g => inGeom([f.lon, f.lat], g))), loading = list.some(b => b.loading);
    // what the reports are made for: every parcel picked that has an outline, together
    const withOutline = [...uniqP.values()].filter(p => p.geometry?.coordinates?.length), noOutline = list.filter(b => !(b.d?.parcels?.length ? b.d.parcels : [b.parcel || b.rg]).some(p => p?.geometry)).length;
    const rep = allTarget = !loading && withOutline.length ? { parcels: withOutline, center: list[0].center, label: siteLabel(withOutline) } : null;
    card.innerHTML = '<div class="top"><div><div class="kicker">Selection</div><h2>' + list.length + ' buildings &amp; parcels</h2><div class="bsub">' + ((matchMedia('(pointer: coarse)').matches ? 'Tap Add to pick more' : 'Shift-click to add more') + ' · up to 20') + '</div></div>' +
      '<button class="x" aria-label="Close"><svg width="14" height="14" viewBox="0 0 16 16" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 4l8 8M12 4l-8 8"/></svg></button></div>' +
      '<div class="kgrid msum"><div><b>' + (tot('fp') ? fmtN(tot('fp')) : '—') + '</b><span>Footprint sq ft</span></div><div><b>' + (tot('gfa') ? '~' + fmtN(tot('gfa')) : '—') + '</b><span>Est. floor area sq ft</span></div>' +
      '<div><b>' + (mv ? fmtM(mv) : '—') + '</b><span>Market value · ' + uniqP.size + ' parcel' + (uniqP.size === 1 ? '' : 's') + '</span></div><div><b>' + (acres ? acres.toFixed(2) : '—') + '</b><span>Land acres</span></div></div>' +
      (loading ? '<div class="rnote loading">Loading parcels and heights…</div>' : '') +
      '<div class="bsec"><div class="lt">Selected</div>' + rows.map(({ b, s }, i) => '<div class="mrow"><button class="lnk" data-go="' + i + '"><b><i class="mnum">' + (i + 1) + '</i>' + esc(b.parcel?.situs || (b.footprint ? 'Building ' : 'Parcel ') + (i + 1)) + '</b><span>' +
        [s.fp ? fmtN(s.fp) + ' sq ft footprint' : (b.footprint ? '' : 'parcel only'), s.fl ? (s.fSrc === 'estimated from height' ? '~' : '') + s.fl + ' fl' : '', s.h ? ft(s.h) : '', b.d?.parcels?.length > 1 ? b.d.parcels.length + ' parcels' : '', b.parcel?.owner || ''].filter(Boolean).map(esc).join(' · ') + (b.err ? ' · lookup failed' : '') + '</span></button><button class="x" data-rm="' + i + '" aria-label="Remove">×</button></div>').join('') + '</div>' +
      (fl.length ? '<div class="bsec"><div class="lt">Construction filings on these parcels</div><div class="rnote">' + fl.length + ' filing' + (fl.length > 1 ? 's' : '') + ' · est. ' + fmtM(fl.reduce((t, f) => t + f.cost, 0)) + '</div></div>' : '') +
      // the one-click site reports for every parcel picked, as one site (src/sitereports.js)
      (ctx.siteReportButtons ? '<div class="bsec site-rep" id="mReports"><div class="lt">Reports for ' + (rep ? rep.parcels.length === 1 ? 'this parcel' : 'these ' + rep.parcels.length + ' parcels' : 'these parcels') + '</div>' + ctx.siteReportButtons(rep, { always: !!rep }) +
        '<div class="rnote">' + (loading ? 'Ready once the parcels have loaded.' : !rep ? 'None of these has a parcel outline yet: open one and press Get Regrid Details, and the reports are drawn from it.' :
          (rep.parcels.length > 1 ? 'One report for all of them as one site: the Parcel Map lists each parcel, and the others measure the parcels together.' : '') + (noOutline ? ' ' + noOutline + ' of the picks ' + (noOutline === 1 ? 'has' : 'have') + ' no parcel outline and ' + (noOutline === 1 ? 'is' : 'are') + ' left out.' : '')) + '</div></div>' : '') +
      '<div class="bacts"><button class="btn askai" id="mPlan" title="One site plan on all these parcels together (up to 20)">Site Plan for All</button><button class="btn" id="mCsv">Export CSV</button><button class="btn" id="mFit">Zoom to All</button><button class="btn" id="mClear">Clear</button></div>';
    card.classList.add('open');
    ctx.tabs?.track({ id: 'b:all', kind: 'summary', label: 'All ' + list.length, reopen: renderAll, pinned: true });
    highlight();
    card.querySelector('.x').onclick = () => ctx.closeCard();
    card.querySelector('#mClear').onclick = () => ctx.closeCard();
    if (rep) ctx.wireSiteReports?.(card.querySelector('#mReports'), rep);
    card.querySelector('#mPlan').onclick = () => {
      if (list.some(b => b.loading)) { ctx.toast('Still loading the parcels. Try again in a moment.'); return; }
      const none = list.filter(b => !(b.d?.parcels?.length || b.parcel || b.rg)).length;
      if (none) ctx.toast(none + ' of the ' + list.length + ' picked ' + (none === 1 ? 'has' : 'have') + ' no parcel record (the lookup failed or there’s no parcel there), so ' + (none === 1 ? 'it isn’t' : 'they aren’t') + ' in the site.');
      ctx.sitePlan?.start({ center: list[0].center, title: list.length + ' parcels', parcels: [...uniqP.values()] });
    };
    card.querySelector('#mFit').onclick = () => { const pts = list.map(b => b.center); const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]); map.fitBounds([[Math.min(...xs) - .0008, Math.min(...ys) - .0008], [Math.max(...xs) + .0008, Math.max(...ys) + .0008]], { padding: 60, maxZoom: 18, duration: ctx.reduceMotion ? 0 : 800 }); };
    card.querySelector('#mCsv').onclick = () => ctx.exportCsv(rows.map(({ b, s }, i) => ({ '#': i + 1, Address: b.parcel?.situs || '', Owner: b.parcel?.owner || '', 'Property ID': b.parcel?.propId || '', Parcels: b.d?.parcels?.length || (b.parcel ? 1 : 0), 'Footprint sq ft': s.fp || '',
      'Est. floor area sq ft': s.gfa || '', 'Height ft': s.h ? Math.round(s.h * 3.281) : '', 'Height source': s.hSrc, Floors: s.fl || '', 'Floors source': s.fSrc, 'Market value': b.parcel?.marketValue || '', 'Year built': b.parcel?.yearBuilt || '', Latitude: b.center[1].toFixed(6), Longitude: b.center[0].toFixed(6) })), 'selected-buildings');
    const ids = ctx.tabs.list('building').map(t => t.id);
    card.querySelectorAll('[data-rm]').forEach(x => x.onclick = () => ctx.tabs.remove(ids[+x.dataset.rm]));
    card.querySelectorAll('[data-go]').forEach(x => x.onclick = () => ctx.tabs.activate(ids[+x.dataset.go]));
  }

  const money = v => v ? fmtM(v) : '—';
  const fld = (k, v, o = {}) => '<div class="f' + (o.w ? ' w' : '') + '"><div class="fl">' + k + '</div><div class="fv' + (o.dim ? ' dim' : '') + '">' + v + '</div>' + (o.sub ? '<div class="fs">' + o.sub + '</div>' : '') + '</div>';
  const title = t => String(t || '').toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase());
  // land area when the record has none: measured from the parcel outline (each polygon on its own, so winding can't flip it)
  const outlineAcres = g => { try { if (!g || !window.d3) return null; const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    const sr = polys.reduce((t, c) => { const a = d3.geoArea({ type: 'Polygon', coordinates: c }); return t + (a > 2 * Math.PI ? 4 * Math.PI - a : a); }, 0), ac = sr * 6371008.8 ** 2 / 4046.8564;
    return ac > 0.001 ? ac : null; } catch (e) { return null; } };
  const landArea = p => { if (p.area) return fld('Land area', esc(p.area), p.areaSource === 'outline' || p.legalArea ? { sub: [p.areaSource === 'outline' ? 'From the parcel outline' : '', p.legalArea ? 'Legal acreage on the roll: ' + esc(p.legalArea) : ''].filter(Boolean).join(' · ') } : undefined); const ac = outlineAcres(p.geometry);
    return ac ? fld('Land area', '≈ ' + (ac < 10 ? ac.toFixed(2) : ac.toFixed(1)) + ' acres', { sub: 'From the parcel outline' }) : fld('Land area', '—'); };
  const appraised = p => p?.marketValue || ((p?.landValue || 0) + (p?.improvementValue || 0)) || null;
  // no value on the roll: say why from the record itself rather than a bare dash
  const GOV = /^(city|town|village) of\b|\bcounty\b|\b(c?isd|independent school district|school district)\b|\bstate of texas\b|\bunited states\b|\bmunicipal utility\b|\bm\.?u\.?d\.?\b|\b(water|drainage|hospital|navigation|port|flood control) (district|authority)\b|\bhousing authority\b/i;
  function noValueReason(p) {
    if (GOV.test(p.owner || '')) return { v: 'Exempt (government owner)', sub: 'Public property carries no taxable value on the roll' };
    const yr = +p.taxYear || 0, now = new Date().getFullYear();
    if (yr >= now) return { v: 'Not yet certified for ' + yr, sub: 'The appraisal district hasn’t published ' + yr + ' values for this account' };
    return { v: 'Not in the appraisal record', sub: 'The ' + (p.taxYear ? p.taxYear + ' ' : '') + 'roll has no value for this account' };
  }
  // a building that spans several parcels (a shopping center, a warehouse built over lot lines): list them all, with totals.
  // Each row opens that parcel in a card tab of its own (the grid above shows parcel 1; the Overview adds them all up).
  function parcelsHtml(list) {
    if (!(list?.length > 1)) return '';
    const value = list.reduce((t, x) => t + (appraised(x) || 0), 0), acres = list.reduce((t, x) => t + (/acre/i.test(x.area || '') ? parseFloat(x.area) || 0 : 0), 0);
    const owners = new Set(list.map(x => (x.owner || '').trim().toUpperCase()).filter(Boolean));
    return '<div class="mparc"><div class="fl">This building sits on ' + list.length + ' parcels' + (owners.size ? ' · ' + owners.size + ' owner' + (owners.size > 1 ? 's' : '') : '') + '</div>' +
      list.map((x, i) => '<button class="mprow mpgo" type="button" data-parcel="' + i + '" title="Open this parcel in its own tab"><i class="mnum">' + (i + 1) + '</i><span><b>' + esc(x.situs || x.propId || 'Parcel') + '</b><em>' + esc([x.owner, x.area, x.landUse].filter(Boolean).join(' · ')) + '</em></span><span class="m mono">' + money(appraised(x)) + '</span></button>').join('') +
      '<div class="mprow tot"><i></i><span><b>Total</b><em>' + (acres ? acres.toFixed(2) + ' acres' : '') + '</em></span><span class="m mono">' + money(value) + '</span></div></div>';
  }
  // open one of the building's parcels as another tab of the card (like Shift-clicking it); one already open is just shown
  function openParcelTab(x) {
    const have = (ctx.tabs?.list('building') || []).find(t => t.ref && !t.ref.footprint && x.propId && t.ref.parcel?.propId === x.propId);
    if (have) { ctx.tabs.activate(have.id); return; }
    const c = x.geometry && labelPoint(x.geometry); if (!c) { ctx.toast?.('That parcel has no outline to open.'); return; }
    ctx.tabs?.arm({ shiftKey: true }); open({ footprint: null, height: null, base: 0, center: c, forced: true });
  }
  // Regrid fills the gaps (owner, value and zoning where the state data has no parcel; zoning and last sale where it does):
  // the button here runs the Regrid section's own lookup, which shows its record right under this one
  const rgLeft = () => { const u = ctx.regridUsage?.(); return u?.records ? ' (' + fmtN(Math.max(0, u.records.cap - u.records.used)) + ' left)' : ''; };
  const rgFor = () => cur?.rgFor ? ' for parcel ' + esc(cur.rgFor) : '';
  const rgOff = () => !!ctx.regridOff?.(), RG_OFF = '<span class="rg-off">Not available on this site</span>'; // Regrid not set up here (src/regrid.js)
  const toRegrid = () => { const r = card.querySelector('#bRegrid'); if (r) requestAnimationFrame(() => card.scrollTo({ top: Math.max(0, r.offsetTop - (card.querySelector(':scope>.top')?.offsetHeight || 0) - 80), behavior: ctx.reduceMotion ? 'auto' : 'smooth' })); };
  function wireRegrid(el) {
    el.querySelectorAll('[data-rg]').forEach(x => x.onclick = () => { const go = card.querySelector('#rgGo'); if (!go) { ctx.toast?.('Regrid isn’t ready yet. Try again in a moment.'); return; }
      go.click(); toRegrid(); });
    el.querySelectorAll('[data-rg-jump]').forEach(x => x.onclick = e => { e.preventDefault(); toRegrid(); });
    el.querySelectorAll('[data-parcel]').forEach(x => x.onclick = () => { const list = cur?.d?.parcels; if (list?.[+x.dataset.parcel]) openParcelTab(list[+x.dataset.parcel]); });
  }
  const rgNum = v => { const n = parseFloat(String(v ?? '').replace(/[$,]/g, '')); return isFinite(n) && n > 0 ? n : 0; };
  // Regrid's record as a parcel (owner, address, value), for a spot the state appraisal data has nothing on
  function regridParcel(d) {
    const f = Object.fromEntries(d.fields || []), ac = rgNum(f['Acres']);
    const q = { situs: d.headline || '', owner: f['Owner'] || '', propId: f['Parcel number'] || '', marketValue: rgNum(f['Total value']) || null, landValue: rgNum(f['Land value']) || null, improvementValue: rgNum(f['Improvement value']) || null,
      area: ac ? +ac.toFixed(2) + ' acres' : '', landUse: f['Land use (county)'] || '', yearBuilt: f['Year built'] || '', mailing: f['Mailing address'] || '', regrid: true };
    return q.owner || q.situs || q.marketValue ? q : null;
  }
  // a Regrid lookup finished (src/regrid.js fires this on its section): the card shows what it found where the appraisal record is
  card.addEventListener('regrid-record', e => {
    const b = cur, d = e.detail; if (!b || !d?.fields || !card.querySelector('#bParcel')) return;
    b.rgDone = true;
    if (b.parcel || b.d?.parcel) { const row = card.querySelector('.rg-row'); if (row) { row.innerHTML = '<span>Zoning &amp; last sale</span><a class="lnk" href="#bRegrid" data-rg-jump>Regrid record below</a>'; wireRegrid(row); } return; }
    const q = regridParcel(d); if (!q) return;
    b.rg = q; ctx.tabs?.label(bid(b), q.situs || q.owner || (b.footprint ? 'Building' : 'Parcel'));
    renderParcel(null, null); renderOverview(b, { ...(b.d || {}), parcel: q });
    ctx.cardStatus?.('Regrid found ' + (q.owner || q.situs) + '.');
  });
  function renderParcel(p, err, all) {
    const el = card.querySelector('#bParcel'), head = '<div class="lt">Ownership &amp; Value</div>', t = card.querySelector('#bTitle'), sub = card.querySelector('#bSub'); if (!el) return;
    const rgp = !p && cur.rg || null; if (rgp) p = rgp; // no state record: what Regrid found stands in for it
    setHead(cur, p);
    if (!p) {
      // nothing from the statewide parcel layer nor the county appraisal district's own (Harris, Waller, …): Regrid may have it
      el.innerHTML = head + (rgOff() ? '' : '<button class="btn md primary rg-cta" type="button" data-rg>Get owner, value &amp; zoning from Regrid<span data-rg-left>' + rgLeft() + '</span></button>') +
        '<div class="rnote">' + (err ? 'The appraisal lookup failed (' + esc(err) + ').' : 'No appraisal record found at this point (often a street, a lake or a lot line).') + (rgOff() ? '' : ' Regrid has the parcel record; one already looked up is free.') + '</div>';
      wireRegrid(el);
      if (t && !err) t.textContent = 'Unaddressed ' + kindOf(cur).toLowerCase();
      const near = ctx.nearestPlace?.(cur.center); if (sub) sub.textContent = 'No owner on file · ' + (near ? 'near ' + near : cur.center[1].toFixed(5) + ', ' + cur.center[0].toFixed(5));
      return;
    }
    if (t) t.textContent = p.situs || 'Unaddressed ' + kindOf(cur).toLowerCase();
    const legal = String(p.legal || p.raw?.LEGAL_DESC || '').replace(/^"+|"+$/g, '').replace(/""/g, '"').trim(), val = appraised(p);
    if (sub) sub.textContent = [p.owner, val ? fmtM(val) + (p.marketValue ? ' market value' : ' appraised') : '', p.landUse].filter(Boolean).join(' · ');
    // a building on several parcels: this grid is parcel 1 (the one under the click); the list below has them all
    const many = all?.length > 1 ? all : null;
    cur.rgFor = many ? p.propId || '' : '';
    const rgRow = cur.rgDone || rgp ? '<a class="lnk" href="#bRegrid" data-rg-jump>Regrid record below</a>'
      : rgOff() ? RG_OFF : '<button class="lnk" type="button" data-rg title="Zoning and last sale from Regrid. Uses 1 of your monthly records; a parcel looked up before is free.">Get from Regrid' + rgFor() + '<span data-rg-left>' + rgLeft() + '</span></button>';
    el.innerHTML = head + (many ? '<div class="fl pgrid-h">Parcel 1 of ' + many.length + (p.owner ? ' · ' + esc(p.owner) : '') + '</div>' : '') + '<div class="fgrid">' +
      fld('Owner', esc(p.owner || '—'), { w: true }) +
      (val ? fld(p.marketValue ? 'Market value' : 'Appraised value', '<span class="mono">' + money(val) + '</span>', { sub: p.marketValue ? '' : 'Land + improvements' })
        : (r => fld('Appraised value', esc(r.v), { dim: true, sub: esc(r.sub) }))(noValueReason(p))) +
      fld('Tax year', esc(p.taxYear || '—')) +
      fld('Land', '<span class="mono">' + money(p.landValue) + '</span>') + fld('Improvements', '<span class="mono">' + money(p.improvementValue) + '</span>') +
      landArea(p) + fld('Year built', esc(p.yearBuilt || 'Not reported'), { dim: !p.yearBuilt }) +
      fld('Acquired', esc(p.acquired || '—'), { dim: !p.acquired }) + fld('Property ID', '<span class="mono">' + esc(p.propId || '—') + '</span>') + '</div>' +
      '<div class="oc-box" id="bOwnerCo" hidden></div>' + parcelsHtml(all) +
      '<div class="rg-row"><span>Zoning &amp; last sale</span>' + rgRow + '</div>' +
      (p.mailing || legal || p.raw ? '<details class="raw more-rec"><summary>More record details</summary><dl>' + (p.mailing ? '<dt>Mailing address</dt><dd>' + esc(p.mailing) + '</dd>' : '') + (legal ? '<dt>Legal description</dt><dd>' + esc(legal) + '</dd>' : '') + '</dl>' +
        (p.raw ? '<div class="fl">All appraisal fields</div><dl>' + Object.entries(p.raw).filter(([k]) => !(legal && k === 'LEGAL_DESC')).map(([k, v]) => '<dt>' + esc(k) + '</dt><dd>' + esc(v) + '</dd>').join('') + '</dl>' : '') + '</details>' : '') +
      (p.shared ? '<div class="rnote">' + fmtN(p.shared) + ' appraisal records share this outline (condominium units or stacked accounts); this is one of them.</div>' : '') +
      (rgp ? '<div class="ssrc src">Owner and value from Regrid, below. County appraisal values, not sale prices.</div>'
        : '<div class="ssrc src">' + (p.source ? esc(p.source) + ' public parcel map (the state’s parcel data has no record here)' : esc(p.raw?.SOURCE ? title(p.raw.SOURCE) : 'County appraisal district') + ' via Texas GIO StratMap') + '. Appraisal values, not sale prices.</div>');
    wireRegrid(el);
    const rgs = card.querySelector('#bRegrid'); if (rgs) { rgs.dataset.for = cur.rgFor; regridHeadFor(rgs); }
    const oc = el.querySelector('#bOwnerCo'); if (oc) oc.dataset.for = cur.rgFor;
    ctx.renderOwnerCo?.(oc, p.owner);
  }
  // "Regrid parcel record · for parcel R1" while the building has several parcels
  function regridHeadFor(rgs) { const n = rgs.querySelector('.lt'); if (!n) return; n.querySelector('.src')?.remove(); if (rgs.dataset.for) n.insertAdjacentHTML('beforeend', '<span class="src">for parcel ' + esc(rgs.dataset.for) + '</span>'); }
  // the dark summary at the top: who owns it, what it's worth, how big, and how busy construction is around it
  function renderOverview(b, d) {
    const el = card.querySelector('#bOver'); if (!el) return;
    const p = d.parcel, s = stats(b), val = appraised(p), parts = [];
    if (p) parts.push((p.area ? 'A <b>' + esc(/^[\d.]+ acres$/.test(p.area) ? p.area.replace(' acres', '-acre') : p.area) + '</b> parcel' : 'A parcel') + (p.owner ? ' owned by <b>' + esc(p.owner) + '</b>' : '') + (val ? ', appraised at <b>' + fmtM(val) + '</b>' : '') + '.');
    if (d.parcels?.length > 1) parts.push('The building spans <b>' + d.parcels.length + ' parcels</b>' + (d.parcels.some(appraised) ? ' appraised at ' + fmtM(d.parcels.reduce((t, x) => t + (appraised(x) || 0), 0)) + ' together' : '') + '.');
    if (s.h && b.footprint) parts.push('The building is about ' + ft(s.h) + ' tall' + (s.fl ? ' (' + (s.fSrc === 'estimated from height' ? '~' : '') + s.fl + ' floor' + (s.fl > 1 ? 's' : '') + ')' : '') + '.');
    const n = near1(b.center);
    if (n.list.length) parts.push('<b>' + fmtN(n.list.length) + ' construction filing' + (n.list.length > 1 ? 's' : '') + '</b> within a mile, est. ' + fmtM(n.value) + (n.recent ? '; ' + fmtN(n.recent) + ' filed in the last 12 months' : '') + '.');
    el.innerHTML = parts.length ? '<div class="kicker">Overview</div><div>' + parts.join(' ') + '</div>' : ''; el.hidden = !parts.length;
  }
  // what the News button searches for this spot: the businesses in it (then on the block), the owner, the street address,
  // the subdivision from the legal description, and the town and county (from the county outline when there's no parcel)
  function newsSubject(b) {
    const p = b.d?.parcel || b.parcel, shape = b.footprint || p?.geometry, places = b.d?.places || [];
    const inside = places.filter(x => shape && inGeom([x.lon, x.lat], shape)), biz = [...inside, ...places.filter(x => !inside.includes(x))].map(x => x.brand || x.name);
    const ten = p?.situsStreet ? ctx.tenantsPeek?.(p.situsStreet, p.situsZip, p.situsCity)?.tenants || [] : [];
    const county = p?.county || ctx.DATA.counties.find(c => inGeom(b.center, { type: 'MultiPolygon', coordinates: c.outline }))?.name || '';
    return { business: [...new Set([...ten.map(t => t.name), ...biz])].slice(0, 6), owner: p?.owner || '', addr: p?.situsStreet || '', legal: String(p?.raw?.LEGAL_DESC || ''),
      city: p?.situsCity || ctx.nearestPlace?.(b.center) || '', county: String(county).replace(/\s+county$/i, '') };
  }
  // filings within a mile of a point (flat distance; fine at this scale)
  function near1(c) {
    const k = Math.cos(c[1] * Math.PI / 180), yr = new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10);
    const list = F.filter(f => !f.approx && Math.hypot((f.lon - c[0]) * k, f.lat - c[1]) * 69.1 <= 1);
    return { list, value: list.reduce((t, f) => t + (f.cost || 0), 0), recent: list.filter(f => (f.reg || '') >= yr).length };
  }
  function renderFilings(parcelGeom) {
    const b = cur, el = card.querySelector('#bFilings'); if (!el) return;
    const near = F.filter(f => parcelGeom ? inGeom([f.lon, f.lat], parcelGeom) : (b.footprint && inGeom([f.lon, f.lat], b.footprint)) || Math.hypot((f.lon - b.center[0]) * 0.87, f.lat - b.center[1]) < 0.0004);
    const n = near1(b.center);
    el.innerHTML = '<div class="lt">Construction filings</div>' + (near.length ? '<div class="fl">On this ' + (parcelGeom ? 'parcel' : 'spot') + '</div>' + near.sort((x, y) => y.cost - x.cost).slice(0, 25).map(f => '<button class="chitem" data-push data-id="' + esc(f.id) + '"><span><b>' + esc(f.name) + '</b><em>' + esc(f.reg) + ' · ' + esc(ctx.TYPE_LABEL[f.type] || f.type) + (f.use ? ' · ' + esc(f.use) : '') + '</em></span><span class="m">' + fmtM(f.cost) + '</span></button>').join('') : '<div class="rnote">No filings on this ' + (parcelGeom ? 'parcel' : 'spot') + ' in the period loaded.</div>') +
      (n.list.length ? '<div class="fs">' + fmtN(n.list.length) + ' filing' + (n.list.length > 1 ? 's' : '') + ' within 1 mile, est. ' + fmtM(n.value) + (n.recent ? '; ' + fmtN(n.recent) + ' filed in the last 12 months' : '') + '.</div>' : '') +
      '<div class="ssrc src">TDLR TABS registrations. Costs are filer estimates.</div>';
    el.querySelectorAll('.chitem').forEach(x => x.onclick = () => ctx.select(ctx.BY_ID.get(x.dataset.id), false));
  }
  // OpenStreetMap (with the building lookup) plus Overture / Foursquare places (api/places), merged: the same name a
  // few steps apart is one business. The open-data list arrives separately and redraws the section.
  const nn = s => String(s || '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').replace(/\b(the|llc|inc|co|corp|ltd)\b/g, ' ').replace(/\s+/g, ' ').trim();
  function mergePlaces(osm, open) {
    const out = (open || []).map(p => ({ name: p.name, kind: p.cat || '', brand: p.brand, lat: p.lat, lon: p.lon, id: p.id, src: 'open' }));
    for (const p of osm || []) if (!out.some(o => nn(o.name) === nn(p.name) && Math.abs(o.lat - p.lat) < 0.0006 && Math.abs(o.lon - p.lon) < 0.0007)) out.push({ ...p, src: 'osm' });
    return out;
  }
  function renderPlaces(list, err) {
    const el = card.querySelector('#bPlaces'), b = cur; if (!el) return;
    if (!b._open && ctx.placesNear && !b._openAsked) {
      b._openAsked = true;
      ctx.placesNear(b.center[1], b.center[0], 150).then(o => { b._open = o; }, () => { b._open = []; }).then(() => { if (cur === b) renderPlaces(b.d?.places || list, b.d?.placesError || err); });
    }
    list = mergePlaces(list, b._open);
    if (err && !list.length) { el.innerHTML = '<div class="lt">Businesses on the Block</div><div class="rnote">Lookup failed: ' + esc(err) + '</div>'; return; }
    const shape = b.footprint || b.parcel?.geometry;
    const inside = list.filter(p => shape && inGeom([p.lon, p.lat], shape)), other = list.filter(p => !inside.includes(p)).slice(0, 30);
    const li = p => (p.id ? '<button class="pl plb" type="button" data-push data-pid="' + esc(p.id) + '">' : '<div class="pl">') + '<b>' + esc(p.name) + '</b><span>' + esc(p.kind) + (p.brand && p.brand !== p.name ? ' · ' + esc(p.brand) : '') + '</span>' + (p.id ? '</button>' : '</div>');
    el.innerHTML = '<div class="lt">Businesses on the Block</div>' + (inside.length ? inside.map(li).join('') : '<div class="rnote">None mapped inside this ' + (b.footprint ? 'building' : 'parcel') + '.</div>') +
      (other.length ? '<details class="raw"' + (inside.length ? '' : ' open') + '><summary>Nearby (' + other.length + ')</summary>' + other.map(li).join('') + '</details>' : '') +
      '<div class="ssrc src">Overture Maps, Foursquare and OpenStreetMap, within about 150 m' + (b._open ? '' : ' (more loading)') + '. Registered businesses at the address (Texas Comptroller) are listed below.</div>';
    el.querySelectorAll('[data-pid]').forEach(x => x.onclick = () => ctx.showPlaceCard?.(x.dataset.pid)); // data-push: it opens in front of this card, with a ← back link
  }
  // retail and service tenants registered at the parcel's street address (Texas Comptroller, via api/tenants)
  async function renderTenants(p) {
    const b = cur, el = card.querySelector('#bTenants'); if (!el || !ctx.tenantsAt) return;
    if (!p?.situsStreet || !/^\d/.test(p.situsStreet) || !(p.situsZip || p.situsCity)) { el.innerHTML = ''; return; }
    el.innerHTML = '<div class="lt">Registered businesses<span class="src"> (Texas Comptroller)</span></div><div class="rnote loading">Looking up…</div>';
    try { const d = await ctx.tenantsAt(p.situsStreet, p.situsZip, p.situsCity); if (cur === b) ctx.renderTenants(el, d); }
    catch (e) { if (cur === b) ctx.renderTenants(el, null, e, () => { if (cur === b) renderTenants(p); }); }
  }
  function renderPhoto(ph) {
    const el = card.querySelector('#bPhoto'); if (!el || !ph) return;
    el.innerHTML = '<a class="bphoto" href="' + esc(ph.link) + '" target="_blank" rel="noopener"><img alt="Street-level photo near this building" loading="lazy" src="' + esc(ph.thumb) + '"><span>Mapillary · ' + esc(ph.captured || '') + '</span></a>';
  }
  // area of a tract outline in square miles (equirectangular, fine at tract size) and an equal-area radius, so the
  // card can say how big an area the numbers describe: tracts follow population, not distance
  function sqMiles(g) {
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates; let a = 0;
    for (const rings of polys) rings.forEach((ring, k) => { const lat0 = ring[0][1] * Math.PI / 180, kx = 69.17 * Math.cos(lat0), ky = 69.17; let s = 0;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) s += (ring[j][0] * kx) * (ring[i][1] * ky) - (ring[i][0] * kx) * (ring[j][1] * ky);
      a += (k ? -1 : 1) * Math.abs(s) / 2; });
    return Math.max(0, a);
  }
  const tractNo = g => { const c = String(g).slice(-6); return String(+c.slice(0, 4)) + (c.slice(4) === '00' ? '' : '.' + c.slice(4)); };
  async function renderArea() {
    const b = cur; await loadMarket(); if (cur !== b) return;
    const el = card.querySelector('#bArea'); if (!el || !market?.tracts) return;
    const t = market.tracts.find(t => inGeom(b.center, t.geom)); if (!t) return;
    const g = t.gr == null ? '—' : (t.gr > 0 ? '+' : '') + t.gr + '%';
    const sq = sqMiles(t.geom), r = Math.sqrt(sq / Math.PI), f1 = v => v < 10 ? v.toFixed(1) : String(Math.round(v));
    el.innerHTML = '<div class="lt">Area · Census Tract ' + esc(tractNo(t.g)) + '</div><div class="fs">About ' + f1(sq) + ' sq mi around it (like a ' + f1(r) + '-mile radius). Tracts follow population, so they are small in dense areas and large in rural ones.</div><div class="kgrid"><div><b>' + (t.pop != null ? fmtN(t.pop) : '—') + '</b><span>Population</span></div><div><b>' + g + '</b><span>Growth since ' + (market.baseYear || '') + '</span></div>' +
      '<div><b>' + (t.inc ? fmtM(t.inc) : '—') + '</b><span>Median income</span></div><div><b>' + (t.val ? fmtM(t.val) : '—') + '</b><span>Median home value</span></div>' +
      (market.jobsYear && t.jobs != null ? '<div><b>' + fmtN(t.jobs) + '</b><span>Jobs here (' + market.jobsYear + ')</span></div><div><b>' + (t.jgr == null ? '—' : (t.jgr > 0 ? '+' : '') + t.jgr + '%') + '</b><span>Job growth since ' + (market.jobsBaseYear || '') + '</span></div>' : '') +
      (market.spendYear && t.sph != null ? '<div><b>' + fmtM(t.sph) + '</b><span>Spending / household (est.)</span></div><div><b>' + (t.dine != null ? fmtM(t.dine) : '—') + '</b><span>Dining out / yr, tract (est.)</span></div>' : '') + '</div>' +
      '<div class="ssrc src">US Census ACS ' + market.year + ' 5-year' + (market.jobsYear ? ' · LEHD LODES jobs ' + market.jobsYear : '') + (market.spendYear ? ' · spending estimated from BLS Consumer Expenditure Survey' : '') + '.</div>';
  }
}
