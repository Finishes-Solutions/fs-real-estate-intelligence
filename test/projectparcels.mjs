// A project's parcels are one site shared by its options (lib/project.mjs spreadParcels, used by the site plan editor's
// Change Parcels in src/siteplan.js, and the MCP project tools in lib/mcp/projects.mjs and lib/mcp/plans.mjs).
// Realistic data: the OP-0046 Waller project from its saved county parcel records (three parcels merged into one
// 16.16-acre site; Option A on all three, Option B on the one tract 10680), plus Option C, a copy of Option A on the same
// three parcels, and one more parcel with no county outline. Offline: the team database is an in-memory stand-in and
// every network request is refused.
//
// The bugs this guards (Dec 1, 2026): taking a parcel out of a site took it out of the open option only; the project
// kept it, so the other options still had it and anything built from the project's parcels (a new option, an agent's
// site plan, the feasibility study's land value) brought it back. An agent's plan saved back to a project was given every
// parcel of the project, whatever its site was. And a change of parcels dropped the parcels with no county outline.
import assert from 'node:assert/strict';
import * as M from '../build/projects/op-0046.mjs';
import * as SP from '../lib/siteplan.mjs';
import * as PJ from '../lib/project.mjs';

const acresOf = pl => SP.ringArea(pl.ring) / 43560;
const keysOf = pl => PJ.optionKeys(pl);
const fresh = () => {
  const doc = M.buildProject(M.FALLBACK_PARCELS, { now: '2026-12-01T15:00:00.000Z' }), [A, B] = doc.plans;
  const C = { ...structuredClone(A), id: 'op46-optC', name: 'C' }; doc.plans.push(C);
  // a fourth parcel the county has no outline for, in Option A and Option C (shown greyed in the Site section)
  doc.parcels.push({ key: 'pid:99999', label: 'No outline parcel', owner: 'SOMEONE', acres: 1, geometry: null, center: A.origin });
  A.parcels = [...A.parcels, 'pid:99999']; C.parcels = [...C.parcels, 'pid:99999'];
  return { doc, A, B, C };
};
// the editor's re-merge of an option's site from its parcels (src/siteplan.js setParcels: the merged outline, pieces kept on the ground)
const refit = doc => (x, keys) => {
  const recs = keys.map(k => doc.parcels.find(r => r.key === k)).filter(r => r?.geometry); if (!recs.length) return false;
  const b = recs.length > 1 ? SP.unionParcels(SP.bridgeParcels(recs.map(r => r.geometry), { roads: [] }).geoms) : SP.boundaryFrom(recs[0].geometry, recs[0].center);
  if (!b?.ring?.length) return false;
  x.origin = b.origin; x.ring = b.ring; x.parcels = keys; x.parcel = recs[0].key; if (x.elements?.length) x.stale = 'site'; return true;
};

// ---- the realistic project ----
{ const { doc, A, B, C } = fresh();
  assert.deepEqual(doc.parcels.map(r => r.key), ['pid:10687', 'pid:10682', 'pid:10680', 'pid:99999']);
  assert.deepEqual(keysOf(A), ['pid:10687', 'pid:10682', 'pid:10680', 'pid:99999']); assert.deepEqual(keysOf(B), ['pid:10680'], 'Option B is the one tract (by design: build/projects/op-0046.mjs)');
  assert.deepEqual(keysOf(C), keysOf(A)); assert.ok(Math.abs(acresOf(A) - 16.16) < 0.05); }

// ---- taking a parcel out of the site in one option takes it out of every option and the project ----
{ const { doc, A, B, C } = fresh(), before = keysOf(A), after = before.filter(k => k !== 'pid:10682'), c0 = acresOf(C);
  refit(doc)(A, after); // the open option, as Change Parcels does it
  const r = PJ.spreadParcels(doc, A, before, after, { refit: refit(doc) });
  assert.deepEqual(keysOf(C), after, 'Option C (the same site) loses the parcel too');
  assert.ok(acresOf(C) < c0 - 0.5, 'and its outline is merged again without it: ' + c0.toFixed(2) + ' -> ' + acresOf(C).toFixed(2) + ' ac');
  assert.equal(C.stale, 'site', 'its layouts are marked out of date');
  assert.deepEqual(keysOf(B), ['pid:10680'], 'Option B never had it: unchanged');
  assert.ok(!doc.parcels.some(x => x.key === 'pid:10682'), 'the project no longer has it, so nothing built from the project brings it back');
  assert.deepEqual(r.changed, [C.id]); assert.deepEqual(r.dropped, ['pid:10682']); assert.deepEqual(r.kept, []);
  assert.ok(keysOf(C).includes('pid:99999'), 'the parcel with no county outline stays in the option (it was dropped on every change before)');
  // the feasibility study's land and the project's acres follow: only the parcels left count
  assert.equal(doc.parcels.filter(x => x.geometry).length, 2);
  // nothing re-adds it on a later edit: the project's parcels are what a new option, an agent's site plan or the study start from
  for (const x of doc.plans) assert.ok(!keysOf(x).includes('pid:10682'), x.name + ' has no removed parcel'); }

// ---- an option on part of the site keeps its only parcel (it can't have none); the project keeps it for that option ----
{ const { doc, A, B, C } = fresh(), before = keysOf(A), after = before.filter(k => k !== 'pid:10680');
  refit(doc)(A, after); const r = PJ.spreadParcels(doc, A, before, after, { refit: refit(doc) });
  assert.deepEqual(keysOf(C), after); assert.deepEqual(keysOf(B), ['pid:10680'], 'Option B is on that tract alone: kept');
  assert.deepEqual(r.kept, [B.id]); assert.ok(doc.parcels.some(x => x.key === 'pid:10680'), 'still in the project: Option B uses it'); assert.deepEqual(r.dropped, []); }

// ---- adding a parcel adds it to every option on the same site, not to an option on part of it ----
{ const { doc, A, B, C } = fresh(), extra = { key: 'pid:77777', label: 'Next door', geometry: structuredClone(doc.parcels[0].geometry), center: doc.parcels[0].center, acres: 1 };
  doc.parcels.push(extra); const before = keysOf(A), after = [...before, extra.key]; A.parcels = after;
  const r = PJ.spreadParcels(doc, A, before, after, { refit: refit(doc) });
  assert.deepEqual(keysOf(C), after, 'Option C (the same site) gains it'); assert.deepEqual(keysOf(B), ['pid:10680'], 'Option B (one tract) does not'); assert.deepEqual(r.changed, [C.id]); }

// ---- a drawn site keeps its outline; it only stops listing the parcel ----
{ const { doc, A, C } = fresh(); C.src = 'drawn'; const ring0 = JSON.stringify(C.ring), before = keysOf(A), after = before.filter(k => k !== 'pid:10682');
  refit(doc)(A, after); PJ.spreadParcels(doc, A, before, after, { refit: refit(doc) });
  assert.equal(JSON.stringify(C.ring), ring0, 'the outline someone drew is theirs'); assert.ok(!keysOf(C).includes('pid:10682')); }

// ---- no change, nothing done ----
{ const { doc, A } = fresh(), k = keysOf(A), n = JSON.stringify(doc); const r = PJ.spreadParcels(doc, A, k, k.slice()); assert.deepEqual(r, { changed: [], kept: [], dropped: [] }); assert.equal(JSON.stringify(doc), n); }

// ---- an option's parcels as a list of keys ----
assert.deepEqual(PJ.optionKeys({ parcel: 'pid:1' }), ['pid:1'], 'an older option with one parcel'); assert.deepEqual(PJ.optionKeys({}), []); assert.deepEqual(PJ.optionKeys(null), []);
assert.deepEqual(PJ.siteParcels({ parcels: [{ key: 'a' }, { key: 'b' }, { key: 'c' }] }, { parcels: ['c', 'a', 'gone'] }).map(r => r.key), ['c', 'a'], "an option's parcel records, in its order");
assert.deepEqual(PJ.siteParcels({ parcels: [{ key: 'a' }, { key: 'b' }] }, {}).map(r => r.key), ['a', 'b'], 'an option with no list (laid out in the Feasibility workspace): the project’s');

// ---- the MCP tools: an option taken out as a plan, edited and saved back keeps that option's parcels ----
{ process.env.SUPABASE_URL = 'https://db.test'; delete process.env.SUPABASE_SECRET_KEY;
  globalThis.fetch = async u => { throw new Error('network refused in tests: ' + u); };
  const S = await import('../lib/mcp/server.mjs'), PR = await import('../lib/mcp/projects.mjs'), ST = await import('../lib/mcp/store.mjs');
  const rows = new Map(), eq = (u, k) => u.searchParams.get(k)?.replace(/^eq\./, '') ?? null;
  PR.hooks.db = { url: 'https://db.test', json: async (path, opts = {}) => {
    const u = new URL('https://db.test' + path), m = opts.method || 'GET'; if (u.pathname !== '/rest/v1/site_projects') throw new Error('unexpected ' + path);
    if (m === 'GET') return [...rows.values()].filter(r => r.id === eq(u, 'id')).map(r => ({ id: r.id, doc: structuredClone(r.doc), deleted: false, updated_at: r.updated_at }));
    if (m === 'PATCH') { const r = rows.get(eq(u, 'id')); if (!r || r.updated_at !== eq(u, 'updated_at')) return []; const b = JSON.parse(opts.body); rows.set(b.id, b); return [b]; }
    throw new Error('unexpected ' + m); }, call: async () => { throw new Error('no storage in this test'); } };
  ST.hooks.store = ST.memoryStore();
  const { doc } = fresh(); rows.set(doc.id, { id: doc.id, doc: structuredClone(doc), updated_at: '2026-12-01T15:00:00.000Z' });
  const text = r => r.content.filter(c => c.type === 'text').map(c => c.text).join('\n'), ok = (r, w) => { assert.ok(!r.isError, w + ': ' + text(r).slice(0, 300)); return text(r); };
  let t = ok(await S.callTool('plan_from_project', { project_id: doc.id, option_id: 'op46-optB' }, {}), 'plan_from_project B'); const pid = /Plan id: ([\w-]+)/.exec(t)[1];
  const piece = /^- ([\w-]+) · ([^(]+) \(building/m.exec(ok(await S.callTool('plan_get', { plan_id: pid }, {}), 'plan_get'));
  t = ok(await S.callTool('plan_edit', { plan_id: pid, edits: [{ action: 'change', target: piece[2].trim(), floors: 2 }] }, {}), 'plan_edit'); const pid2 = /Plan id: ([\w-]+)/.exec(t)[1];
  ok(await S.callTool('save_plan_to_project', { plan_id: pid2, make_study_option: false, by: 'Matt' }, { writes: true }), 'save_plan_to_project');
  const saved = rows.get(doc.id).doc.plans.at(-1);
  assert.deepEqual(saved.parcels, ['pid:10680'], 'the new option is on Option B’s tract, not given back every parcel of the project: ' + saved.parcels);
  assert.equal(saved.parcel, 'pid:10680');
  ST.hooks.store = null; PR.hooks.db = null; }

console.log('projectparcels: ok'); process.exit(0); // (the MCP server modules it loads keep a timer open: the run ends here)
